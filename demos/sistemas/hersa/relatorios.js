// Hersa · documentos que saem do sistema: relatório da aplicação (PDF com a marca), dossiê de defesa contra deriva (PDF),
// relatório MAPA do mês (planilha + PDF, inclusive "NENHUMA ATIVIDADE REALIZADA"), validação campo a campo, fechamento do
// mês com lacre 'mapa_mes' no servidor e exportação completa (ida e volta).
// Sem DOM: roda no navegador e no Node (testes). Quem chama passa o banco (db); nada aqui lê localStorage.
//
// PLANILHA DO MAPA: o modelo oficial (SharePoint do MAPA, com login) ainda não chegou. As colunas abaixo saem do texto da
// Portaria MAPA 298/2021 (art. 10: registro de cada aplicação; art. 11: relatório mensal). Quando a planilha chegar, ajuste
// SÓ a lista COLUNAS_MAPA (título, ordem, quais vão para a aba do mês): o resto (validação, CSV, XLSX, PDF, lacre) segue.
import { canon, sha256 } from './canon.js';
import { fusoEmpresa, fusoDaAplicacao, docDe, validarCopia, migrar } from './modelo.js';
import { utcParaLocal, rotuloFuso, agora as agoraEm, diaMais } from './tempo.js';
import { areaGeomHa, areaHa, centro, cobertura, rumo } from './geo.js';
import { origemDe, rotuloOrigem, textoLeitura, FONTES, leiturasDoVoo } from './clima.js';
import { TIPOS, distancias, distanciaTrajeto, faixaDe, riscos, textoDistancia, rotuloTipo } from './sensiveis.js';
import { codigoCurto, estadoServidor, conferir } from './lacre.js';
import { zipArquivos, shapefileArquivos } from './mapa.js';
import { arquivosZip } from './geo.js';
import { gerarXlsx } from '../base/xlsx.js';
import { novoDoc, corHex, clarear, HERSA } from './pdf.js';

// ---------------------------------------------------------------- ajudas
const lista = (x) => (Array.isArray(x) ? x : []);
const ehObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const acha = (db, col, id) => (id == null ? undefined : lista(db && db[col]).find((x) => x && x.id === id));
const vazio = (v) => v == null || (typeof v === 'string' && !v.trim()) || (typeof v === 'number' && !isFinite(v));
const nf = (c) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
export const n0 = (v) => nf(0).format(+v || 0), n1 = (v) => nf(1).format(+v || 0), n2 = (v) => nf(2).format(+v || 0);
const num = (v) => (v == null || v === '' || !isFinite(+v) ? null : +v);
// rótulo com parêntese dentro de parêntese vira vírgula: "medição em campo (anemômetro)" -> "medição em campo, anemômetro"
const semParenteses = (t) => String(t == null ? '' : t).replace(/\s*\(([^()]*)\)/g, ', $1');
// registro de produto só com zeros ("MAPA nº 00000") é de exemplo: não mostra como se fosse número real
const registroReal = (p) => { const r = String((p && (p.agrofitRegistro || p.registro)) || '').trim(); return r && /[1-9]/.test(r) ? r : ''; };
const REG_VAZIO = 'não informado';
export const dataBr = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const nomeMes = (mes) => { const [a, m] = String(mes).split('-'); return `${MESES[+m - 1] || '?'} de ${a}`; };
const minHM = (h) => { const [a, b] = String(h || '').split(':').map(Number); return isFinite(a) ? a * 60 + (b || 0) : null; };
// 'DD/MM/AAAA às HH:MM (horário de X)' de um instante ISO no fuso pedido
export function quandoLocal(iso, fuso) {
  if (!iso) return '';
  const l = utcParaLocal(iso, fuso); if (!l) return '';
  return `${dataBr(l.dia)} às ${l.hm} (${rotuloFuso(fuso)})`;
}
const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'arquivo';

// ---------------------------------------------------------------- dados da aplicação (um lugar só para PDF, MAPA e testes)
export function areaDe(db, a) {
  if (a.areaHa != null && isFinite(+a.areaHa) && (a.lacre || !lista(a.voos).some((v) => lista(v.linha).length > 1))) return +a.areaHa;
  const t = acha(db, 'talhoes', a.talhaoId), comLinha = lista(a.voos).filter((v) => lista(v.linha).length > 1);
  let c = 0;
  if (t && ((t.geom && t.geom.coords && t.geom.coords.length) || t.pol) && comLinha.length) { try { c = cobertura((t.geom && t.geom.coords && t.geom.coords.length ? t.geom : t.pol), comLinha.map((v) => ({ linha: v.linha, largura: v.largura || (db.cfg && db.cfg.largura) || 7 }))).coberto; } catch (e) { c = 0; } }
  const manual = lista(a.voos).filter((v) => !(lista(v.linha).length > 1)).reduce((s, v) => s + (+v.areaHa || 0), 0);
  return Math.round((c + manual) * 10) / 10;
}
const areaTalhao = (t) => (t ? (t.areaMedida || (t.geom && areaGeomHa(t.geom)) || areaHa(t.pol)) : 0);
// complemento digitado depois do encerramento (MAPA): { valor, em, por } ou texto (formato antigo)
const complemento = (a, chave) => { const c = a.complementos && a.complementos[chave]; return ehObj(c) ? c.valor : c; };

export function contextoAplicacao(db, a, o) {
  o = o || {};
  const t = acha(db, 'talhoes', a.talhaoId) || null, f = t ? acha(db, 'fazendas', t.fazendaId) : null;
  const c = acha(db, 'contratos', a.contratoId) || null, os = acha(db, 'ordens', a.ordemId) || null;
  const cl = acha(db, 'clientes', (c && c.clienteId) || (os && os.clienteId) || (f && f.clienteId)) || null;
  const r = acha(db, 'receitas', a.receitaId) || null;
  const itens = r ? (lista(r.itens).length ? r.itens : r.produtoId ? [{ produtoId: r.produtoId, dose: r.dose, unidade: 'L/ha' }] : [])
    // sem receita (fertilizante, inoculante, corretivo, semeadura): o produto escolhido na OS/agenda; a dose vem da bula (complemento)
    : a.produtoId ? [{ produtoId: a.produtoId, dose: a.dose != null && a.dose !== '' ? a.dose : null, unidade: a.unidadeDose || 'L/ha' }] : [];
  const produtos = itens.map((i) => ({ ...i, p: acha(db, 'produtos', i.produtoId) || {} }));
  const fuso = fusoDaAplicacao(db, a);
  const voos = lista(a.voos), trajetos = o.trajetos || {};
  const linhaDe = (v) => (lista(v.linha).length > 1 ? v.linha : lista(trajetos[v.id]).length > 1 ? trajetos[v.id] : null);
  const droneIds = [...new Set(voos.map((v) => v.droneId).concat(lista(a.drones)).filter(Boolean))];
  const pilotoIds = [...new Set(voos.map((v) => v.pilotoId).concat(lista(a.equipe)).filter(Boolean))];
  const area = areaDe(db, a), at = areaTalhao(t);
  const calda = voos.reduce((s, v) => s + (+v.caldaL || 0), 0), minutos = voos.reduce((s, v) => s + (+v.minutos || 0), 0);
  const duracao = (() => { const i = minHM(a.ini), e = minHM(a.fim); return i != null && e != null && e > i ? e - i : null; })();
  const rt = r && acha(db, 'pessoas', r.agronomoId);
  return { db, a, t, f, c, os, cl, r, itens: produtos, fuso, voos, linhaDe, drones: droneIds.map((id) => acha(db, 'drones', id)).filter(Boolean),
    pilotos: pilotoIds.map((id) => acha(db, 'pessoas', id)).filter(Boolean), area, at, calda, minutos, duracao, rt, empresa: db.empresa || {} };
}

// leituras de clima por origem; a reanálise pode vir do cache da aplicação (a.reanalise) ou de opts.reanalise
export function climaPorOrigem(a, reanalise) {
  const r = { medicao: [], previsao: [], reanalise: [] };
  leiturasDoVoo(lista(a.clima)).forEach((c) => { if (c && typeof c === 'object') r[origemDe(c)].push(c); });
  const rea = reanalise || a.reanalise;
  lista(rea && rea.horas).forEach((h) => r.reanalise.push({ ...h, origem: 'reanalise' }));
  // reanálise só das horas da aplicação (com 1 h de folga)
  const i = minHM(a.ini), e = minHM(a.fim);
  if (i != null && e != null && r.reanalise.length) { const so = r.reanalise.filter((h) => { const m = minHM(h.h); return m != null && m >= i - 60 && m <= e + 60; }); if (so.length) r.reanalise = so; }
  return r;
}
const faixaDeValores = (ls, k, d) => { const v = ls.map((x) => num(x[k])).filter((x) => x != null); if (!v.length) return null; const a = Math.min(...v), b = Math.max(...v); return a === b ? nf(d).format(a) : `${nf(d).format(a)} a ${nf(d).format(b)}`; };
const dirMedia = (ls) => { let s = 0, c = 0, n = 0; ls.forEach((x) => { const g = num(x.dir); if (g == null) return; s += Math.sin(g * Math.PI / 180); c += Math.cos(g * Math.PI / 180); n++; }); return n ? Math.round((Math.atan2(s, c) * 180 / Math.PI + 360) % 360) : null; };
export function resumoClimaDe(ls) {
  if (!ls.length) return null;
  const dir = dirMedia(ls);
  return { vento: faixaDeValores(ls, 'vento', 0), rajada: faixaDeValores(ls, 'rajada', 0), temp: faixaDeValores(ls, 'temp', 0), ur: faixaDeValores(ls, 'ur', 0), dt: faixaDeValores(ls, 'dt', 1), dir, rumo: dir == null ? null : rumo(dir), n: ls.length };
}

// ---------------------------------------------------------------- MAPA: colunas (mapeamento num lugar só)
const ATIVIDADE = { fungicida: 'Aplicação de agrotóxico', herbicida: 'Aplicação de agrotóxico', inseticida: 'Aplicação de agrotóxico', acaricida: 'Aplicação de agrotóxico',
  nematicida: 'Aplicação de agrotóxico', agrotoxico: 'Aplicação de agrotóxico', fertilizante: 'Aplicação de fertilizante', foliar: 'Aplicação de fertilizante', inoculante: 'Aplicação de inoculante',
  corretivo: 'Aplicação de corretivo', semente: 'Semeadura', semeadura: 'Semeadura' };
