// Hersa · planilha OFICIAL do relatório mensal do MAPA, preenchida dentro do arquivo original.
// O arquivo (dados/planilha-mapa-AAAA.xlsx) é a cópia sem mudança da pasta pública da Divisão de Aviação Agrícola do MAPA. Ele tem uma aba por
// mês (JAN a DEZ), listas ligadas (UF e município, classe e produto) e uma aba TOTAL. Aqui só as células dos meses mudam: o resto do .xlsx
// (listas, fórmulas, proteção, comentários) sai byte a byte como entrou.
// Versão nova do MAPA: troque o arquivo e a linha em VERSOES. As listas são lidas do próprio arquivo, não ficam copiadas no código.
// Regras (documento "Orientações para preenchimento" do MAPA): hora sem dois-pontos (1h10 = 110); mistura de tanque usa uma linha por produto,
// com HORAS e ÁREA só na primeira; adjuvante e "outros" vão na coluna M; mês sem voo leva NENHUMA ATIVIDADE REALIZADA e nenhuma linha.
// Sem DOM: roda no navegador e no Node (testes).
import { contextoAplicacao, aplicacoesDoMes, NENHUMA, dataBr } from './relatorios.js';
import { docDe } from './modelo.js';

export const VERSOES = { 2026: { arquivo: 'dados/planilha-mapa-2026.xlsx', versao: '01-01-2026' } };
export const PASTA_MAPA = 'https://www.gov.br/agricultura/pt-br/assuntos/insumos-agropecuarios/aviacao-agricola/relatorios-mensais/relatorios-mensais';
export const ABAS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const PRIMEIRA = 6, ULTIMA = 1000, OPERACOES = 'OPERAÇÕES NO MÊS';
const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const lista = (x) => (Array.isArray(x) ? x : []);
const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const r2 = (n) => Math.round(n * 100) / 100;
const dec = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
const enc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------- zip: lê as entradas e grava de volta, sem recomprimir o que não mudou
const RUIM = 'Esse arquivo não abriu como planilha do Excel (.xlsx).';
export function abrirZip(buf) {
  const u8 = new Uint8Array(buf), v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let fim = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new Error(RUIM);
  const n = v.getUint16(fim + 10, true), out = []; let p = v.getUint32(fim + 16, true);
  try {
    for (let k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error(RUIM);
      const ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true), tc = v.getUint32(p + 20, true);
      const ini = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
      out.push({ nome: new TextDecoder().decode(u8.subarray(p + 46, p + 46 + ln)), metodo: v.getUint16(p + 10, true), crc: v.getUint32(p + 16, true), tam: v.getUint32(p + 24, true), dados: u8.subarray(ini, ini + tc) });
      p += 46 + ln + le + lc;
    }
  } catch (e) { throw new Error(RUIM); }
  return out;
}
const passa = async (dados, t) => new Uint8Array(await new Response(new Blob([dados]).stream().pipeThrough(t)).arrayBuffer());
const textoDe = async (e) => { if (!e) throw new Error(RUIM); return new TextDecoder().decode(e.metodo === 8 ? await passa(e.dados, new DecompressionStream('deflate-raw')) : e.dados); };
let TAB = null;
function crc32(b) {
  if (!TAB) { TAB = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TAB[i] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TAB[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;
}
async function trocar(e, texto) { const b = new TextEncoder().encode(texto); e.crc = crc32(b); e.tam = b.length; e.metodo = 8; e.dados = await passa(b, new CompressionStream('deflate-raw')); }
function gravarZip(es) {
  const partes = [], central = []; let off = 0;
  es.forEach((e) => {
    const nb = new TextEncoder().encode(e.nome), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    const comum = (d, o) => { d.setUint16(o, 20, true); d.setUint16(o + 2, 0x0800, true); d.setUint16(o + 4, e.metodo, true); d.setUint16(o + 6, 0, true); d.setUint16(o + 8, 0x21, true); d.setUint32(o + 10, e.crc, true); d.setUint32(o + 14, e.dados.length, true); d.setUint32(o + 18, e.tam, true); d.setUint16(o + 22, nb.length, true); };
    h.setUint32(0, 0x04034b50, true); comum(h, 4); partes.push(new Uint8Array(h.buffer), nb, e.dados);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); comum(c, 6); c.setUint32(42, off, true); central.push(new Uint8Array(c.buffer), nb);
    off += 30 + nb.length + e.dados.length;
  });
  const tc = central.reduce((s, x) => s + x.length, 0), f = new DataView(new ArrayBuffer(22));
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, es.length, true); f.setUint16(10, es.length, true); f.setUint32(12, tc, true); f.setUint32(16, off, true);
  return new Blob([...partes, ...central, new Uint8Array(f.buffer)], { type: TIPO_XLSX });
}

