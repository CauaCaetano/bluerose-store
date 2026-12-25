// Anshar · leitura da planilha de clientes e aparelhos (CSV ou XLSX), sem biblioteca de fora. Arquivo sem tela: dá para testar no node.
// lerArquivo(nome, bytes) -> { linhas: [[...]] }; adivinhar(cabecalho, campos) -> { coluna: campo }; montar(...) -> linhas prontas para o banco.

export const semAc = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---------------------------------------------------------------- CSV: separador ; , ou tab, aspas do Excel
export function lerCSV(txt) {
  txt = String(txt).replace(/^\ufeff/, ''); const p1 = txt.split('\n')[0];
  const conta = (c) => { let n = 0, a = false; for (const k of p1) { if (k === '"') a = !a; else if (k === c && !a) n++; } return n; };
  const sep = [';', '\t', ','].sort((a, b) => conta(b) - conta(a))[0];
  const ls = []; let l = [], c = '', asp = false;
  for (let i = 0; i < txt.length; i++) { const k = txt[i];
    if (asp) { if (k === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else asp = false; } else c += k; }
    else if (k === '"') asp = true; else if (k === sep) { l.push(c); c = ''; } else if (k === '\n') { l.push(c.replace(/\r$/, '')); ls.push(l); l = []; c = ''; } else c += k; }
  if (c || l.length) { l.push(c.replace(/\r$/, '')); ls.push(l); }
  return { sep, linhas: limpa(ls) };
}
const limpa = (ls) => ls.map((x) => x.map((y) => String(y ?? '').trim())).filter((x) => x.some((y) => y));