// tipo do produto → atividade. O tipo vem do cadastro ("fertilizante foliar") ou da classe do Agrofit
// ("Inseticida/Acaricida", "Fungicida/Bactericida"): confere o nome exato e depois cada parte.
const atividadeDe = (tipo) => {
  const t = String(tipo || '').toLowerCase().trim(); if (ATIVIDADE[t]) return ATIVIDADE[t];
  if (/fertiliz|foliar|nutri/.test(t)) return ATIVIDADE.fertilizante;
  const partes = t.split(/[\/,;+]| e /).map((s) => s.trim()).filter(Boolean);
  return partes.map((s) => ATIVIDADE[s]).find(Boolean) || (/icida\b/.test(t) ? ATIVIDADE.agrotoxico : undefined);
};
const climaMapa = (x) => { const g = climaPorOrigem(x.a); return g.medicao.length ? { ls: g.medicao, origem: 'medicao' } : g.previsao.length ? { ls: g.previsao, origem: 'previsao' } : { ls: [], origem: null }; };
const comOrigem = (x, k, d, un) => { const c = climaMapa(x), v = faixaDeValores(c.ls, k, d); return v == null ? '' : `${v}${un} (${semParenteses(rotuloOrigem(c.origem))})`; };
// a atividade é agrotóxico? Só então a Portaria pede o receituário agronômico (fertilizante, inoculante, corretivo e semeadura não têm)
const ehAgrotoxico = (x) => {
  const ativ = x.a.atividade || complemento(x.a, 'atividade');
  if (ativ) return /agrot|defensiv|pesticid|praguicid/i.test(ativ);
  return x.itens.some((i) => atividadeDe(i.p.tipo) === 'Aplicação de agrotóxico');
};
/**
 * obrigatorio: exigido pela Portaria (art. 10 e 11). Falta = pendência que BLOQUEIA o fechamento. Pode ser função (x) => boolean.
 * recomendado: boa prática que a Portaria não pede. Falta = só aviso amarelo, não bloqueia.
 * mensal: vai para a aba do relatório do mês (art. 11). complementa: dá para digitar depois.
 * num: valor numérico (a planilha Excel grava número de verdade, não texto). xl: valor próprio da planilha (ex.: data como data).
 */
// total de produto por unidade ("12,0 L + 80,1 kg"): litros do que o piloto anotou (ou estimado); kg pela conta área x dose
export function totalProduto(a, itens, area) {
  const por = {};
  lista(itens).forEach((i) => {
    if (i.dose == null || i.dose === '' || !(area > 0)) return;
    let un = String(i.unidade || 'L/ha').split('/')[0].trim() || 'L', v = +i.dose * area;
    if (un === 'mL' || un === 'ml') { un = 'L'; v /= 1000; } else if (un === 'g') { un = 'kg'; v /= 1000; }
    por[un] = (por[un] || 0) + v;
  });
  if (a && +a.produtoL > 0 && (por.L != null || !Object.keys(por).length)) por.L = +a.produtoL;
  return Object.keys(por).sort((p, q) => (p === 'L' ? -1 : q === 'L' ? 1 : p.localeCompare(q))).map((un) => ({ un, valor: por[un] }));
}
export const textoTotalProduto = (tot) => tot.map((t) => `${n1(t.valor)} ${t.un}`).join(' + ');
export const COLUNAS_MAPA = [
  { chave: 'data', titulo: 'Data', obrigatorio: true, mensal: true, valor: (x) => dataBr(x.a.dia), xl: (x) => (x.a.dia ? String(x.a.dia).slice(0, 10) : '') },
  { chave: 'inicio', titulo: 'Hora de início', obrigatorio: true, valor: (x) => x.a.ini || '' },
  { chave: 'fim', titulo: 'Hora de término', obrigatorio: true, valor: (x) => x.a.fim || '' },
  { chave: 'fuso', titulo: 'Fuso dos horários', valor: (x) => rotuloFuso(x.fuso) },
  { chave: 'contratante', titulo: 'Contratante', mensal: true, valor: (x) => (x.cl && x.cl.nome) || '' },
  { chave: 'propriedade', titulo: 'Propriedade', mensal: true, valor: (x) => (x.f && x.f.nome) || '' },
  { chave: 'municipio', titulo: 'Município/UF', obrigatorio: true, mensal: true, complementa: true, valor: (x) => (x.f && x.f.municipio ? `${x.f.municipio}/${x.f.uf || ''}` : '') },
  { chave: 'coordenadas', titulo: 'Coordenadas (lat, lon)', obrigatorio: true, complementa: true, valor: (x) => { const c = x.t && x.t.pol && centro(x.t.pol); return c ? `${c[0].toFixed(5)}, ${c[1].toFixed(5)}` : ''; } },
  { chave: 'cultura', titulo: 'Cultura', obrigatorio: true, mensal: true, complementa: true, valor: (x) => (x.r && x.r.cultura) || (x.t && x.t.cultura) || '' },
  { chave: 'atividade', titulo: 'Tipo de atividade', obrigatorio: true, mensal: true, complementa: true,
    valor: (x) => x.a.atividade || [...new Set(x.itens.map((i) => atividadeDe(i.p.tipo)).filter(Boolean))].join(' e ') },
  { chave: 'area', titulo: 'Área tratada (ha)', obrigatorio: true, mensal: true, valor: (x) => (x.area ? n2(x.area) : ''), num: (x) => (x.area ? Math.round(x.area * 100) / 100 : null) },
  { chave: 'horas', titulo: 'Horas de execução (h)', obrigatorio: true, mensal: true, valor: (x) => { const m = x.minutos || x.duracao; return m ? n2(m / 60) : ''; },
    num: (x) => { const m = x.minutos || x.duracao; return m ? Math.round(m / 60 * 100) / 100 : null; } },
  { chave: 'produto', titulo: 'Marca comercial', obrigatorio: true, mensal: true, valor: (x) => x.itens.map((i) => i.p.nome).filter(Boolean).join(' + ') },
  { chave: 'registroProduto', titulo: 'Registro do produto', valor: (x) => (x.itens.length ? x.itens.map((i) => registroReal(i.p) || REG_VAZIO).join(' + ') : '') },
  { chave: 'dose', titulo: 'Dosagem', obrigatorio: true, mensal: true, complementa: true, valor: (x) => x.itens.filter((i) => i.dose != null).map((i) => `${n2(i.dose)} ${i.unidade || 'L/ha'}`).join(' + ') },
  { chave: 'volume', titulo: 'Volume de calda (L)', obrigatorio: true, mensal: true, valor: (x) => (x.calda ? n0(x.calda) : ''), num: (x) => (x.calda ? Math.round(x.calda * 10) / 10 : null) },
  { chave: 'taxa', titulo: 'Taxa de aplicação (L/ha)', valor: (x) => (x.calda && x.area ? n1(x.calda / x.area) : ''), num: (x) => (x.calda && x.area ? Math.round(x.calda / x.area * 10) / 10 : null) },
  { chave: 'aeronave', titulo: 'Aeronave (identificação ANAC/SISANT)', obrigatorio: true, mensal: true, complementa: true,
    valor: (x) => (x.drones.length && x.drones.every((d) => docDe(d, 'sisant').numero) ? x.drones.map((d) => `${docDe(d, 'sisant').numero} (${d.modelo || d.nome || ''})`).join(' + ') : '') },
  { chave: 'altura', titulo: 'Altura de voo (m)', obrigatorio: true, complementa: true,
    valor: (x) => { const h = [...new Set(x.voos.map((v) => v.altura).filter((v) => v != null && v !== ''))]; return h.length ? h.map(n1).join(' / ') : x.a.alturaVoo != null ? n1(x.a.alturaVoo) : ''; },
    num: (x) => { const h = [...new Set(x.voos.map((v) => v.altura).filter((v) => v != null && v !== '' && isFinite(+v)).map(Number))]; return h.length === 1 ? h[0] : !h.length && x.a.alturaVoo != null && isFinite(+x.a.alturaVoo) ? +x.a.alturaVoo : null; } },
  { chave: 'ponta', titulo: 'Ponta de pulverização (tipo/modelo)', obrigatorio: true, complementa: true, valor: (x) => x.a.ponta || (x.voos.find((v) => v.ponta) || {}).ponta || (x.drones.find((d) => d.ponta) || {}).ponta || '' },
  // clima: a Portaria 298/2021 (art. 10 e 11) não pede; fica como recomendado (aviso, não bloqueia)
  { chave: 'temperatura', titulo: 'Temperatura (°C)', recomendado: true, valor: (x) => comOrigem(x, 'temp', 0, ' °C') },
  { chave: 'umidade', titulo: 'Umidade relativa (%)', recomendado: true, valor: (x) => comOrigem(x, 'ur', 0, '%') },
  { chave: 'vento', titulo: 'Velocidade do vento (km/h)', recomendado: true, valor: (x) => comOrigem(x, 'vento', 0, ' km/h') },
  { chave: 'direcao', titulo: 'Direção do vento', recomendado: true, valor: (x) => { const c = climaMapa(x), d = dirMedia(c.ls); return d == null ? '' : `de ${rumo(d)} (${d}°, ${semParenteses(rotuloOrigem(c.origem))})`; } },
  // a Portaria pede os dados meteorológicos DURANTE a aplicação: previsão de modelo não é medição; fica pendente até digitar
  { chave: 'climaMedicao', titulo: 'Clima medido em campo', recomendado: true, complementa: true,
    valor: (x) => { const m = climaPorOrigem(x.a).medicao; if (!m.length) return ''; const r = resumoClimaDe(m); return `vento ${r.vento} km/h, ${r.temp} °C, umidade ${r.ur}% (${semParenteses(rotuloOrigem(m[0]))})`; } },
  // receituário: a Portaria pede "se for o caso" = só quando a atividade é agrotóxico
  { chave: 'receita', titulo: 'Receituário agronômico', obrigatorio: (x) => ehAgrotoxico(x), complementa: true, valor: (x) => (x.r && x.r.numero ? `nº ${x.r.numero}${x.rt ? ` · ${x.rt.nome}` : ''}` : '') },
  { chave: 'piloto', titulo: 'Piloto (CAAR)', recomendado: true, valor: (x) => (x.pilotos.length ? x.pilotos.map((p) => `${p.nome}${docDe(p, 'caar').numero ? ` (${docDe(p, 'caar').numero})` : ''}`).join(' + ') : '') },
  { chave: 'lacre', titulo: 'Código do registro lacrado', valor: (x) => (x.a.lacre ? codigoCurto(x.a.lacre.hash) : '') },
];
const COL = Object.fromEntries(COLUNAS_MAPA.map((c) => [c.chave, c]));