// ---------------------------------------------------------------- xml das abas
const nCol = (l) => { let n = 0; for (const c of l) n = n * 26 + c.charCodeAt(0) - 64; return n; };
const celulas = (xml) => [...String(xml).matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((m) => ({ at: m[1], ref: (m[1].match(/\br="([A-Z]+)\d+"/) || [])[1], dentro: m[2] || '' }));
function valorDe(c, comp) {
  const t = (c.at.match(/\bt="(\w+)"/) || [])[1], v = (c.dentro.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
  if (t === 's') return comp[+v] || '';
  if (t === 'inlineStr') return [...c.dentro.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => dec(m[1])).join('');
  return v == null ? '' : dec(v);
}
// colunas de uma aba de lista: { A: [cabeçalho, itens...] }
function colunas(xml, comp) {
  const out = {};
  for (const m of xml.matchAll(/<row\b[^>]*?>([\s\S]*?)<\/row>/g)) celulas(m[1]).forEach((c) => { const v = valorDe(c, comp); if (v !== '') (out[c.ref] = out[c.ref] || []).push(v); });
  return out;
}
// troca valores { A: 'texto' | número | null (limpa) } numa linha, mantendo estilo, fórmulas e as outras células
function porNaLinha(xml, r, vals) {
  const re = new RegExp(`<row\\b(?=[^>]*\\br="${r}")([^>]*?)(?:/>|>([\\s\\S]*?)</row>)`), m = xml.match(re);
  if (!m && Object.values(vals).every((v) => v == null || v === '')) return xml;
  const cs = m ? celulas(m[2] || '') : [];
  Object.entries(vals).forEach(([col, v]) => {
    let c = cs.find((x) => x.ref === col); if (!c) { if (v == null || v === '') return; c = { ref: col, at: ` r="${col}${r}"`, dentro: '' }; cs.push(c); }
    c.at = c.at.replace(/\s+t="\w+"/, '');
    if (v == null || v === '') c.dentro = '';
    else if (typeof v === 'number') c.dentro = `<v>${v}</v>`;
    else { c.at += ' t="inlineStr"'; c.dentro = `<is><t xml:space="preserve">${enc(v)}</t></is>`; }
  });
  cs.sort((a, b) => nCol(a.ref) - nCol(b.ref));
  const nova = `<row${m ? m[1] : ` r="${r}"`}>${cs.map((c) => (c.dentro ? `<c${c.at}>${c.dentro}</c>` : `<c${c.at}/>`)).join('')}</row>`;
  if (m) return xml.slice(0, m.index) + nova + xml.slice(m.index + m[0].length);
  // linha que não existe no arquivo (planilha regravada por outro programa): entra na ordem
  let pos = xml.indexOf('</sheetData>');
  for (const x of xml.matchAll(/<row\b[^>]*?\br="(\d+)"/g)) if (+x[1] > r) { pos = x.index; break; }
  return xml.slice(0, pos) + nova + xml.slice(pos);
}
const valorNaFormula = (xml, ref, v) => xml.replace(new RegExp(`(<c\\b[^>]*\\br="${ref}"[^>]*>(?:<f[^>]*/>|<f[^>]*>[\\s\\S]*?</f>))(?:<v>[\\s\\S]*?</v>)?`), `$1<v>${v}</v>`);

// ---------------------------------------------------------------- abrir a planilha e ler as listas dela
export async function abrirPlanilha(buf) {
  const zip = abrirZip(buf), acha = (n) => zip.find((e) => e.nome === n);
  if (!acha('xl/workbook.xml')) throw new Error(RUIM);
  const wb = await textoDe(acha('xl/workbook.xml')), rels = await textoDe(acha('xl/_rels/workbook.xml.rels'));
  const alvo = {}; for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) { const id = m[0].match(/\bId="([^"]+)"/), t = m[0].match(/\bTarget="([^"]+)"/); if (id && t) alvo[id[1]] = t[1].startsWith('/') ? t[1].slice(1) : `xl/${t[1]}`; }
  const abas = {}; for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) { const n = m[0].match(/\bname="([^"]+)"/), id = m[0].match(/\br:id="([^"]+)"/); if (n && id) abas[dec(n[1])] = alvo[id[1]]; }
  const NAO = 'Esse arquivo não é a planilha oficial do relatório mensal do MAPA (faltam as abas de JAN a DEZ e as listas).';
  if (!ABAS.concat('UF_MUN', 'Outras Listas', 'Plan2').every((n) => abas[n] && acha(abas[n]))) throw new Error(NAO);
  const comp = acha('xl/sharedStrings.xml') ? [...(await textoDe(acha('xl/sharedStrings.xml'))).matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => [...String(m[1] || '').replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => dec(t[1])).join('')) : [];
  const col = async (n) => colunas(await textoDe(acha(abas[n])), comp);
  const [ufs, outras, prods] = [await col('UF_MUN'), await col('Outras Listas'), await col('Plan2')];
  if (!outras.A || !outras.B || !outras.E || !prods.A) throw new Error(NAO);
  const municipios = {}; Object.values(ufs).forEach((l) => { municipios[l[0]] = l.slice(1); });
  // produto: o MAPA junta marcas do mesmo registro numa linha só ("Envidor; Vesuve;"). A célula leva a linha inteira.
  const produtos = [], porNome = new Map();
  Object.entries(prods).forEach(([c, l]) => l.slice(1).forEach((nome) => {
    const p = { classe: l[0], nome, bio: nCol(c) >= nCol('AF') }; produtos.push(p);
    nome.split(';').map(norm).filter(Boolean).forEach((k) => { if (!porNome.has(k)) porNome.set(k, []); porNome.get(k).push(p); });
  }));
  return { zip, abas, acha, comp, listas: { municipios, culturas: outras.A.slice(1), servicos: outras.B.slice(1), unidades: outras.E.slice(1), produtos, porNome } };
}
export async function linhasPreenchidas(pl, mes) {
  const xml = await textoDe(pl.acha(pl.abas[ABAS[+mes.slice(5, 7) - 1]])); let n = 0;
  for (const m of xml.matchAll(/<row\b[^>]*?\br="(\d+)"[^>]*?>([\s\S]*?)<\/row>/g)) if (+m[1] >= PRIMEIRA && +m[1] <= ULTIMA && celulas(m[2]).some((c) => nCol(c.ref) <= 18 && valorDe(c, pl.comp) !== '')) n++;
  return n;
}

