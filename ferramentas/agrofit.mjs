#!/usr/bin/env node
// Hersa · catálogo Agrofit compacto para o app, a partir dos dados abertos do MAPA (licença CC-BY).
//
// Fonte: "Produtos formulados" do conjunto Sistema de Agrotóxicos Fitossanitários (Agrofit), em
// dados.agricultura.gov.br. CSV com separador ';', 15 colunas (conferidas em testes/hersa/arquivos/agrofit/nota.md),
// uma linha por produto x cultura x praga (~280 mil linhas, ~400 MB).
//
// O CSV NÃO tem dose, volume de calda nem intervalo de segurança. Este catálogo também não: a dose vem sempre da
// receita/bula digitada pelo agrônomo.
//
// Uso (na raiz do repositório):
//   node ferramentas/agrofit.mjs                      baixa o CSV do MAPA e grava demos/sistemas/hersa/dados/agrofit-*.json
//   node ferramentas/agrofit.mjs --csv arquivo.csv    usa um CSV já baixado
//   node ferramentas/agrofit.mjs --saida pasta        grava em outra pasta (os testes usam)
//
// Saída (carregada sob demanda pelo app; dados/ fica fora do pré-cache do sw.js):
//   agrofit-indice.json        fonte, data, totais, lista de culturas e de letras com o nome do arquivo de cada uma
//   agrofit-p-<letra>.json     produtos ativos cuja marca começa com a letra:
//                              [registro, marca, formulação, ingrediente ativo, classe, [índices das culturas]]
//   agrofit-c-<cultura>.json   para uma cultura: lista de pragas (nome comum) e, por registro, os índices das pragas
// Só entram produtos com SITUACAO verdadeira (registro ativo). Registro repetido vira um produto só.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const URL_CSV = 'https://dados.agricultura.gov.br/dataset/6c913699-e82e-4da3-a0a1-fb6c431e367f/resource/d30b30d7-e256-484e-9ab8-cd40974e1238/download/agrofitprodutosformulados.csv';
export const PAGINA = 'https://dados.agricultura.gov.br/dataset/sistema-de-agrotoxicos-fitossanitarios-agrofit';
export const COLUNAS = ['NR_REGISTRO', 'MARCA_COMERCIAL', 'FORMULACAO', 'INGREDIENTE_ATIVO', 'TITULAR_DE_REGISTRO', 'CLASSE', 'MODO_DE_ACAO', 'CULTURA',
  'PRAGA_NOME_CIENTIFICO', 'PRAGA_NOME_COMUM', 'EMPRESA_PAIS_TIPO', 'CLASSE_TOXICOLOGICA', 'CLASSE_AMBIENTAL', 'ORGANICOS', 'SITUACAO'];
// o servidor do MAPA derruba conexão sem um User-Agent de navegador
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA_PADRAO = path.join(RAIZ, 'demos/sistemas/hersa/dados');

// ---------------------------------------------------------------- leitor de CSV em pedaços (aspas, ';' e quebra dentro de campo)
export function leitorCsv(aoLinha, sep = ';') {
  let campo = '', linha = [], aspas = false, depoisAspas = false;
  const fimCampo = () => { linha.push(campo); campo = ''; };
  const fimLinha = () => { fimCampo(); if (linha.length > 1 || linha[0] !== '') aoLinha(linha); linha = []; };
  return {
    pedaco(txt) {
      for (let i = 0; i < txt.length; i++) {
        const c = txt[i];
        if (aspas) {
          if (c === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else if (i + 1 === txt.length) { aspas = false; depoisAspas = true; } else { aspas = false; } }
          else campo += c;
          continue;
        }
        // aspas duplas que ficaram partidas entre dois pedaços: '"' no fim de um e '"' no começo do outro
        if (depoisAspas) { depoisAspas = false; if (c === '"') { campo += '"'; aspas = true; continue; } }
        if (c === '"' && campo === '') aspas = true;
        else if (c === sep) fimCampo();
        else if (c === '\n') { if (campo.endsWith('\r')) campo = campo.slice(0, -1); fimLinha(); }
        else campo += c;
      }
    },
    fim() { if (campo !== '' || linha.length) { if (campo.endsWith('\r')) campo = campo.slice(0, -1); fimLinha(); } },
  };
}