// valores de uma aplicação e o que falta (cada campo, com o motivo)
export function linhaMapa(db, a) {
  const x = contextoAplicacao(db, a), valores = {}, numeros = {}, pendencias = [], avisos = [], completados = [];
  COLUNAS_MAPA.forEach((c) => {
    let v = ''; try { v = c.valor(x) || ''; } catch (e) { v = ''; }
    const comp = complemento(a, c.chave);
    const informado = vazio(v) && !vazio(comp);
    if (informado) { v = `${comp} (informado depois)`; completados.push(c.chave); }
    valores[c.chave] = v;
    // valor para a planilha: número de verdade quando a coluna é numérica (e não foi digitado depois)
    let n = null; if (!informado) { try { n = c.xl ? c.xl(x) : c.num ? c.num(x) : null; } catch (e) { n = null; } }
    numeros[c.chave] = n == null || n === '' ? v : n;
    let exigido = false; try { exigido = typeof c.obrigatorio === 'function' ? !!c.obrigatorio(x) : !!c.obrigatorio; } catch (e) { exigido = !!c.obrigatorio; }
    if (!vazio(v)) return;
    const p = { chave: c.chave, titulo: c.titulo, complementa: !!c.complementa, motivo: MOTIVO[c.chave] || `Falta ${c.titulo.toLowerCase()}.` };
    if (exigido) pendencias.push(p); else if (c.recomendado) avisos.push({ ...p, aviso: true });
  });
  // o lacre prova que o registro não mudou, mas a Portaria não o exige: aviso, não bloqueia
  if (!a.lacre) avisos.push({ chave: 'lacre', titulo: 'Registro lacrado', complementa: false, aviso: true, motivo: 'A aplicação foi encerrada sem lacre: os dados não podem ser conferidos depois.' });
  return { id: a.id, a, valores, numeros, pendencias, avisos, completados, rotulo: `${dataBr(a.dia)} · ${(x.f && x.f.nome) || 'fazenda?'} · ${(x.t && x.t.nome) || 'talhão?'}` };
}
const MOTIVO = {
  aeronave: 'Falta o número SISANT (ANAC) do drone usado. Cadastre em Frota.',
  altura: 'A Portaria pede a altura de voo. Não veio no arquivo do voo nem foi digitada.',
  ponta: 'A Portaria pede o tipo/modelo da ponta de pulverização.',
  climaMedicao: 'Só há previsão do modelo para essa hora. A Portaria não exige clima, mas a leitura do anemômetro protege você em caso de deriva: digite se tiver.',
  receita: 'Aplicação de agrotóxico precisa de receituário agronômico vinculado.',
  piloto: 'Nenhum piloto registrado nos voos.',
  atividade: 'Tipo de atividade não identificado pelo produto (agrotóxico, fertilizante, inoculante, corretivo, semeadura).',
  temperatura: 'Sem leitura de temperatura.', umidade: 'Sem leitura de umidade.', vento: 'Sem leitura de vento.', direcao: 'Sem direção do vento.',
  area: 'Área aplicada zerada.', volume: 'Calda gasta não anotada.', horas: 'Sem tempo de voo.', dose: 'Dose não informada (da receita ou, sem receita, da bula).',
};

export const aplicacoesDoMes = (db, mes) => lista(db.aplicacoes).filter((a) => a && a.status === 'concluida' && String(a.dia || '').slice(0, 7) === mes).sort((a, b) => (a.dia + a.ini).localeCompare(b.dia + b.ini));
// validação campo a campo antes de gerar: { mes, semAtividade, aplicacoes: [linhaMapa], pendencias (total), ok }
export function validarMes(db, mes) {
  const aps = aplicacoesDoMes(db, mes).map((a) => linhaMapa(db, a));
  const recomendados = aps.reduce((s, x) => s + x.avisos.length, 0);
  const emp = [];
  const e = db.empresa || {};
  if (vazio(e.nome)) emp.push({ chave: 'empresa', titulo: 'Nome da empresa', motivo: 'Preencha em Configurações.' });
  if (vazio(e.regMapa)) emp.push({ chave: 'regMapa', titulo: 'Registro da empresa no MAPA', motivo: 'O relatório vai com o número de registro da empresa. Preencha em Configurações.' });
  // aplicação do mês que ficou aberta (piloto esqueceu de encerrar): sem isso o mês sairia como "nenhuma atividade"
  lista(db.aplicacoes).filter((x) => x && String(x.dia || '').slice(0, 7) === mes && ['andamento', 'pausada', 'agendada'].includes(x.status)).forEach((x) => {
    emp.push({ chave: 'aberta', titulo: `Aplicação de ${dataBr(x.dia)} ainda aberta`, motivo: x.status === 'agendada' ? 'Estava agendada e não foi encerrada. Encerre se voou, ou cancele se não voou.' : 'Encerre o talhão (ou cancele) antes de fechar o mês.' });
  });
  const total = aps.reduce((s, x) => s + x.pendencias.length, 0) + emp.length;
  return { mes, semAtividade: !aps.length, aplicacoes: aps, empresa: emp, pendencias: total, recomendados, ok: total === 0 };
}
export function prazoMes(mes) { const [a, m] = mes.split('-').map(Number); const d = new Date(Date.UTC(a, m, 15)); return d.toISOString().slice(0, 10); }
export const mesAnterior = (dia) => { const [a, m] = dia.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };
// meses que aparecem na tela: os com aplicação concluída, os já registrados e o mês que está para entregar
export function mesesDisponiveis(db, hoje) {
  const s = new Set(lista(db.aplicacoes).filter((a) => a && a.status === 'concluida' && a.dia).map((a) => a.dia.slice(0, 7)));
  Object.keys(db.mapaMeses || {}).forEach((k) => s.add(k));
  if (hoje) { s.add(mesAnterior(hoje)); }
  return [...s].filter((k) => /^\d{4}-\d{2}$/.test(k) && (!hoje || k < hoje.slice(0, 7) || k === hoje.slice(0, 7))).sort().reverse();
}
export function estadoMes(db, mes) { const r = (db.mapaMeses || {})[mes]; return (r && r.status) || 'aberto'; }
// lembretes dos dias 5, 10 e 15 (no fuso da empresa): o mês anterior ainda não fechado
// Também avisa os meses mais antigos (até 6 para trás) que tiveram aplicação e não foram fechados: esses já venceram.
export function lembretesMapa(db, hoje) {
  const dia = +hoje.slice(8, 10), mes = mesAnterior(hoje), out = [];
  if (dia >= 5 && estadoMes(db, mes) !== 'fechado') {
    const vence = prazoMes(mes), faltam = Math.round((Date.parse(vence) - Date.parse(hoje)) / 864e5);
    const nivel = dia > 15 ? 'atrasado' : dia >= 15 ? 'hoje' : dia >= 10 ? 'perto' : 'aviso';
    const texto = nivel === 'atrasado' ? `O relatório MAPA de ${nomeMes(mes)} venceu em ${dataBr(vence)}. Envie pelo SEI o quanto antes.`
      : nivel === 'hoje' ? `Hoje é o último dia para enviar o relatório MAPA de ${nomeMes(mes)} pelo SEI.`
        : `Relatório MAPA de ${nomeMes(mes)}: entrega até ${dataBr(vence)} (${faltam === 1 ? 'falta 1 dia' : `faltam ${faltam} dias`}).`;
    // na demonstração, depois do dia 15 o exemplo aparece pronto para fechar em vez de vencido; na conta o aviso é sempre o real
    if (nivel === 'atrasado' && db.demo && !globalThis.veltriaConta) out.push({ mes, vence, faltam, nivel: 'aviso', texto: `Exemplo: o relatório MAPA de ${nomeMes(mes)} está pronto para enviar. Na sua conta, o Hersa avisa nos dias 5, 10 e 15.`, rota: 'mapa' }); else
    out.push({ mes, vence, faltam, nivel, texto, rota: 'mapa' });
  }
  const comAtividade = new Set(lista(db.aplicacoes).filter((a) => a && a.status === 'concluida' && a.dia).map((a) => String(a.dia).slice(0, 7)));
  let m = mes;
  for (let i = 0; i < 5; i++) {
    m = mesAnterior(`${m}-01`);
    if (estadoMes(db, m) === 'fechado' || !(comAtividade.has(m) || (db.mapaMeses || {})[m])) continue;
    const vence = prazoMes(m), faltam = Math.round((Date.parse(vence) - Date.parse(hoje)) / 864e5);
    out.push({ mes: m, vence, faltam, nivel: 'atrasado', texto: `O relatório MAPA de ${nomeMes(m)} venceu em ${dataBr(vence)} e ainda não foi fechado. Envie pelo SEI o quanto antes.`, rota: 'mapa' });
  }
  return out;
}