// ---------------------------------------------------------------- XLSX: é um zip com XML dentro
const u16 = (b, i) => b[i] | (b[i + 1] << 8), u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
// texto de um XML na codificação que ele mesmo declara
export const textoXML = (b) => new TextDecoder(/encoding=["'](iso-8859-1|windows-1252)/i.test(new TextDecoder().decode(b.subarray(0, 120))) ? 'windows-1252' : 'utf-8').decode(b);
// total: quantos bytes abertos cabem no arquivo todo. Conta o que sai de verdade, não o tamanho que o arquivo declara
export async function abreZip(bytes, erro, total = 3e8) {
  let resta = total; const grande = () => new Error('Esse arquivo é grande demais depois de aberto.');
  const b = new Uint8Array(bytes); let fim = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (u32(b, i) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new Error(erro || 'Esse arquivo não é uma planilha do Excel (.xlsx) válida.');
  const qtos = u16(b, fim + 10); let p = u32(b, fim + 16); const arqs = {};
  for (let k = 0; k < qtos && u32(b, p) === 0x02014b50; k++) {
    const metodo = u16(b, p + 10), tam = u32(b, p + 20), cheio = u32(b, p + 24), nn = u16(b, p + 28), ne = u16(b, p + 30), nc = u16(b, p + 32), off = u32(b, p + 42);
    const nome = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nn)); arqs[nome] = { metodo, tam, cheio, off }; p += 46 + nn + ne + nc;
  }
  const ler = async (nome, max = total) => {
    const a = arqs[nome]; if (!a) return null; const ini = a.off + 30 + u16(b, a.off + 26) + u16(b, a.off + 28), dados = b.subarray(ini, ini + a.tam);
    if (a.metodo === 0) { if (dados.length > max || dados.length > resta) throw grande(); resta -= dados.length; return textoXML(dados); }
    if (a.metodo !== 8 || typeof DecompressionStream === 'undefined') throw new Error(erro || 'Não consegui abrir esse .xlsx aqui. No Excel: Arquivo, Salvar como, CSV.');
    const s = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const r = s.getReader(), ps = []; let n = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > max || n > resta) { r.cancel().catch(() => {}); throw grande(); } ps.push(value); }
    resta -= n; const t = new Uint8Array(n); let k = 0; for (const x of ps) { t.set(x, k); k += x.length; } return textoXML(t);
  };
  return { arqs, ler };
}
const ent = (s) => s.replace(/&(lt|gt|quot|apos|amp|#x[0-9a-f]+|#\d+);/gi, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e.toLowerCase()] ?? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))));
const textos = (x) => [...x.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => ent(m[1])).join('');
const colNum = (ref) => { const l = (ref.match(/^[A-Z]+/) || ['A'])[0]; let n = 0; for (const c of l) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
export async function lerXLSX(bytes) {
  const z = await abreZip(bytes);
  // a primeira aba da pasta de trabalho
  let alvo = 'xl/worksheets/sheet1.xml';
  const wb = await z.ler('xl/workbook.xml'), rel = await z.ler('xl/_rels/workbook.xml.rels');
  const rid = wb && (wb.match(/<sheet\b[^>]*?\br:id="([^"]+)"/) || wb.match(/<sheet\b[^>]*?\bid="([^"]+)"/) || [])[1];
  if (rid && rel) { const r = [...rel.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`Id="${rid}"`)); const t = r && (r.match(/Target="([^"]+)"/) || [])[1]; if (t) alvo = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); }
  if (!z.arqs[alvo]) alvo = Object.keys(z.arqs).filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0];
  if (!alvo) throw new Error('Não achei nenhuma aba com dados nesse arquivo.');
  const ss = await z.ler('xl/sharedStrings.xml'), comp = ss ? [...ss.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1])) : [];
  const xml = await z.ler(alvo), ls = [];
  for (const m of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const l = [];
    for (const c of m[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = c[1], corpo = c[2] || '', ref = (at.match(/\br="([A-Z]+)\d*"/) || [])[1], t = (at.match(/\bt="([^"]+)"/) || [])[1];
      const v = (corpo.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let val = t === 's' ? comp[Number(v)] ?? '' : t === 'inlineStr' ? textos(corpo) : v != null ? ent(v) : '';
      if (t === 'b') val = val === '1' ? 'sim' : 'não';
      if (!t || t === 'n') { const n = Number(val); if (val !== '' && Number.isFinite(n) && /e/i.test(val)) val = String(Math.round(n)); }
      l[ref ? colNum(ref) : l.length] = val;
    }
    ls.push(Array.from(l, (x) => x ?? ''));
  }
  return { linhas: limpa(ls) };
}

// CSV ou XLSX pelo começo do arquivo (zip começa com PK); texto que não é UTF-8 vem do Excel em Windows-1252
export async function lerArquivo(nome, bytes) {
  const b = new Uint8Array(bytes);
  if (b[0] === 0x50 && b[1] === 0x4b) return { tipo: 'xlsx', ...(await lerXLSX(bytes)) };
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error('Esse é o formato antigo do Excel (.xls). No Excel: Arquivo, Salvar como, e escolha "Pasta de Trabalho do Excel (.xlsx)" ou "CSV".');
  let t = new TextDecoder('utf-8').decode(b); if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(b);
  return { tipo: 'csv', ...lerCSV(t) };
}

// ---------------------------------------------------------------- campos e adivinhação pelo cabeçalho
// [chave, rótulo, palavras do cabeçalho que indicam o campo]
export const CAMPOS = [
  ['nome', 'Nome do cliente', ['nome do cliente', 'cliente', 'nome', 'razao social', 'razao', 'nome fantasia']],
  ['telefone', 'Telefone', ['telefone', 'whatsapp', 'celular', 'fone', 'whats', 'tel', 'contato telefone']],
  ['documento', 'CPF ou CNPJ', ['cpf cnpj', 'cpf', 'cnpj', 'documento', 'doc']],
  ['email', 'E-mail', ['e mail', 'email']],
  ['endereco', 'Endereço', ['endereco', 'logradouro', 'rua', 'endereco completo']],
  ['a_descricao', 'Aparelho', ['aparelho', 'equipamento', 'descricao', 'descricao do aparelho', 'produto', 'maquina']],
  ['a_marca', 'Marca', ['marca', 'fabricante']],
  ['a_modelo', 'Modelo', ['modelo']],
  ['a_serie', 'Número de série', ['numero de serie', 'n serie', 'serie', 'serial', 'ns']],
];
// campos do ramo (perfil-regras.js EXTRAS: [chave, rótulo, tipo]) viram x_chave
const SINONIMOS = { btu: ['btu', 'btus', 'capacidade'], gas: ['gas', 'fluido', 'refrigerante'], tipo: ['tipo', 'tipo do aparelho'], local: ['local', 'onde esta instalado', 'ambiente', 'comodo', 'sala'], higienizado: ['ultima higienizacao', 'higienizado', 'higienizacao', 'ultima limpeza'] };
export const camposCom = (extras = []) => [...CAMPOS, ...extras.map(([k, n, t]) => [`x_${k}`, n, [...new Set([semAc(n), ...(SINONIMOS[k] || [semAc(k)])])], t])];

// nota de quanto o cabeçalho parece o campo (0 = nada)
const nota = (h, sin) => { let m = 0; for (const s of sin) { if (h === s) m = Math.max(m, 1000 + s.length); else if (s.length >= 3 && (` ${h} `).includes(` ${s} `)) m = Math.max(m, 100 + s.length); } return m; };
export function adivinhar(cab, campos) {
  const hs = cab.map(semAc), pares = [];
  hs.forEach((h, i) => campos.forEach(([k, , sin], j) => { const n = nota(h, sin); if (n) pares.push([n, -j, i, k]); }));
  pares.sort((a, b) => b[0] - a[0] || b[1] - a[1] || a[2] - b[2]);
  const mapa = {}, usado = new Set();
  for (const [, , i, k] of pares) if (!(i in mapa) && !usado.has(k)) { mapa[i] = k; usado.add(k); }
  return mapa; // { índice da coluna: chave do campo }
}

// a primeira linha parece cabeçalho? (nenhum telefone, e-mail ou número comprido, e algum campo reconhecido)
export const pareceCab = (l, campos) => !!l && !l.some((v) => /@/.test(v) || String(v).replace(/\D/g, '').length >= 8) && Object.keys(adivinhar(l, campos)).length > 0;

// data da planilha (31/12/2025, 2025-12-31 ou número do Excel) -> 2025-12-31
export function dataISO(v) {
  const s = String(v || '').trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d\d)-(\d\d)/))) return m[0];
  if ((m = s.match(/^(\d\d?)\/(\d\d?)\/(\d{2,4})$/))) { const a = m[3].length === 2 ? '20' + m[3] : m[3]; return `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  if (/^\d{5}(\.\d+)?$/.test(s)) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000); return d.toISOString().slice(0, 10); }
  return s.slice(0, 40);
}

// linhas da planilha -> o que vai para o banco. numPrimeira: número da primeira linha de dados no arquivo (para o relatório).
export function montar(linhas, mapa, campos, numPrimeira = 2) {
  const tipo = Object.fromEntries(campos.map(([k, , , t]) => [k, t]));
  return linhas.map((l, i) => {
    const o = { linha: numPrimeira + i }, ap = {}, ex = {};
    for (const [c, k] of Object.entries(mapa)) {
      let v = String(l[c] ?? '').trim(); if (!k || !v) continue;
      if (k.startsWith('x_')) { if (tipo[k] === 'data') v = dataISO(v); ex[k.slice(2)] = v.slice(0, 160); }
      else if (k.startsWith('a_')) ap[k.slice(2)] = v;
      else o[k] = o[k] ? `${o[k]} ${v}` : v; // duas colunas no mesmo campo (rua + número): junta
    }
    if (Object.keys(ex).length) ap.extra = ex;
    if (Object.keys(ap).length) o.aparelho = ap;
    return o;
  });
}
// o que a linha tem, para a prévia
export const resumoLinha = (o) => ({ cliente: !!(o.nome || o.telefone || o.documento), aparelho: !!o.aparelho, vazia: !o.nome && !o.telefone && !o.documento && !o.aparelho });

// modelo para baixar: cabeçalho com os rótulos e dois exemplos (o mesmo cliente com dois aparelhos)
const EXEMPLOS = {
  refrigeracao: [['Ar-condicionado split', 'Springer Midea', '42AFVCI12M5', 'SN123456'], ['Ar-condicionado split', 'LG', 'S4-Q12JA3WF', 'SN998877']],
  assistencia: [['Notebook', 'Dell', 'Inspiron 15', 'BR12345'], ['Impressora', 'Epson', 'L3250', 'X5QK0021']],
  solar: [['Sistema de 5 kWp', 'Growatt', 'MIN 5000TL-X', 'GW2025001'], ['Sistema de 3 kWp', 'Fronius', 'Primo 3.0', 'FR2024077']],
};
const GERAL = [['Portão eletrônico', 'PPA', 'DZ Rio', ''], ['Bomba de piscina', 'Dancor', 'Pratika', 'D778']];
export function modelo(extras = [], ramo = '') {
  const ex = (t, i) => (Array.isArray(t) ? t[i + 1] || t[1] || '' : t === 'data' ? '15/03/2026' : i ? 'Quarto' : 'Sala');
  const ap = EXEMPLOS[ramo] || GERAL;
  const base = [['Maria Souza', '(16) 99999-0000', '123.456.789-09', 'maria@exemplo.com', 'Rua das Flores, 10, Centro', ...ap[0]], ['Maria Souza', '(16) 99999-0000', '', '', '', ...ap[1]]];
  return base.map((b, i) => Object.fromEntries([...CAMPOS.map(([, n], j) => [n, b[j]]), ...extras.map(([, n, t]) => [n, ex(t, i)])]));
}

// ---------------------------------------------------------------- relatório depois de importar (refrigeração parte 4, serve para todos os ramos)
// o que não entrou, agrupado pelo motivo: [{ motivo, n, linhas: [..] }]
export function agruparMotivos(motivos = []) {
  const g = new Map(); for (const x of motivos) { const k = String(x.motivo || 'sem motivo'); const y = g.get(k) || { motivo: k, n: 0, linhas: [] }; y.n++; if (y.linhas.length < 30) y.linhas.push(x.linha); g.set(k, y); }
  return [...g.values()].sort((a, b) => b.n - a.n);
}
// possíveis repetidos: o que entrou agora e tem o mesmo nome de algo que já existia (cliente com outro telefone, aparelho igual sem série)
// antes = { clientes: Set(ids), equipamentos: Set(ids) } tirados antes de importar; depois, as listas já recarregadas
export function possiveisRepetidos(antes, clientes = [], equipamentos = []) {
  const velhosC = new Map(), l = [];
  for (const c of clientes) if (antes.clientes.has(c.id)) { const k = semAc(c.nome); if (k && !velhosC.has(k)) velhosC.set(k, c); }
  for (const c of clientes) if (!antes.clientes.has(c.id)) { const v = velhosC.get(semAc(c.nome)); if (v) l.push({ tipo: 'cliente', id: c.id, nome: c.nome, com: v.nome, comId: v.id, porque: `já havia um cliente com este nome${v.telefone ? ` (telefone ${v.telefone})` : ''}` }); }
  const velhosA = new Map(); for (const e of equipamentos) if (antes.equipamentos.has(e.id)) { const k = e.cliente_id + '|' + semAc(e.nome); if (!velhosA.has(k)) velhosA.set(k, e); }
  const nomeC = (id) => clientes.find((c) => c.id === id)?.nome || '';
  for (const e of equipamentos) if (!antes.equipamentos.has(e.id)) { const v = velhosA.get(e.cliente_id + '|' + semAc(e.nome)); if (v && (!e.serie || !v.serie)) l.push({ tipo: 'aparelho', id: e.id, nome: e.nome, cliente: nomeC(e.cliente_id), clienteId: e.cliente_id, com: v.nome, porque: `o cliente já tinha um aparelho com este nome${v.serie ? ` (série ${v.serie})` : ' sem série'}` }); }
  return l;
}