// ---------------------------------------------------------------- casar os dados do Hersa com as listas do MAPA
const partesClasse = (s) => String(s || '').split(/[\/,;+_\s]+/).map(norm).filter((x) => x && x !== 'e' && x !== 'de');
export function produtoMapa(L, p) {
  if (!p) return null;
  if (p.nomeMapa) { const f = L.produtos.find((x) => x.nome === p.nomeMapa.nome && x.classe === p.nomeMapa.classe); if (f) return f; }
  const c = L.porNome.get(norm(p.nome)); if (!c) return null;
  const minhas = partesClasse(p.classe || p.tipo), nota = (x) => { const s = partesClasse(x.classe); return minhas.filter((k) => s.includes(k)).length * 10 - s.length; };
  return c.slice().sort((a, b) => nota(b) - nota(a))[0];
}
export function buscarProduto(L, q, max) {
  const k = norm(q); if (k.length < 2) return [];
  const a = [], b = [];
  L.produtos.forEach((p) => { const n = norm(p.nome); if (n.startsWith(k)) a.push(p); else if (n.includes(k)) b.push(p); });
  return a.concat(b).slice(0, max || 12);
}
const SINONIMO = { cana: 'canadeacucar', sorgo: 'sorgogranifero', pasto: 'pastagens', pastagem: 'pastagens', citros: 'citrus', forrageira: 'forrageiras', cafe: 'cafe', eucalipito: 'eucalipto' };
export function culturaMapa(L, c) {
  const k = norm(String(c || '').replace(/\(.*?\)/g, '').replace(/\b(ogm|transg[êe]nic[oa]|safrinha|irrigad[oa]|sequeiro)\b/gi, '')); if (!k) return '';
  return L.culturas.find((x) => norm(x) === (SINONIMO[k] || k)) || '';
}
const servico = (L, re) => L.servicos.find((s) => re.test(norm(s))) || '';
const RE_TEC = /(icida|fungic|herbic|insetic|agrot|microbiol|biologic|feromon|reguladordecresc)/;
function tipoServico(L, p, oficial, ativ) {
  if (oficial) return oficial.bio ? servico(L, /bioinsumo/) : servico(L, /agrotoxico/);
  const t = norm(`${p.tipo || ''} ${p.classe || ''}`) || norm(ativ);
  if (/adjuv|espalhante|oleo/.test(t)) return servico(L, /adjuvante/);
  if (/semea|semente/.test(t)) return servico(L, /^semeadura/);
  if (/fertiliz|foliar|nutri/.test(t)) return servico(L, /fertilizante/);
  if (/microbiol|biologic|bioinsumo/.test(t)) return servico(L, /bioinsumo/);
  if (RE_TEC.test(t)) return servico(L, /agrotoxico/);
  return servico(L, /^outros/);
}
const UNID = { l: ['L/ha', 1], ml: ['ml/ha', 1], g: ['g/ha', 1], kg: ['kg/ha', 1], mg: ['mg/ha', 1], t: ['kg/ha', 1000] };
export function doseMapa(L, dose, unidade) {
  const n = typeof dose === 'number' ? dose : dose == null || dose === '' ? NaN : +String(dose).replace(',', '.');
  if (!isFinite(n) || n <= 0) return null;
  const m = String(unidade || 'L/ha').trim().toLowerCase().match(/^([a-z]+)\s*\/\s*ha$/), u = m && UNID[m[1]];
  if (!u || !L.unidades.includes(u[0])) return null;
  return { n: Math.round(n * u[1] * 1000) / 1000, un: u[0] };
}
export const horaMapa = (min) => { const m = Math.max(1, Math.round(min)); return Math.floor(m / 60) * 100 + (m % 60); }; // 70 min = 110
const comp = (a, k) => { const c = a.complementos && a.complementos[k]; return c == null ? '' : typeof c === 'object' ? c.valor || '' : c; };