// ---------------------------------------------------------------- MAPA: planilha
export const NENHUMA = 'NENHUMA ATIVIDADE REALIZADA';
export function tabelasMapa(db, mes) {
  const v = validarMes(db, mes), e = db.empresa || {};
  const mensal = COLUNAS_MAPA.filter((c) => c.mensal), todas = COLUNAS_MAPA;
  const linhasMensal = [mensal.map((c) => c.titulo)], linhasReg = [todas.map((c) => c.titulo)];
  const xlMensal = [linhasMensal[0]], xlReg = [linhasReg[0]]; // iguais às de cima, mas com número e data de verdade (só para a planilha Excel)
  if (v.semAtividade) {
    linhasMensal.push([NENHUMA].concat(mensal.slice(1).map(() => '')));
    linhasReg.push([NENHUMA].concat(todas.slice(1).map(() => '')));
    xlMensal.push([NENHUMA].concat(mensal.slice(1).map(() => ''))); xlReg.push([NENHUMA].concat(todas.slice(1).map(() => '')));
  } else v.aplicacoes.forEach((x) => {
    linhasMensal.push(mensal.map((c) => x.valores[c.chave] || '')); linhasReg.push(todas.map((c) => x.valores[c.chave] || ''));
    xlMensal.push(mensal.map((c) => (x.numeros[c.chave] == null ? '' : x.numeros[c.chave]))); xlReg.push(todas.map((c) => (x.numeros[c.chave] == null ? '' : x.numeros[c.chave])));
  });
  const cab = [['Campo', 'Valor'], ['Empresa', e.nome || ''], ['CNPJ', e.cnpj || ''], ['Registro no MAPA', e.regMapa || ''], ['Mês de referência', nomeMes(mes)], ['Prazo de entrega', dataBr(prazoMes(mes))],
    ['Situação', v.semAtividade ? NENHUMA : v.ok ? 'conferido, sem pendência' : `RASCUNHO: ${v.pendencias} pendência(s)`], ['Aplicações', String(v.aplicacoes.length)],
    ['Área total (ha)', n2(v.aplicacoes.reduce((s, x) => s + (areaDe(db, x.a) || 0), 0))], ['Modelo', 'campos da Portaria MAPA 298/2021 (art. 10 e 11); confira com a planilha oficial vigente']];
  // 'Falta' = exigido pela Portaria (bloqueia o fechamento). 'Recomendado' = boa prática (só aviso).
  const pend = [['Tipo', 'Aplicação', 'Campo', 'O que fazer']].concat(v.empresa.map((p) => ['Falta', 'empresa', p.titulo, p.motivo]),
    ...v.aplicacoes.map((x) => x.pendencias.map((p) => ['Falta', x.rotulo, p.titulo, p.motivo]).concat(x.avisos.map((p) => ['Recomendado', x.rotulo, p.titulo, p.motivo]))));
  const abas = [{ nome: 'Relatório do mês', linhas: linhasMensal }, { nome: 'Registro das aplicações', linhas: linhasReg }, { nome: 'Empresa', linhas: cab }].concat(pend.length > 1 ? [{ nome: 'Pendências', linhas: pend }] : []);
  // mesmas abas para o Excel, com número e data de verdade onde dá
  const cabXl = cab.map((l) => (l[0] === 'Aplicações' ? [l[0], v.aplicacoes.length] : l[0] === 'Área total (ha)' ? [l[0], Math.round(v.aplicacoes.reduce((s, x) => s + (areaDe(db, x.a) || 0), 0) * 100) / 100] : l));
  const abasXl = abas.map((a, i) => (i === 0 ? { ...a, linhas: xlMensal } : i === 1 ? { ...a, linhas: xlReg } : a.nome === 'Empresa' ? { ...a, linhas: cabXl } : a));
  return { validacao: v, abas, abasXl };
}
// Excel: número e data gravados como número e data (somam e ordenam); o resto vai como texto
export function planilhaMapa(db, mes) { return gerarXlsx(tabelasMapa(db, mes).abasXl.map((a) => ({ nome: a.nome, linhas: a.linhas.map((l, r) => l.map((v) => (r > 0 && typeof v === 'string' && !/^\d{4}-\d{2}-\d{2}$/.test(v) ? { v, t: 'texto' } : v))) }))); }
// texto que começa com = + - @ tab ou CR vira fórmula no Excel/Planilhas: ganha apóstrofo na frente. Número de verdade (typeof number) e
// texto que é só número (-12,5) passam como estão.
export const textoSeguro = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) && !/^[-+]?\d+([.,]\d+)?(,\s*[-+]?\d+([.,]\d+)?)?$/.test(v) ? `'${v}` : v);
export const csv = (linhas) => '﻿' + linhas.map((l) => l.map((v) => { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'number' ? String(v).replace('.', ',') : String(textoSeguro(v)); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\r\n');
export const csvMapa = (db, mes) => csv(tabelasMapa(db, mes).abas[1].linhas);

// ---------------------------------------------------------------- MAPA: fechar o mês com lacre (tipo 'mapa_mes')
export async function retratoMes(db, mes, info) {
  const t = tabelasMapa(db, mes), e = db.empresa || {};
  return { v: 3, tipo: 'mapa_mes', ref: mes, empresa: { nome: e.nome || '', cnpj: e.cnpj || '', regMapa: e.regMapa || '' }, mes, semAtividade: t.validacao.semAtividade,
    protocoloSei: (info && info.protocoloSei) || null, enviadoEm: (info && info.enviadoEm) || null,
    aplicacoes: t.validacao.aplicacoes.map((x) => ({ id: x.id, lacre: (x.a.lacre && x.a.lacre.hash) || null, areaHa: areaDe(db, x.a) })),
    planilha: await sha256(canon(t.abas[1].linhas)), colunas: COLUNAS_MAPA.map((c) => c.chave) };
}
/**
 * Fecha o mês: confere, monta o retrato, calcula o hash, guarda em db.mapaMeses[mes] e põe na fila do servidor.
 * o = { protocoloSei (obrigatório), enviadoEm, por, agora (ms|ISO), motivo (obrigatório para reabrir um mês já fechado), fila }
 */
export async function fecharMes(db, mes, o) {
  o = o || {};
  if (!/^\d{4}-\d{2}$/.test(String(mes))) throw new Error('Mês inválido.');
  const v = validarMes(db, mes);
  if (!v.ok) throw new Error(`Ainda há ${v.pendencias} pendência(s) no mês. Resolva antes de fechar.`);
  const prot = String(o.protocoloSei || '').trim();
  if (!prot) throw new Error('Informe o número do protocolo do SEI antes de fechar o mês.');
  db.mapaMeses = db.mapaMeses || {};
  const reg = db.mapaMeses[mes] || {}, anterior = reg.lacre || null;
  if (anterior && !String(o.motivo || '').trim()) throw new Error('Este mês já está fechado. Para mudar, informe o motivo (vira uma nova versão).');
  const retrato = await retratoMes(db, mes, { protocoloSei: prot, enviadoEm: o.enviadoEm || null });
  const hash = await sha256(canon(retrato)), em = new Date(o.agora == null ? Date.now() : o.agora).toISOString();
  const versao = anterior ? (anterior.versao || 1) + 1 : 1;
  const L = { v: 3, versao, hash, em, por: o.por || '', retrato, local: true, servidor: null };
  if (anterior) L.motivo = String(o.motivo).trim();
  db.mapaMeses[mes] = { ...reg, status: 'fechado', protocoloSei: prot, enviadoEm: o.enviadoEm || reg.enviadoEm || null, semAtividade: v.semAtividade, fechadoEm: em, por: o.por || '',
    lacreId: null, lacre: L, anteriores: anterior ? lista(reg.anteriores).concat([anterior]) : lista(reg.anteriores) };
  enfileirarMes(db, mes, o.fila);
  return db.mapaMeses[mes];
}
export function corpoMes(db, mes) {
  const L = db.mapaMeses && db.mapaMeses[mes] && db.mapaMeses[mes].lacre; if (!L) return null;
  return { tipo: 'mapa_mes', ref: mes, versao: L.versao || 1, retrato: L.retrato, hashAparelho: L.hash, anexos: [], trajetos: [], lacradoAparelho: L.em, motivo: L.motivo || null };
}
export function enfileirarMes(db, mes, fila) {
  fila = fila || (globalThis.window && globalThis.window.hersaFila);
  const reg = db.mapaMeses && db.mapaMeses[mes], L = reg && reg.lacre;
  if (!L || L.servidor || !fila || typeof fila.enfileirar !== 'function') return false;
  // a fila é assíncrona e devolve { demo: true } quando a conta ainda não carregou: só vale como "na fila" se não for demo, e uma falha desmarca
  try { const r = fila.enfileirar({ tipo: 'lacre', id: `lacre:mapa_mes:${mes}:${L.versao || 1}`, dados: corpoMes(db, mes) }); L.naFila = true; Promise.resolve(r).then((x) => { if (x && x.demo) delete L.naFila; }, () => { delete L.naFila; }); return true; } catch (e) { return false; }
}
// recibo da fila (nuvem-hersa.js): { lacreTipo: 'mapa_mes', ref, hash, servidor: { id, versao, recebido, cadeia, assinatura, chave_id } }
export function registrarServidorMes(db, r) {
  const reg = r && db.mapaMeses && db.mapaMeses[r.ref]; if (!reg) return false;
  const L = [reg.lacre].concat(lista(reg.anteriores)).find((x) => x && (!r.hash || x.hash === r.hash));
  if (!L) return false;
  const s = r.servidor || {};
  L.servidor = { id: s.id, versao: s.versao, recebido: s.recebido, cadeia: s.cadeia, assinatura: s.assinatura, chave_id: s.chave_id };
  L.local = false; delete L.naFila;
  if (L === reg.lacre) reg.lacreId = s.id == null ? null : s.id;
  return true;
}

// ---------------------------------------------------------------- PDF: partes comuns
const COR_VOO = [[30, 74, 44], [61, 139, 217], [142, 68, 173], [194, 24, 91], [0, 131, 143], [93, 64, 55]];
export function marcaDe(db) {
  const e = db.empresa || {};
  const reg = [e.cnpj ? `CNPJ ${e.cnpj}` : '', e.regMapa ? `Registro MAPA ${e.regMapa}` : '', e.sipeagro ? `SIPEAGRO ${e.sipeagro}` : ''].filter(Boolean).join(' · ');
  const local = [e.cidade && e.uf ? `${e.cidade}-${e.uf}` : e.cidade || '', e.tel || '', e.email || ''].filter(Boolean).join(' · ');
  return { nome: e.nome || 'Empresa de aplicação', linhas: [reg, local], logo: e.logoMini || '', cor: e.marcaCor || HERSA.verde };
}
const rodapeDe = (db, agora, extra) => {
  const f = fusoEmpresa(db), l = utcParaLocal(new Date(agora).toISOString(), f);
  return `Gerado no aparelho em ${dataBr(l.dia)} às ${l.hm} (${rotuloFuso(f)}) pelo sistema Hersa.${extra ? ` ${extra}` : ''}`;
};
const ehDemo = (db) => !!(db.demo || (db.cfg && db.cfg.exemplo));
// camadas do mapa vetorial: perímetro, talhão (com buracos), trajetos, áreas sensíveis
export function camadasMapa(x, o) {
  o = o || {};
  const cor = corHex(x.empresa.marcaCor, HERSA.laranja), camadas = [], legenda = [], enq = [];
  const laranja = corHex(HERSA.laranja);
  if (x.f && lista(x.f.perimetro).length > 2) { camadas.push({ tipo: 'poligono', aneis: [x.f.perimetro], preencher: null, contorno: [150, 140, 110], larg: 0.35, tracejado: true }); legenda.push({ cor: [150, 140, 110], texto: 'Divisa da fazenda', forma: 'linha', tracejado: true }); }
  const polis = x.t ? (x.t.geom && lista(x.t.geom.coords).length ? x.t.geom.coords : x.t.pol ? [[x.t.pol]] : []) : [];
  polis.forEach((p, i) => { camadas.push({ tipo: 'poligono', aneis: p, preencher: clarear(laranja, 0.78), contorno: laranja, larg: 0.6, rotulo: i === 0 ? `Talhão ${x.t.nome}` : null }); p.forEach((r) => enq.push(...r)); });
  if (polis.length) legenda.push({ cor: laranja, preencher: clarear(laranja, 0.78), texto: `Talhão ${x.t.nome} (${n1(x.at)} ha)` });
  let nTraj = 0;
  // uma cor e um item de legenda por drone (o mesmo drone faz vários voos)
  const corDrone = new Map();
  x.voos.forEach((v) => {
    const l = x.linhaDe(v); if (!l) return;
    const chave = v.droneId || '?', d = acha(x.db, 'drones', v.droneId);
    if (!corDrone.has(chave)) { corDrone.set(chave, COR_VOO[corDrone.size % COR_VOO.length]); legenda.push({ cor: corDrone.get(chave), texto: `Trajeto ${d ? d.nome : 'drone'}`, forma: 'linha' }); }
    nTraj++;
    camadas.push({ tipo: 'linha', pts: l, cor: corDrone.get(chave), larg: 0.12 }); enq.push(...l);
  });
  if (nTraj) polis.forEach((p) => camadas.push({ tipo: 'poligono', aneis: p, preencher: null, contorno: laranja, larg: 0.7 }));
  const sens = lista(x.f && x.f.sensiveis);
  const dist = new Map(distancias(x.t, sens, x.db.cfg || null).map((d) => [d.s.id || d.s.nome, d]));
  const tipos = new Set();
  sens.forEach((s) => {
    const d = dist.get(s.id || s.nome); if (!d || d.d > (o.raio || 2500)) return;
    const c = corHex((TIPOS[s.tipo] || TIPOS.outro).cor), rot = `${s.nome || rotuloTipo(s.tipo)} · ${textoDistancia(d.d)}`;
    if (Array.isArray(s.ponto)) { camadas.push({ tipo: 'ponto', pt: s.ponto, cor: c, rotulo: rot }); enq.push(s.ponto); }
    else if (lista(s.linha).length > 1) { camadas.push({ tipo: 'linha', pts: s.linha, cor: c, larg: 0.8, rotulo: rot }); enq.push(...s.linha); }
    else if (lista(s.pol).length > 2) { camadas.push({ tipo: 'poligono', aneis: [s.pol], preencher: clarear(c, 0.75), contorno: c, larg: 0.4, rotulo: rot }); enq.push(...s.pol); }
    tipos.add(s.tipo);
  });
  tipos.forEach((t) => legenda.push({ cor: corHex((TIPOS[t] || TIPOS.outro).cor), texto: rotuloTipo(t), forma: 'ponto' }));
  return { camadas, legenda, enquadrar: enq, trajetos: nTraj, vazio: 'Talhão sem desenho cadastrado.', nota: 'Desenho vetorial feito com as coordenadas registradas (sem imagem de satélite). Distâncias medidas até a borda do talhão.' };
}
const linhaClima = (c) => [c.h || (c.emUTC ? utcParaLocal(c.emUTC, 'America/Sao_Paulo').hm : ''), rotuloOrigem(c), c.vento == null ? '' : `${n0(c.vento)} km/h`, c.rajada == null ? '' : `${n0(c.rajada)} km/h`,
  c.dir == null ? '' : `de ${rumo(c.dir)}`, c.temp == null ? '' : `${n0(c.temp)} °C`, c.ur == null ? '' : `${n0(c.ur)}%`, c.dt == null ? '' : n1(c.dt)];
const COLS_CLIMA = [{ titulo: 'Hora (local)', larg: 18 }, { titulo: 'Origem do dado', larg: 44 }, { titulo: 'Vento', larg: 18, alinhar: 'right' }, { titulo: 'Rajada', larg: 18, alinhar: 'right' },
  { titulo: 'Direção', larg: 18 }, { titulo: 'Temp.', larg: 16, alinhar: 'right' }, { titulo: 'Umidade', larg: 18, alinhar: 'right' }, { titulo: 'Delta T (°C)', alinhar: 'right' }];
const amostra = (ls, max) => { if (ls.length <= max) return ls; const p = (ls.length - 1) / (max - 1); return Array.from({ length: max }, (_, i) => ls[Math.round(i * p)]); };
function tabelaClima(D, ls, max) {
  const s = amostra(ls, max || 30);
  D.tabela({ colunas: COLS_CLIMA, linhas: s.map((c) => ({ celulas: linhaClima(c), destaque: c.origem === 'medicao' ? 'ok' : null })), vazio: 'Nenhuma leitura.' });
  if (s.length < ls.length) D.paragrafo(`Mostrando ${s.length} de ${ls.length} leituras, espaçadas igualmente. A série completa sai na exportação (CSV).`, { tam: 7.5, cor: [96, 104, 99] });
}
const pessoaDoc = (p) => { const c = docDe(p, 'caar'); return `${p.nome}${c.numero ? ` · ${c.numero}` : ' · sem CAAR cadastrado'}${c.vence ? ` (válido até ${dataBr(c.vence)})` : ''}`; };
const droneDoc = (d) => { const s = docDe(d, 'sisant'), r = docDe(d, 'reta'); return `${d.nome}${d.modelo ? ` (${d.modelo})` : ''} · SISANT ${s.numero || 'não cadastrado'}${r.numero ? ` · ${/^RETA/i.test(r.numero) ? '' : 'RETA '}${r.numero}${r.vence ? ` até ${dataBr(r.vence)}` : ''}` : ''}`; };
function textoLacre(x) {
  const L = x.a.lacre; if (!L) return { titulo: 'Sem registro lacrado', texto: 'Esta aplicação não tem lacre: os dados podem ter sido mudados depois do encerramento.', tipo: 'grave' };
  const est = estadoServidor(x.a), fz = fusoEmpresa(x.db);
  // se a fila sabe por que não subiu (lacre grande demais, trajeto acima de 5 MB, servidor recusou), o documento diz o motivo de verdade
  const mot = lista(x.motivosFila);
  const srv = est === 'servidor' ? `Registrado no servidor em ${quandoLocal(L.servidor.recebido, fz)}.` : est === 'aguardando' ? (mot.length ? `Lacrado no aparelho, mas ainda não foi para o servidor: ${mot.join(' ')}` : 'Lacrado no aparelho, aguardando o servidor (sobe sozinho quando houver sinal).') : 'Lacre antigo, só no aparelho.';
  return { titulo: `Código do registro: ${codigoCurto(L.hash)}`, tipo: est === 'servidor' ? 'ok' : 'aviso',
    texto: `Lacrado no aparelho em ${quandoLocal(L.em, fz)}${L.por ? ` por ${L.por}` : ''}. ${srv} O lacre prova que estes dados não foram alterados depois de chegar ao servidor; não prova que o dado de campo estava certo.` };
}
function blocoQr(D, x, link) {
  const tl = textoLacre(x);
  const temQr = link && link.url;
  D.precisa(temQr ? 44 : 22);
  const y0 = D.y;
  if (temQr) D.qr(link.url, { x: D.W - D.M - 34, y: y0, tam: 34 });
  const larg = temQr ? D.LARG - 40 : D.LARG;
  D.paragrafo(tl.titulo, { negrito: true, tam: 10, larg });
  D.paragrafo(tl.texto, { tam: 8.2, larg });
  if (x.a.lacre) D.paragrafo(`SHA-256: ${x.a.lacre.hash}`, { tam: 6.8, larg, cor: [96, 104, 99] });
  if (temQr) D.paragrafo(`${link.demo ? 'Link de exemplo da demonstração (não abre o portal). ' : 'Aponte a câmera para o QR: o portal mostra este relatório e confere o lacre. '}${link.url}`, { tam: 7.6, larg });
  D.y = Math.max(D.y, y0 + (temQr ? 37 : 0));
}

// ---------------------------------------------------------------- PDF: relatório da aplicação
/** o = { link: {url, demo}, trajetos: {vooId: linha}, agora, comprimir } -> { blob, bytes, nome, paginas } */
export async function pdfRelatorio(db, a, o) {
  o = o || {};
  const x = contextoAplicacao(db, a, o), agora = o.agora || Date.now(); x.motivosFila = o.motivosFila;
  const D = await novoDoc({ titulo: 'Relatório da aplicação', subtitulo: `${x.f ? x.f.nome : ''} · talhão ${x.t ? x.t.nome : ''} · ${dataBr(a.dia)}`, marca: marcaDe(db),
    rodape: { texto: rodapeDe(db, agora), codigo: a.lacre ? `registro ${codigoCurto(a.lacre.hash)}` : 'sem lacre' }, comprimir: o.comprimir, demo: ehDemo(db),
    propriedades: { subject: 'Relatório de aplicação com drone', keywords: 'aplicação, drone, relatório, Hersa' } });
  if (a.status !== 'concluida') D.caixa('A aplicação ainda não foi encerrada: o relatório fica completo e é lacrado quando o piloto encerra o talhão.', { tipo: 'aviso', titulo: 'Relatório parcial' });
  D.secao('Resumo');
  D.campos([['Contratante', x.cl && x.cl.nome], ['Fazenda', x.f && x.f.nome], ['Município', x.f && `${x.f.municipio || ''}-${x.f.uf || ''}`],
    ['Talhão e cultura', x.t && `${x.t.nome} · ${(x.r && x.r.cultura) || x.t.cultura || ''}`], ['Data', dataBr(a.dia)], ['Horário', `${a.ini || '—'} às ${a.fim || '—'} (${rotuloFuso(x.fuso)})`],
    ['Área aplicada', `${n1(x.area)} ha${x.at ? ` (${n0(Math.min(100, x.area / x.at * 100))}% do talhão)` : ''}`, true], ['Área do talhão', x.at ? `${n1(x.at)} ha` : ''], ['Calda gasta', x.calda ? `${n0(x.calda)} L` : ''],
    ['Tempo de voo', x.minutos ? `${Math.floor(x.minutos / 60)}h${String(x.minutos % 60).padStart(2, '0')}` : ''], ['Ordem de serviço', x.os && x.os.num], ['Contrato', x.c && x.c.numero]], { colunas: 3 });
  D.secao('Mapa da aplicação');
  D.mapa(camadasMapa(x));
  D.secao('Produto e receituário agronômico');
  if (x.r) {
    D.campos([['Receita', `nº ${x.r.numero || '—'}${x.r.emitida ? ` · emitida ${dataBr(x.r.emitida)}` : ''}`], ['Responsável técnico', x.rt && `${x.rt.nome}${(docDe(x.rt, 'caar').numero || docDe(x.rt, 'art').numero) ? ` · ${docDe(x.rt, 'caar').numero || docDe(x.rt, 'art').numero}` : ''}`],
      ['Alvo', x.r.alvo], ['Cultura e estádio', [x.r.cultura, x.r.estadio].filter(Boolean).join(' · ')], ['Taxa de aplicação', x.r.taxaLha != null || x.r.calda != null ? `${n0(x.r.taxaLha != null ? x.r.taxaLha : x.r.calda)} L/ha` : ''],
      ['Gota', x.r.gota], ['Reentrada e carência', [x.r.reentradaH != null ? `${x.r.reentradaH} h` : '', x.r.carenciaD != null ? `${x.r.carenciaD} dias` : ''].filter(Boolean).join(' · ')], ['Modalidade', x.r.modalidade]], { colunas: 2 });
    D.tabela({ colunas: [{ titulo: 'Produto', larg: 60 }, { titulo: 'Ingrediente ativo', larg: 50 }, { titulo: 'Registro', larg: 28 }, { titulo: 'Dose', alinhar: 'right' }],
      linhas: x.itens.map((i) => [i.p.nome, i.p.ingrediente, registroReal(i.p) || REG_VAZIO, i.dose != null ? `${n2(i.dose)} ${i.unidade || 'L/ha'}` : '']) });
    const totP = totalProduto(a, x.itens, x.area);
    if (totP.length) D.paragrafo(`Total de produto: ${textoTotalProduto(totP)}${a.produtoEstimado ? ' (estimado pela receita: área x dose; o piloto não anotou o total gasto)' : totP.some((t) => t.un !== 'L') ? ' (o que não é litro vem da conta área x dose)' : ''}. Taxa real de calda: ${x.area ? `${n1(x.calda / x.area)} L/ha` : '—'}.`, { tam: 8.6 });
  } else D.caixa('Nenhum receituário agronômico vinculado a esta aplicação.', { tipo: 'grave' });
  D.secao('Clima durante a aplicação', 'cada leitura com a origem do dado');
  const g = climaPorOrigem(a);
  ['medicao', 'previsao'].forEach((k) => { const r = resumoClimaDe(g[k]); if (r) D.paragrafo(`${rotuloOrigem(k === 'medicao' ? g.medicao[0] : k)}: vento ${r.vento} km/h${r.rumo ? ` de ${r.rumo}` : ''}, rajada ${r.rajada || '—'} km/h, ${r.temp} °C, umidade ${r.ur}%, Delta T ${r.dt || '—'} °C (${r.n} leituras).`, { tam: 8.6 }); });
  if (!g.medicao.length) D.paragrafo('Sem medição em campo registrada: os números abaixo são previsão do modelo para o ponto, não medição.', { tam: 8.2, italico: true });
  tabelaClima(D, g.medicao.concat(g.previsao), 26);
  if (lista(a.pausas).length) { D.secao('Pausas'); D.tabela({ colunas: [{ titulo: 'Início', larg: 22 }, { titulo: 'Fim', larg: 22 }, { titulo: 'Motivo' }], linhas: a.pausas.map((p) => [p.ini, p.fim, p.motivo]) }); }
  D.secao('Voos');
  D.tabela({ colunas: [{ titulo: 'Drone', larg: 26 }, { titulo: 'Piloto', larg: 40 }, { titulo: 'Início', larg: 16 }, { titulo: 'Fim', larg: 16 }, { titulo: 'Min', larg: 14, alinhar: 'right' }, { titulo: 'Calda', larg: 20, alinhar: 'right' }, { titulo: 'Área', larg: 20, alinhar: 'right' }, { titulo: 'Origem do dado' }],
    linhas: x.voos.map((v) => [(acha(db, 'drones', v.droneId) || {}).nome, (acha(db, 'pessoas', v.pilotoId) || {}).nome, v.ini, v.fim, v.minutos != null ? n0(v.minutos) : '', v.caldaL != null ? `${n0(v.caldaL)} L` : '', v.areaHa != null ? `${n1(v.areaHa)} ha` : x.linhaDe(v) ? 'pelo trajeto' : '', ORIGEM_VOO[v.origem] || v.origem || '']), vazio: 'Nenhum voo registrado.' });
  D.secao('Equipe, equipamento e registros');
  D.campos([['Empresa aplicadora', `${x.empresa.nome || ''}${x.empresa.regMapa ? ` · Registro MAPA ${x.empresa.regMapa}` : ''}`], ['Pilotos', x.pilotos.map(pessoaDoc).join('\n')], ['Drones', x.drones.map(droneDoc).join('\n')],
    ['Seguro', lista(db.docs).filter((d) => /seguro/i.test(d.tipo)).map((d) => d.numero).concat(x.drones.map((d) => { const c = docDe(d, 'casco'); return c.numero ? `casco ${d.nome}: ${c.numero}${c.vence ? ` até ${dataBr(c.vence)}` : ''}` : ''; })).filter(Boolean).join(' · ')]], { colunas: 1 });
  const ds = distancias(x.t, lista(x.f && x.f.sensiveis), db.cfg || null);
  if (ds.length) { D.secao('Áreas sensíveis perto do talhão'); D.tabela({ colunas: [{ titulo: 'Área', larg: 70 }, { titulo: 'Tipo', larg: 50 }, { titulo: 'Distância', larg: 25, alinhar: 'right' }, { titulo: 'Faixa da empresa', alinhar: 'right' }],
    linhas: ds.map((d) => ({ celulas: [d.s.nome, rotuloTipo(d.s.tipo), textoDistancia(d.d), d.faixa != null ? `${textoDistancia(d.faixa)}${d.perto ? ' (dentro)' : ''}` : 'não definida'], destaque: d.perto ? 'alerta' : null })) }); }
  D.secao('Aceite do contratante');
  if (a.aceite) D.paragrafo(`Aceito por ${a.aceite.nome} em ${a.aceite.emUTC ? quandoLocal(a.aceite.emUTC, x.fuso) : `${dataBr(a.aceite.em)} ${String(a.aceite.em || '').slice(11, 16)}`} (${a.aceite.via || ''}).`, { tam: 9 });
  else D.paragrafo(a.status === 'concluida' ? `Aguardando o aceite. Contestação: até ${(db.cfg && db.cfg.contestacaoH) || 48} h depois do envio, com laudo.` : 'O aceite aparece depois do encerramento.', { tam: 9 });
  const corr = lista(a.correcoes), comp = Object.entries(a.complementos || {});
  if (corr.length || comp.length) {
    D.secao('Correções e complementos depois do lacre');
    D.tabela({ colunas: [{ titulo: 'Quando', larg: 24 }, { titulo: 'Quem', larg: 34 }, { titulo: 'O quê', larg: 60 }, { titulo: 'Motivo' }],
      linhas: corr.map((c) => [dataBr(c.em), c.quem, `${c.campo}: de "${c.de}" para "${c.para}"`, c.motivo]).concat(comp.map(([k, c]) => [ehObj(c) ? dataBr(c.em) : '', ehObj(c) ? c.por : '', `${(COL[k] || {}).titulo || k}: ${ehObj(c) ? c.valor : c}`, 'complemento para o relatório MAPA'])) });
  }
  D.secao('Registro lacrado e conferência');
  blocoQr(D, x, o.link);
  const bytes = D.bytes();
  return { bytes, blob: new Blob([bytes], { type: 'application/pdf' }), nome: `relatorio-${slug(x.f && x.f.nome)}-${slug(x.t && x.t.nome)}-${a.dia || ''}.pdf`, paginas: D.paginas() };
}
const ORIGEM_VOO = { 'dji-xlsx': 'arquivo DJI (planilha)', 'dji-kml': 'arquivo DJI (KML)', kml: 'arquivo KML', xag: 'arquivo XAG', csv: 'arquivo CSV', manual: 'digitado pelo piloto' };

// ---------------------------------------------------------------- PDF: dossiê de defesa contra deriva
/** o = { link, trajetos, agora, comprimir, reanalise: {horas, baixadaEm, fonte} } */
export async function pdfDossie(db, a, o) {
  o = o || {};
  const x = contextoAplicacao(db, a, o), agora = o.agora || Date.now(), fz = x.fuso; x.motivosFila = o.motivosFila;
  const D = await novoDoc({ titulo: 'Dossiê da aplicação', subtitulo: `registro para defesa em caso de deriva · ${dataBr(a.dia)}`, marca: marcaDe(db),
    rodape: { texto: rodapeDe(db, agora, 'Reúne registros do sistema; não substitui laudo técnico.'), codigo: a.lacre ? `registro ${codigoCurto(a.lacre.hash)}` : 'sem lacre' }, comprimir: o.comprimir, demo: ehDemo(db),
    propriedades: { subject: 'Dossiê de defesa contra deriva', keywords: 'deriva, dossiê, aplicação, drone, Hersa' } });
  D.caixa('Este dossiê junta, numa peça só, o que o sistema registrou sobre a aplicação: ordem de serviço, receita, mapa com trajeto e distâncias, clima (medição, previsão e reanálise, cada um com a origem), equipe, avisos a vizinhos, aceite, lacre e correções. Não substitui laudo técnico, perícia nem parecer do responsável técnico.', { tipo: 'info', titulo: 'O que é este documento' });
  D.secao('1. Identificação');
  D.campos([['Ordem de serviço', x.os && x.os.num], ['Contrato', x.c && x.c.numero], ['Contratante', x.cl && `${x.cl.nome}${x.cl.doc ? ` · ${x.cl.doc}` : ''}`], ['Fazenda', x.f && `${x.f.nome} · ${x.f.municipio || ''}-${x.f.uf || ''}`],
    ['Talhão', x.t && `${x.t.nome} · ${n1(x.at)} ha`], ['Área aplicada', `${n1(x.area)} ha`], ['Data', dataBr(a.dia)], ['Início e fim', `${a.ini || '—'} às ${a.fim || '—'} (${rotuloFuso(fz)})${a.iniUTC ? ` · UTC ${a.iniUTC.slice(11, 16)} a ${(a.fimUTC || '').slice(11, 16)}` : ''}`],
    ['CAR da fazenda', x.f && x.f.car]], { colunas: 3 });
  D.secao('2. Receituário agronômico');
  D.campos([['Receita', x.r && `nº ${x.r.numero}${x.r.emitida ? ` · emitida ${dataBr(x.r.emitida)}` : ''}`], ['Responsável técnico', x.rt && x.rt.nome], ['Produtos e doses', x.itens.map((i) => `${i.p.nome || '?'}${i.dose != null ? ` ${n2(i.dose)} ${i.unidade || 'L/ha'}` : ''}`).join(' + ')],
    ['Alvo', x.r && x.r.alvo], ['Gota', x.r && x.r.gota], ['Taxa', x.r && (x.r.taxaLha != null || x.r.calda != null) ? `${n0(x.r.taxaLha != null ? x.r.taxaLha : x.r.calda)} L/ha` : '']], { colunas: 2 });
  D.secao('3. Mapa: trajeto e áreas sensíveis');
  D.mapa({ ...camadasMapa(x, { raio: 4000 }), altura: 100 });
  const linhas = x.voos.map((v) => x.linhaDe(v)).filter(Boolean);
  const g = climaPorOrigem(a, o.reanalise);
  const dirRef = (resumoClimaDe(g.medicao) || resumoClimaDe(g.previsao) || {}).dir;
  const origemRef = g.medicao.length ? 'medicao' : 'previsao';
  const rs = x.t ? riscos(x.t, dirRef, { sensiveis: lista(x.f && x.f.sensiveis), cfg: db.cfg || null, trajetos: linhas, origemVento: origemRef }) : [];
  D.tabela({ colunas: [{ titulo: 'Área sensível', larg: 44 }, { titulo: 'Até o talhão', larg: 22, alinhar: 'right' }, { titulo: 'Até o trajeto', larg: 22, alinhar: 'right' }, { titulo: 'Faixa', larg: 18, alinhar: 'right' }, { titulo: 'Vento x direção da área' }],
    linhas: rs.map((r) => ({ celulas: [`${r.nome || rotuloTipo(r.tipo)} (${rotuloTipo(r.tipo)})`, textoDistancia(r.d), r.dTrajeto == null ? 'sem trajeto' : textoDistancia(r.dTrajeto), r.faixa == null ? 'não definida' : textoDistancia(r.faixa), r.motivo], destaque: r.nivel === 'alerta' ? 'alerta' : null })),
    vazio: 'Nenhuma área sensível cadastrada na fazenda.' });
  D.paragrafo(`Direção do vento usada na comparação: ${dirRef == null ? 'sem dado' : `de ${rumo(dirRef)} (${dirRef}°)`}, ${rotuloOrigem(origemRef)}. Faixas definidas pela empresa; confira a norma do estado, a bula e a receita.`, { tam: 7.8, cor: [96, 104, 99] });
  D.secao('4. Clima: três origens, cada uma com o seu rótulo');
  const blocoOrigem = (k, titulo, explica, vazioTxt) => {
    D.paragrafo(titulo, { negrito: true, tam: 9.6, depois: 0.5 }); D.paragrafo(explica, { tam: 7.8, cor: [96, 104, 99] });
    if (!g[k].length) { D.caixa(vazioTxt, { tipo: k === 'medicao' ? 'aviso' : 'info' }); return; }
    const r = resumoClimaDe(g[k]);
    D.paragrafo(`Resumo: vento ${r.vento} km/h${r.rumo ? ` de ${r.rumo}` : ''} · rajada ${r.rajada || '—'} km/h · ${r.temp} °C · umidade ${r.ur}% · Delta T ${r.dt || '—'} °C.`, { tam: 8.4 });
    tabelaClima(D, g[k], 16);
  };
  blocoOrigem('medicao', 'Medição em campo', 'Leitura do anemômetro/estação digitada pelo piloto no campo, com o aparelho usado.', 'Medição em campo: não registrada nesta aplicação.');
  blocoOrigem('previsao', 'Previsão do modelo', `${FONTES.previsao}. É estimativa de modelo para o ponto, não medição.`, 'Previsão do modelo: nenhuma leitura guardada.');
  const rea = o.reanalise || a.reanalise;
  blocoOrigem('reanalise', 'Reanálise do modelo', `${FONTES.reanalise}${rea && rea.baixadaEm ? `, baixada em ${quandoLocal(rea.baixadaEm, fz)}` : ''}. Reconstrução histórica de modelo, não medição.`,
    o.reanaliseErro || 'Reanálise do modelo: não baixada (precisa de sinal; a Open-Meteo publica com alguns dias de atraso).');
  D.secao('5. Horários e pausas');
  D.tabela({ colunas: [{ titulo: 'Evento', larg: 50 }, { titulo: 'Hora local', larg: 30 }, { titulo: 'Detalhe' }],
    linhas: [['Início da aplicação', a.ini, rotuloFuso(fz)]].concat(lista(a.pausas).map((p) => ['Pausa', `${p.ini} a ${p.fim || '?'}`, p.motivo]), [['Fim da aplicação', a.fim, '']]) });
  D.secao('6. Equipe e equipamento');
  D.campos([['Pilotos (CAAR)', x.pilotos.map(pessoaDoc).join('\n')], ['Drones (SISANT/RETA)', x.drones.map(droneDoc).join('\n')], ['Responsável técnico', x.rt && `${x.rt.nome} · ${docDe(x.rt, 'caar').numero || docDe(x.rt, 'art').numero || 'registro não cadastrado'}`],
    ['Empresa', `${x.empresa.nome || ''} · Registro MAPA ${x.empresa.regMapa || 'não informado'}`]], { colunas: 1 });
  D.secao('7. Avisos a vizinhos');
  const viz = lista(x.f && x.f.vizinhos);
  D.tabela({ colunas: [{ titulo: 'Vizinho', larg: 54 }, { titulo: 'Como', larg: 30 }, { titulo: 'O que de fato aconteceu' }],
    linhas: lista(a.avisos).map((v) => { const p = viz.find((z) => z.id === v.vizinhoId) || {}; const quando = v.emUTC ? quandoLocal(v.emUTC, fz) : `${dataBr(v.em)} ${String(v.em || '').slice(11, 16)}`;
      return [p.nome || 'vizinho', v.via || '', `link de aviso gerado em ${quando}${v.abertoEm ? `; link aberto em ${quandoLocal(v.abertoEm, fz)}` : '; abertura do link não registrada'}${v.recebidoEm ? `; "recebi o aviso" em ${quandoLocal(v.recebidoEm, fz)}` : ''}`]; }),
    vazio: 'Nenhum aviso registrado.' });
  D.paragrafo('"Link gerado" quer dizer que a mensagem foi preparada no WhatsApp; não prova que o vizinho leu.', { tam: 7.6, cor: [96, 104, 99] });
  D.secao('8. Aceite do contratante');
  D.paragrafo(a.aceite ? `Aceito por ${a.aceite.nome} em ${a.aceite.emUTC ? quandoLocal(a.aceite.emUTC, fz) : dataBr(a.aceite.em)} (${a.aceite.via || ''}).` : 'Sem aceite registrado.', { tam: 9 });
  if (a.contestacao) D.paragrafo(`Contestação: ${a.contestacao.texto || ''} (${a.contestacao.em ? quandoLocal(a.contestacao.em, fz) : ''}).`, { tam: 9 });
  D.secao('9. Lacre do servidor e como conferir');
  blocoQr(D, x, o.link);
  const L = a.lacre;
  if (L && L.servidor) D.campos([['Registro no servidor', `nº ${L.servidor.id} · versão ${L.servidor.versao || L.versao || 1}`], ['Recebido (hora do servidor)', quandoLocal(L.servidor.recebido, fz)], ['Chave', L.servidor.chave_id],
    ['Cadeia', L.servidor.cadeia], ['Assinatura Ed25519', L.servidor.assinatura]], { colunas: 1 });
  let conf = null; try { conf = L ? await conferir(a, db) : null; } catch (e) { conf = null; }
  if (conf) D.paragrafo(`Conferência feita agora neste aparelho: ${conf.igual ? 'os dados atuais batem com o lacre.' : conf.retratoIntacto ? `os dados atuais diferem do lacre${conf.mudou && conf.mudou.length ? ` (mudou depois: ${conf.mudou.join(' e ')})` : ''} (${conf.correcoes} correção registrada).` : 'o próprio lacre foi mexido: não confere.'}`, { tam: 8.6, negrito: true });
  D.paragrafo('Como conferir sem depender da empresa: (1) o código SHA-256 acima é o hash do retrato canônico da aplicação (JSON com as chaves em ordem alfabética); (2) o servidor guarda o registro só para inserção, encadeado com o anterior da empresa; (3) a assinatura Ed25519 confere com a chave pública publicada em hersa/lacre-chave.json. O portal do QR faz essas contas no navegador de quem abre.', { tam: 7.8 });
  D.secao('10. Histórico de correções');
  D.tabela({ colunas: [{ titulo: 'Quando', larg: 26 }, { titulo: 'Quem', larg: 34 }, { titulo: 'O quê', larg: 62 }, { titulo: 'Motivo' }],
    linhas: lista(a.correcoes).map((c) => [dataBr(c.em), c.quem, `${c.campo}: de "${c.de}" para "${c.para}"`, c.motivo]).concat(lista(a.lacresAnteriores).map((l) => [dataBr(l.em), l.por, `versão anterior do lacre ${codigoCurto(l.hash)}`, l.motivo || ''])),
    vazio: 'Nenhuma correção depois do lacre.' });
  D.caixa('Este dossiê não substitui laudo técnico, perícia ou parecer do responsável técnico. A decisão de aplicar foi do responsável técnico e do piloto; o sistema registra e orienta.', { tipo: 'aviso' });
  const bytes = D.bytes();
  return { bytes, blob: new Blob([bytes], { type: 'application/pdf' }), nome: `dossie-${slug(x.f && x.f.nome)}-${slug(x.t && x.t.nome)}-${a.dia || ''}.pdf`, paginas: D.paginas() };
}

// ---------------------------------------------------------------- PDF: relatório MAPA do mês
export async function pdfMapaMes(db, mes, o) {
  o = o || {};
  const t = tabelasMapa(db, mes), v = t.validacao, agora = o.agora || Date.now(), reg = (db.mapaMeses || {})[mes] || {};
  const D = await novoDoc({ titulo: 'Relatório mensal de aplicação', subtitulo: `${nomeMes(mes)} · Portaria MAPA 298/2021`, marca: marcaDe(db), rodape: { texto: rodapeDe(db, agora), codigo: reg.lacre ? `mês ${codigoCurto(reg.lacre.hash)}` : '' },
    comprimir: o.comprimir, demo: ehDemo(db), paisagem: true, propriedades: { subject: `Relatório MAPA ${mes}`, keywords: 'MAPA, relatório mensal, aviação agrícola, drone' } });
  const e = db.empresa || {};
  D.campos([['Empresa', e.nome], ['CNPJ', e.cnpj], ['Registro no MAPA', e.regMapa], ['Mês de referência', nomeMes(mes)], ['Prazo', dataBr(prazoMes(mes))], ['Protocolo SEI', reg.protocoloSei || 'ainda não informado']], { colunas: 3 });
  if (!v.ok && !v.semAtividade) D.caixa(`${v.pendencias} pendência(s) no mês. Este arquivo é RASCUNHO até tudo ser resolvido.`, { tipo: 'aviso', titulo: 'Rascunho' });
  if (v.semAtividade) {
    D.espaco(6);
    D.paragrafo(NENHUMA, { negrito: true, tam: 18 });
    D.paragrafo(`Declaramos que a empresa ${e.nome || ''}${e.regMapa ? `, registro MAPA ${e.regMapa},` : ''} não realizou aplicação aérea com aeronave remotamente pilotada (drone) em ${nomeMes(mes)}.`, { tam: 10 });
  } else {
    D.secao('Aplicações do mês', `${v.aplicacoes.length} aplicação(ões) · ${n2(v.aplicacoes.reduce((s, z) => s + areaDe(db, z.a), 0))} ha`);
    // página deitada (paisagem): cabem contratante e propriedade além das 10 colunas de antes (a última pega o que sobra)
    const cols = ['data', 'contratante', 'propriedade', 'municipio', 'cultura', 'aeronave', 'atividade', 'area', 'horas', 'produto', 'dose', 'volume'];
    const larg = [17, 28, 28, 24, 17, 32, 24, 14, 18, 26, 22];
    D.tabela({ tam: 6.8, colunas: cols.map((k, i) => ({ titulo: COL[k].titulo, larg: larg[i], alinhar: ['area', 'horas', 'volume'].includes(k) ? 'right' : undefined })),
      linhas: v.aplicacoes.map((z) => ({ celulas: cols.map((k) => z.valores[k]), destaque: z.pendencias.length ? 'alerta' : null })) });
    const abaPend = t.abas.find((b) => b.nome === 'Pendências');
    if (abaPend) {
      D.secao('Pendências e recomendações', v.pendencias ? `${v.pendencias} exigida(s) pela Portaria` : 'nada exigido pela Portaria falta');
      D.tabela({ tam: 7.4, colunas: [{ titulo: 'Tipo', larg: 24 }, { titulo: 'Aplicação', larg: 78 }, { titulo: 'Campo', larg: 52 }, { titulo: 'O que fazer' }], linhas: abaPend.linhas.slice(1).map((l) => ({ celulas: l, destaque: l[0] === 'Falta' ? 'alerta' : null })) });
    }
  }
  if (reg.lacre) { D.secao('Mês fechado'); D.paragrafo(`Fechado em ${quandoLocal(reg.lacre.em, fusoEmpresa(db))}. Código ${codigoCurto(reg.lacre.hash)}. ${reg.lacre.servidor ? `Registrado no servidor em ${quandoLocal(reg.lacre.servidor.recebido, fusoEmpresa(db))}.` : 'Aguardando o servidor.'}`, { tam: 8.6 }); }
  D.paragrafo('Campos conforme a Portaria MAPA 298/2021 (art. 10 e 11). Confira com a planilha oficial vigente e com o seu responsável técnico.', { tam: 7.6, cor: [96, 104, 99] });
  const bytes = D.bytes();
  return { bytes, blob: new Blob([bytes], { type: 'application/pdf' }), nome: `MAPA-${mes}${v.semAtividade ? '-sem-atividade' : ''}.pdf`, paginas: D.paginas() };
}

// ---------------------------------------------------------------- exportação completa (ida e volta)
const escX = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// cada lista vira uma tabela: colunas = todas as chaves; objeto/lista vira JSON na célula
export function tabela(itens) {
  const ks = []; lista(itens).forEach((i) => { if (ehObj(i)) Object.keys(i).forEach((k) => { if (!ks.includes(k)) ks.push(k); }); });
  const tira = new Set(['pol', 'geom', 'linha', 'perimetro', 'retrato']);
  const cols = ks.filter((k) => !tira.has(k));
  return [cols].concat(lista(itens).filter(ehObj).map((i) => cols.map((k) => { const v = i[k]; return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v; })));
}
export const COLECOES_EXPORTA = ['clientes', 'fazendas', 'talhoes', 'ordens', 'aplicacoes', 'contratos', 'receitas', 'produtos', 'pessoas', 'drones', 'baterias', 'manutencoes', 'despesas', 'insumos', 'docs', 'orcamentos', 'log'];
export function tabelasTudo(db) {
  const t = {};
  COLECOES_EXPORTA.forEach((k) => { if (lista(db[k]).length) t[k] = tabela(db[k]); });
  const voos = []; lista(db.aplicacoes).forEach((a) => lista(a.voos).forEach((v) => voos.push({ aplicacaoId: a.id, ...v })));
  if (voos.length) t.voos = tabela(voos);
  const clima = []; lista(db.aplicacoes).forEach((a) => lista(a.clima).forEach((c) => clima.push({ aplicacaoId: a.id, dia: a.dia, origemRotulo: rotuloOrigem(c), leitura: textoLeitura(c), ...c })));
  if (clima.length) t.clima = tabela(clima);
  return t;
}
const aneisGeo = (r) => { const q = r.map((p) => [p[1], p[0]]); if (q.length && (q[0][0] !== q[q.length - 1][0] || q[0][1] !== q[q.length - 1][1])) q.push(q[0]); return q; };
export function geojsonTalhoes(db) {
  return { type: 'FeatureCollection', features: lista(db.talhoes).filter((t) => (t.geom && lista(t.geom.coords).length) || lista(t.pol).length > 2).map((t) => {
    const f = acha(db, 'fazendas', t.fazendaId) || {};
    const coords = (t.geom && lista(t.geom.coords).length ? t.geom.coords : [[t.pol]]).map((p) => p.map(aneisGeo));
    return { type: 'Feature', properties: { id: t.id, nome: t.nome, fazenda: f.nome || '', cultura: t.cultura || '', areaHa: Math.round(areaTalhao(t) * 100) / 100 }, geometry: { type: 'MultiPolygon', coordinates: coords } };
  }) };
}
export function geojsonTrajetos(db, trajetos) {
  const fs = [];
  lista(db.aplicacoes).forEach((a) => lista(a.voos).forEach((v) => { const l = lista(v.linha).length > 1 ? v.linha : lista((trajetos || {})[v.id]); if (l.length > 1) fs.push({ type: 'Feature', properties: { aplicacaoId: a.id, vooId: v.id, dia: a.dia, drone: (acha(db, 'drones', v.droneId) || {}).nome || '' }, geometry: { type: 'LineString', coordinates: l.map((p) => [p[1], p[0]]) } }); }));
  return { type: 'FeatureCollection', features: fs };
}
export function kmlDe(geo, nome) {
  const pm = geo.features.map((f) => {
    const n = escX(f.properties.nome || `${f.properties.dia || ''} ${f.properties.drone || ''}`.trim());
    const anel = (r) => `<LinearRing><coordinates>${r.map((p) => `${p[0]},${p[1]},0`).join(' ')}</coordinates></LinearRing>`;
    const g = f.geometry.type === 'LineString' ? `<LineString><coordinates>${f.geometry.coordinates.map((p) => `${p[0]},${p[1]},0`).join(' ')}</coordinates></LineString>`
      : `<MultiGeometry>${f.geometry.coordinates.map((p) => `<Polygon><outerBoundaryIs>${anel(p[0])}</outerBoundaryIs>${p.slice(1).map((h) => `<innerBoundaryIs>${anel(h)}</innerBoundaryIs>`).join('')}</Polygon>`).join('')}</MultiGeometry>`;
    return `<Placemark><name>${n}</name>${g}</Placemark>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${escX(nome)}</name>${pm}</Document></kml>`;
}
const LEIAME = (db, quando) => `Cópia completa do Hersa · ${db.empresa && db.empresa.nome ? db.empresa.nome : ''}
Gerada em ${quando}.

hersa-copia.json      todos os dados (é o arquivo que o Hersa usa para restaurar: Configurações > Restaurar cópia)
trajetos/*.json       trajetos dos voos guardados no aparelho ([lat, lon] por ponto)
anexos/               arquivos guardados no aparelho (receitas, fotos, logo)
planilhas/*.csv       cada lista numa planilha (separador ";", abre no Excel)
hersa-dados.xlsx      as mesmas listas em abas do Excel
mapas/                talhões e trajetos em KML (Google Earth) e GeoJSON; talhões também em shapefile (talhoes-shp/)

Os dados são seus. Para levar a outro sistema, use as planilhas e os mapas.
`;
/**
 * Junta tudo num .zip. o = { trajetos: {vooId: linha} (os que não estão no documento), anexos: [{ caminho, bytes }], agora }
 * Devolve { blob, nome, arquivos: [nomes] }.
 */
export async function exportarTudo(db, o) {
  o = o || {};
  const enc = (s) => new TextEncoder().encode(s), arqs = [];
  const quando = quandoLocal(new Date(o.agora || Date.now()).toISOString(), fusoEmpresa(db));
  arqs.push(['LEIAME.txt', enc(LEIAME(db, quando))]);
  arqs.push(['hersa-copia.json', enc(JSON.stringify(db))]);
  Object.entries(o.trajetos || {}).forEach(([id, l]) => { if (lista(l).length) arqs.push([`trajetos/${slug(id)}.json`, enc(JSON.stringify({ vooId: id, linha: l }))]); });
  lista(o.anexos).forEach((x) => { if (x && x.bytes) arqs.push([`anexos/${String(x.caminho || x.nome || 'arquivo').split('/').pop().replace(/[^A-Za-z0-9._-]+/g, '-')}`, x.bytes instanceof Uint8Array ? x.bytes : new Uint8Array(x.bytes)]); });
  const t = tabelasTudo(db);
  Object.entries(t).forEach(([k, linhas]) => arqs.push([`planilhas/${k}.csv`, enc(csv(linhas))]));
  const xl = gerarXlsx(Object.entries(t).map(([k, linhas]) => ({ nome: k, linhas })));
  arqs.push(['hersa-dados.xlsx', new Uint8Array(await xl.arrayBuffer())]);
  const gt = geojsonTalhoes(db), gj = geojsonTrajetos(db, o.trajetos);
  arqs.push(['mapas/talhoes.geojson', enc(JSON.stringify(gt))], ['mapas/talhoes.kml', enc(kmlDe(gt, 'Talhões'))]);
  if (gj.features.length) arqs.push(['mapas/trajetos.geojson', enc(JSON.stringify(gj))], ['mapas/trajetos.kml', enc(kmlDe(gj, 'Trajetos'))]);
  const comPol = lista(db.talhoes).filter((x) => lista(x.pol).length > 2);
  if (comPol.length) shapefileArquivos(comPol.map((x) => ({ nome: `${(acha(db, 'fazendas', x.fazendaId) || {}).nome || ''} ${x.nome}`.trim(), pol: x.pol })), 'talhoes').forEach(([n, b]) => arqs.push([`mapas/talhoes-shp/${n}`, b]));
  const blob = zipArquivos(arqs);
  const dia = utcParaLocal(new Date(o.agora || Date.now()).toISOString(), fusoEmpresa(db)).dia;
  return { blob, nome: `hersa-tudo-${slug(db.empresa && db.empresa.nome)}-${dia}.zip`, arquivos: arqs.map((a) => a[0]) };
}
/** Lê a cópia (.json ou o .zip de exportarTudo). Devolve validarCopia(...) + { trajetos: [{vooId, linha}], anexos: [{nome, bytes}] }. */
export async function lerExportacao(entrada) {
  let buf = entrada;
  if (typeof Blob !== 'undefined' && entrada instanceof Blob) buf = await entrada.arrayBuffer();
  if (typeof buf === 'string') return { ...validarCopia(buf), trajetos: [], anexos: [] };
  const u8 = new Uint8Array(buf);
  if (u8[0] === 0x7b || (u8[0] === 0xef && u8[3] === 0x7b)) return { ...validarCopia(new TextDecoder().decode(u8)), trajetos: [], anexos: [] };
  if (!(u8[0] === 0x50 && u8[1] === 0x4b)) return { ok: false, erros: ['O arquivo não é uma cópia do Hersa (.json ou .zip).'], avisos: [], db: null, resumo: {}, trajetos: [], anexos: [] };
  const arq = await arquivosZip(u8.slice().buffer, /./);
  const nome = Object.keys(arq).find((k) => /(^|\/)hersa-copia\.json$/.test(k));
  if (!nome) return { ok: false, erros: ['O .zip não tem o arquivo hersa-copia.json.'], avisos: [], db: null, resumo: {}, trajetos: [], anexos: [] };
  const r = validarCopia(new TextDecoder().decode(arq[nome]));
  const trajetos = [], anexos = [];
  Object.keys(arq).forEach((k) => {
    if (/^trajetos\/[^/]+\.json$/.test(k)) { try { const j = JSON.parse(new TextDecoder().decode(arq[k])); if (j && j.vooId && Array.isArray(j.linha)) trajetos.push(j); } catch (e) { /* ignora arquivo ruim */ } }
    else if (/^anexos\/[^/]+$/.test(k)) anexos.push({ nome: k.slice(7), bytes: new Uint8Array(arq[k]) });
  });
  return { ...r, trajetos, anexos };
}
export { migrar, agoraEm, diaMais };