const limpa = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const ativo = (s) => /^(true|sim|s|ativo|1)$/i.test(limpa(s));
export const slug = (s) => limpa(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/�/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sem-nome';
export const letraDe = (marca) => { const c = slug(marca).charAt(0); return /[a-z]/.test(c) ? c : '0'; };

// ---------------------------------------------------------------- montagem do catálogo
export function novoCatalogo() {
  const produtos = new Map();  // registro -> { r, m, f, i, c, culturas:Set }
  const culturas = new Map();  // nome -> { pragas: Map(nome->idx), porRegistro: Map(registro->Set(idx)) }
  let cab = null, linhas = 0, inativas = 0, ruins = 0;
  const situacoes = new Map();
  return {
    linha(cols) {
      if (!cab) {
        cab = cols.map((c) => limpa(c).replace(/^﻿/, ''));
        const faltam = COLUNAS.filter((c) => !cab.includes(c));
        if (faltam.length) throw new Error(`O CSV do MAPA mudou: faltam as colunas ${faltam.join(', ')}. Confira antes de atualizar o catálogo.`);
        return;
      }
      linhas++;
      if (cols.length !== cab.length) { ruins++; return; }
      const o = {}; cab.forEach((k, i) => { o[k] = cols[i]; });
      const sit = limpa(o.SITUACAO); situacoes.set(sit, (situacoes.get(sit) || 0) + 1);
      if (!ativo(sit)) { inativas++; return; }
      const reg = limpa(o.NR_REGISTRO); if (!reg) { ruins++; return; }
      let p = produtos.get(reg);
      if (!p) { p = { r: reg, m: limpa(o.MARCA_COMERCIAL), f: limpa(o.FORMULACAO), i: limpa(o.INGREDIENTE_ATIVO), c: limpa(o.CLASSE), culturas: new Set() }; produtos.set(reg, p); }
      const cult = limpa(o.CULTURA); if (!cult) return;
      p.culturas.add(cult);
      let cu = culturas.get(cult); if (!cu) { cu = { pragas: new Map(), porRegistro: new Map() }; culturas.set(cult, cu); }
      const praga = limpa(o.PRAGA_NOME_COMUM) || limpa(o.PRAGA_NOME_CIENTIFICO);
      let s = cu.porRegistro.get(reg); if (!s) { s = new Set(); cu.porRegistro.set(reg, s); }
      if (praga) { let k = cu.pragas.get(praga); if (k === undefined) { k = cu.pragas.size; cu.pragas.set(praga, k); } s.add(k); }
    },
    resultado() { return { produtos, culturas, linhas, inativas, ruins, situacoes: Object.fromEntries(situacoes), colunas: cab }; },
  };
}

const ordenaPt = (a, b) => a.localeCompare(b, 'pt-BR');
// devolve { 'agrofit-indice.json': obj, 'agrofit-p-a.json': obj, ... }
export function arquivosDoCatalogo(res, meta) {
  const nomesCult = [...res.culturas.keys()].sort(ordenaPt);
  const idxCult = new Map(nomesCult.map((n, i) => [n, i]));
  const slugs = new Map(); const arqCult = new Map();
  nomesCult.forEach((n) => { let s = slug(n), k = 2; while (slugs.has(s)) s = `${slug(n)}-${k++}`; slugs.set(s, n); arqCult.set(n, `agrofit-c-${s}.json`); });
  const out = {};
  const porLetra = new Map();
  [...res.produtos.values()].sort((a, b) => ordenaPt(a.m, b.m) || ordenaPt(a.r, b.r)).forEach((p) => {
    const l = letraDe(p.m); if (!porLetra.has(l)) porLetra.set(l, []);
    porLetra.get(l).push([p.r, p.m, p.f, p.i, p.c, [...p.culturas].map((c) => idxCult.get(c)).sort((a, b) => a - b)]);
  });
  const letras = [...porLetra.keys()].sort();
  letras.forEach((l) => { out[`agrofit-p-${l}.json`] = { v: 1, letra: l, campos: ['registro', 'marca', 'formulacao', 'ingrediente', 'classe', 'culturas'], produtos: porLetra.get(l) }; });
  nomesCult.forEach((n) => {
    const cu = res.culturas.get(n);
    const pragas = [...cu.pragas.keys()];
    const produtos = {};
    [...cu.porRegistro.keys()].sort(ordenaPt).forEach((r) => { produtos[r] = [...cu.porRegistro.get(r)].sort((a, b) => a - b); });
    out[arqCult.get(n)] = { v: 1, cultura: n, pragas, produtos };
  });
  out['agrofit-indice.json'] = {
    v: 1, fonte: 'MAPA · Agrofit, dados abertos (Produtos formulados)', licenca: 'CC-BY', pagina: PAGINA, url: URL_CSV,
    geradoEm: meta && meta.geradoEm, atualizadoNaFonte: (meta && meta.atualizadoNaFonte) || null,
    aviso: 'Catálogo sem dose: a dose vem da receita agronômica ou da bula. Só produtos com registro ativo.',
    totais: { linhasLidas: res.linhas, produtos: res.produtos.size, culturas: nomesCult.length, linhasInativas: res.inativas, linhasRuins: res.ruins },
    culturas: nomesCult.map((n, i) => ({ i, nome: n, arq: arqCult.get(n), produtos: res.culturas.get(n).porRegistro.size })),
    letras: letras.map((l) => ({ letra: l, arq: `agrofit-p-${l}.json`, produtos: porLetra.get(l).length })),
  };
  return out;
}

export function gravar(arquivos, pasta) {
  fs.mkdirSync(pasta, { recursive: true });
  // apaga só os agrofit-*.json antigos (cultura que saiu do CSV não deixa arquivo órfão)
  fs.readdirSync(pasta).filter((f) => /^agrofit-.*\.json$/.test(f)).forEach((f) => fs.unlinkSync(path.join(pasta, f)));
  let total = 0;
  for (const [nome, obj] of Object.entries(arquivos)) { const t = JSON.stringify(obj); total += Buffer.byteLength(t); fs.writeFileSync(path.join(pasta, nome), t + '\n'); }
  return total;
}

async function lerFonte(arquivo, cat) {
  const leitor = leitorCsv((cols) => cat.linha(cols));
  const dec = new TextDecoder('utf-8');
  let atualizadoNaFonte = null;
  if (arquivo) {
    for await (const b of fs.createReadStream(arquivo)) leitor.pedaco(dec.decode(b, { stream: true }));
  } else {
    const r = await fetch(URL_CSV, { headers: { 'User-Agent': UA, Accept: 'text/csv,*/*' } });
    if (!r.ok || !r.body) throw new Error(`O MAPA respondeu ${r.status} ao baixar o CSV.`);
    atualizadoNaFonte = r.headers.get('last-modified');
    for await (const b of r.body) leitor.pedaco(dec.decode(b, { stream: true }));
  }
  leitor.pedaco(dec.decode());
  leitor.fim();
  return atualizadoNaFonte;
}

async function principal() {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  const csv = arg('--csv'), saida = path.resolve(arg('--saida') || SAIDA_PADRAO);
  const cat = novoCatalogo();
  console.log(csv ? `Lendo ${csv}…` : `Baixando ${URL_CSV}…`);
  const atualizadoNaFonte = await lerFonte(csv, cat);
  const res = cat.resultado();
  if (!res.produtos.size) throw new Error('Nenhum produto ativo no CSV: nada foi gravado.');
  // download cortado no meio ou arquivo trocado: não troca um catálogo bom por um pela metade
  let velho = null; try { velho = JSON.parse(fs.readFileSync(path.join(saida, 'agrofit-indice.json'), 'utf8')); } catch (e) { /* primeira vez */ }
  const antes = (velho && velho.totais && velho.totais.produtos) || 0;
  if (antes && res.produtos.size < antes * 0.7 && !process.argv.includes('--forcar')) throw new Error(`Só ${res.produtos.size} produtos (antes: ${antes}). Parece arquivo incompleto; nada foi gravado. Use --forcar se estiver certo.`);
  // mesmo conteúdo do mês passado: não regrava (a data de geração sozinha não vale um commit)
  const igualAo = velho && arquivosDoCatalogo(res, { geradoEm: velho.geradoEm, atualizadoNaFonte: velho.atualizadoNaFonte });
  if (igualAo) {
    const atuais = fs.readdirSync(saida).filter((f) => /^agrofit-.*\.json$/.test(f)).sort();
    const mesmo = atuais.join() === Object.keys(igualAo).sort().join() && atuais.every((f) => fs.readFileSync(path.join(saida, f), 'utf8') === JSON.stringify(igualAo[f]) + '\n');
    if (mesmo) { console.log(`Sem mudança no catálogo (${res.produtos.size} produtos ativos). Nada foi gravado.`); return; }
  }
  const arquivos = arquivosDoCatalogo(res, { geradoEm: new Date().toISOString().slice(0, 10), atualizadoNaFonte });
  const bytes = gravar(arquivos, saida);
  console.log(`${res.linhas} linhas lidas · ${res.produtos.size} produtos ativos · ${res.culturas.size} culturas · ${res.inativas} linhas inativas · ${res.ruins} linhas com problema`);
  console.log(`Situações no CSV: ${JSON.stringify(res.situacoes)}`);
  console.log(`${Object.keys(arquivos).length} arquivos em ${path.relative(RAIZ, saida) || saida} (${(bytes / 1048576).toFixed(2)} MB no total).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch((e) => { console.error(e.message || e); process.exit(1); });
}