// divide um total pelos drones na proporção do tempo de voo; o último fica com a sobra para a soma bater
function repartir(total, pesos) {
  const s = pesos.reduce((x, y) => x + y, 0); let resto = r2(total);
  return pesos.map((p, i) => { const v = i === pesos.length - 1 ? r2(resto) : r2(total * p / s); resto -= v; return v; });
}

/** linhas da planilha para uma aplicação: { linhas: [{A..R}], avisos: [{ texto, produtoId? }], rotulo } */
export function linhasDaAplicacao(db, a, L) {
  const x = contextoAplicacao(db, a), avisos = [], falta = (texto, mais) => avisos.push({ texto, ...(mais || {}) });
  const rotulo = `${dataBr(a.dia)} · ${(x.f && x.f.nome) || 'fazenda?'} · ${(x.t && x.t.nome) || 'talhão?'}`;
  let mun = (x.f && x.f.municipio) || '', uf = String((x.f && x.f.uf) || '').toUpperCase();
  if (!mun && comp(a, 'municipio')) { const m = String(comp(a, 'municipio')).match(/^(.*?)\s*[\/,-]\s*([A-Za-z]{2})\s*$/); if (m) { mun = m[1]; uf = m[2].toUpperCase(); } else mun = comp(a, 'municipio'); }
  const munOf = (L.municipios[uf] || []).find((m) => norm(m) === norm(mun)) || '';
  if (!L.municipios[uf]) { uf = ''; falta('Escolha a UF e o município na planilha.'); } else if (!munOf) falta(`Escolha o município na lista da planilha${mun ? ` ("${mun}" não está na lista de ${uf})` : ''}.`);
  const cultHersa = (x.r && x.r.cultura) || (x.t && x.t.cultura) || comp(a, 'cultura');
  let cult = culturaMapa(L, cultHersa);
  if (!cult && cultHersa) { cult = L.culturas.find((c) => norm(c) === 'outras') || ''; falta(`Cultura "${cultHersa}" não está na lista do MAPA: foi como OUTRAS.`); } else if (!cult) falta('Escolha a cultura.');
  // aeronaves: um grupo de linhas por drone, porque a planilha tem um prefixo por linha
  let naves = x.drones.map((d) => ({ prefixo: docDe(d, 'sisant').numero || '', min: x.voos.filter((v) => v.droneId === d.id).reduce((s, v) => s + (+v.minutos || 0), 0) }));
  const digitada = String(comp(a, 'aeronave')).trim();
  if (digitada && (!naves.length || naves.some((n) => !n.prefixo))) naves = [{ prefixo: (digitada.match(/P[A-Z]-?\d{6,}/i) || [digitada])[0].toUpperCase(), min: 0 }];
  if (!naves.length) naves = [{ prefixo: '', min: 0 }];
  if (naves.some((n) => !n.prefixo)) falta('Falta o prefixo (número SISANT) do drone.');
  const minutos = x.minutos || x.duracao || 0;
  if (naves.length > 1 && !naves.every((n) => n.min > 0)) { naves = [{ prefixo: naves.map((n) => n.prefixo).filter(Boolean).join(' / '), min: 0 }]; falta('Mais de um drone e sem o tempo de voo de cada um: separe as linhas por aeronave.'); }
  const areas = naves.length > 1 && x.area ? repartir(x.area, naves.map((n) => n.min)) : [x.area ? r2(x.area) : null];
  if (naves.length > 1) falta('Dois ou mais drones: a área foi dividida pelo tempo de voo de cada um. Confira.');
  if (!minutos) falta('Falta o tempo de aplicação.'); if (!x.area) falta('Falta a área aplicada.');
  const vol = x.calda && x.area ? r2(x.calda / x.area) : null; if (vol == null) falta('Falta o volume de calda por hectare.');
  // produtos: uma linha cada
  const ativ = a.atividade || comp(a, 'atividade'), itens = x.itens.length ? x.itens : [{ p: {}, dose: null }];
  const prods = itens.map((i) => {
    const of = produtoMapa(L, i.p), G = tipoServico(L, i.p, of, ativ), g = norm(G), o = { G, H: null, I: null, K: null, L: null, M: null, N: null, Q: null, R: null }, nome = i.p.nome || '';
    if (of) { o[of.bio ? 'I' : 'H'] = of.classe; o[of.bio ? 'L' : 'K'] = of.nome; }
    else if (/semeadura/.test(g)) o.N = cult && norm(cult) !== 'outras' ? cult : cultHersa || nome;
    else if (/fertilizante|adjuvante|outros/.test(g)) o.M = nome;
    else if (nome) falta(`"${nome}" não foi achado na lista de produtos do MAPA.`, { produtoId: i.p.id });
    if (!nome) falta('Falta o produto aplicado.');
    let d = doseMapa(L, i.dose, i.unidade);
    if (!d && itens.length === 1 && comp(a, 'dose')) { const m = String(comp(a, 'dose')).match(/(\d+(?:[.,]\d+)?)\s*([a-z]+\s*\/\s*ha)/i); if (m) d = doseMapa(L, m[1], m[2]); }
    if (d) { o.Q = d.n; o.R = d.un; } else falta(`Preencha a dosagem e a unidade${nome ? ` de ${nome}` : ''}.`);
    return o;
  });
  const linhas = [];
  naves.forEach((n, k) => prods.forEach((p, i) => linhas.push({ A: uf || null, B: munOf || null, C: 'Drone', D: n.prefixo || null, E: i ? null : naves.length > 1 ? horaMapa(n.min) : minutos ? horaMapa(minutos) : null, F: cult || null, J: i ? null : areas[k], P: vol, ...p })));
  return { id: a.id, linhas, avisos, rotulo };
}

/**
 * Preenche a planilha. o.meses: quais meses ('AAAA-MM') entram; o.pl: resultado de abrirPlanilha.
 * Só muda as abas desses meses (e o cabeçalho de JAN, que alimenta a aba TOTAL). Devolve { blob, meses: [{ mes, aba, linhas, trocadas, semAtividade, aplicacoes }] }.
 */
export async function preencher(db, o) {
  const { pl, meses } = o, e = db.empresa || {}, feitos = [];
  const cabec = (xml) => { xml = porNaLinha(xml, 1, { ...(e.nome ? { C: e.nome } : {}), ...(e.email ? { I: e.email } : {}) }); return porNaLinha(xml, 3, { ...(e.regMapa ? { C: e.regMapa } : {}), ...(e.tel ? { I: e.tel } : {}) }); };
  for (const mes of meses) {
    const aba = ABAS[+mes.slice(5, 7) - 1], ent = pl.acha(pl.abas[aba]), aps = aplicacoesDoMes(db, mes).map((a) => linhasDaAplicacao(db, a, pl.listas));
    const linhas = aps.flatMap((x) => x.linhas), trocadas = await linhasPreenchidas(pl, mes);
    if (linhas.length > ULTIMA - PRIMEIRA + 1) throw new Error(`A aba ${aba} do MAPA aceita ${ULTIMA - PRIMEIRA + 1} linhas e o mês tem ${linhas.length}. Fale com a Divisão de Aviação Agrícola: daa.cgaa@agro.gov.br.`);
    let xml = cabec(await textoDe(ent));
    xml = porNaLinha(xml, 4, { A: linhas.length ? OPERACOES : NENHUMA });
    const LIMPA = Object.fromEntries('ABCDEFGHIJKLMNOPQR'.split('').map((c) => [c, null]));
    // só as linhas novas e as que já tinham algo: varrer as 995 seria lento no celular
    const usadas = new Set(linhas.map((l, i) => PRIMEIRA + i));
    if (trocadas) for (const m of xml.matchAll(/<row\b[^>]*?\br="(\d+)"[^>]*?>([\s\S]*?)<\/row>/g)) if (+m[1] >= PRIMEIRA && +m[1] <= ULTIMA && celulas(m[2]).some((c) => nCol(c.ref) <= 18 && c.dentro)) usadas.add(+m[1]);
    [...usadas].sort((a, b) => a - b).forEach((r) => {
      const l = linhas[r - PRIMEIRA]; xml = porNaLinha(xml, r, { ...LIMPA, ...(l || {}) });
      const E = (l && l.E) || 0; xml = valorNaFormula(valorNaFormula(xml, `S${r}`, Math.floor(E / 100)), `T${r}`, E % 100);
    });
    // totais já calculados, para aparecerem certos também em visualizador que não refaz as contas
    const min = linhas.reduce((s, l) => s + (l.E ? Math.floor(l.E / 100) * 60 + (l.E % 100) : 0), 0);
    xml = valorNaFormula(valorNaFormula(xml, 'O4', min / 1440), 'P4', r2(linhas.reduce((s, l) => s + (l.J || 0), 0)));
    await trocar(ent, xml);
    feitos.push({ mes, aba, linhas: linhas.length, trocadas, semAtividade: !linhas.length, aplicacoes: aps });
  }
  if (!meses.some((m) => m.endsWith('-01'))) { const j = pl.acha(pl.abas.JAN); await trocar(j, cabec(await textoDe(j))); }
  // o Excel refaz as contas (aba TOTAL) ao abrir
  const w = pl.acha('xl/workbook.xml'); let wb = await textoDe(w);
  wb = /<calcPr\b/.test(wb) ? wb.replace(/<calcPr\b([^>]*?)\/?>/, (m, at) => `<calcPr${at.replace(/\s+fullCalcOnLoad="\w+"/, '')} fullCalcOnLoad="1"${m.endsWith('/>') ? '/>' : '>'}`) : wb;
  await trocar(w, wb);
  return { blob: gravarZip(pl.zip), meses: feitos };
}

// meses que entram na planilha nova do ano: os que têm aplicação no Hersa e o escolhido
export function mesesDoAno(db, mes) {
  const ano = mes.slice(0, 4), s = new Set([mes]);
  lista(db.aplicacoes).forEach((a) => { const m = String((a && a.dia) || '').slice(0, 7); if (a && a.status === 'concluida' && m.startsWith(ano) && m < mes) s.add(m); });
  Object.keys(db.mapaMeses || {}).forEach((m) => { if (m.startsWith(ano) && m < mes && db.mapaMeses[m] && db.mapaMeses[m].lacre) s.add(m); });
  return [...s].sort();
}
export async function baixarOficial(ano) {
  const v = VERSOES[ano]; if (!v) throw new Error(`O Hersa ainda não tem a planilha de ${ano}. Baixe a nova na página do MAPA e use "Preencher a minha planilha".`);
  const r = await fetch(new URL(v.arquivo, import.meta.url)).catch(() => null);
  if (!r || !r.ok) throw new Error('Não consegui abrir a planilha do MAPA. Confira a internet e tente de novo.');
  return r.arrayBuffer();
}
