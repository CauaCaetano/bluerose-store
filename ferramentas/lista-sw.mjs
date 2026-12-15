#!/usr/bin/env node
// Hersa · refaz as duas listas que ninguém deve escrever à mão:
//   1. demos/sistemas/hersa/telas/indice.js  → as telas que o app carrega (todo telas/*.js que não começa com "_")
//   2. demos/sistemas/hersa/sw.js            → os arquivos guardados no aparelho para o app abrir sem sinal
//
// Uso (na raiz do repositório):
//   node ferramentas/lista-sw.mjs             refaz as duas listas
//   node ferramentas/lista-sw.mjs --conferir  não grava nada; sai com erro se houver import circular,
//                                             se alguma lista estiver desatualizada ou se faltar arquivo
//   node ferramentas/lista-sw.mjs --ciclos    só confere import circular
//
// O que entra no sw.js: tudo que app.html carrega (com o ?v= igual ao do HTML), todos os módulos alcançados a
// partir de app.js, a pasta do app inteira (js, css, json, imagens, fontes; menos dados/ e arquivos acima de
// 1,5 MB, que entram no primeiro uso) e os arquivos de base/ que conta-nuvem.js busca sozinho (EXTRAS).
// Rode depois de criar, apagar ou renomear arquivo do app. O nome do cache muda quando o conteúdo muda.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(RAIZ, 'demos/sistemas/hersa');
const SERIE = 'hersa-v5';
// carregados por script fora do app.html (base/conta-nuvem.js) ou previstos na arquitetura (2.5); só entram se existirem
const EXTRAS = ['../base/mesclar.js?v=1', '../base/supabase.js', '../../../app/config.js', '../base/qr.js', '../base/pix.js', '../base/xlsx.js', '../base/le-xlsx.js'];
const EXT = /\.(js|mjs|css|json|html|png|jpg|jpeg|webp|svg|ico|woff2|webmanifest)$/i;
const FORA = [/^sw\.js$/, /^dados\//, /^testes?\//, /(^|\/)LICENSE$/, /(^|\/)\./];
const TAMANHO_MAX = 1.5 * 1024 * 1024;

const modo = process.argv.includes('--conferir') ? 'conferir' : process.argv.includes('--ciclos') ? 'ciclos' : 'gravar';
const barra = (p) => p.split(path.sep).join('/');
const ler = (p) => fs.readFileSync(p, 'utf8');
const existe = (p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } };
const semBusca = (u) => u.replace(/[?#].*$/, '');
const local = (u) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u);
const problemas = [];

// ---------------------------------------------------------------- 1. índice das telas
const pastaTelas = path.join(APP, 'telas');
const telas = fs.readdirSync(pastaTelas).filter((f) => /\.js$/.test(f) && !f.startsWith('_') && !['indice.js', 'roteador.js'].includes(f)).sort();
const indice = `// GERADO por ferramentas/lista-sw.mjs. Não edite: crie o arquivo da tela em telas/ e rode a ferramenta.\n// Cada arquivo registra a própria tela no roteador (veja telas/roteador.js).\n${telas.map((f) => `import './${f}';`).join('\n')}\n`;
const arqIndice = path.join(pastaTelas, 'indice.js');
const indiceAtual = existe(arqIndice) ? ler(arqIndice).replace(/\r\n/g, '\n') : '';
if (modo === 'gravar' && indiceAtual !== indice) fs.writeFileSync(arqIndice, indice);
if (modo === 'conferir' && indiceAtual !== indice) problemas.push('telas/indice.js está desatualizado (tela criada, apagada ou renomeada).');

// ---------------------------------------------------------------- 2. grafo de módulos (e import circular)
const semComentario = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
function importsDe(arq) {
  const s = semComentario(arq === arqIndice && modo !== 'gravar' ? indice : ler(arq)), fixos = [], soltos = [];
  for (const m of s.matchAll(/(?:^|[;\n])\s*(?:import|export)\s+(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/g)) fixos.push(m[1]);
  for (const m of s.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) soltos.push(m[1]);
  const res = (l) => l.filter((x) => x.startsWith('.')).map((x) => path.resolve(path.dirname(arq), semBusca(x)));
  return { fixos: res(fixos), soltos: res(soltos) };
}
const grafo = new Map();
function visita(arq) {
  if (grafo.has(arq)) return;
  if (!existe(arq)) { problemas.push(`Módulo importado não existe: ${barra(path.relative(RAIZ, arq))}`); grafo.set(arq, []); return; }
  const { fixos, soltos } = importsDe(arq);
  grafo.set(arq, fixos);
  fixos.concat(soltos).forEach(visita);
}
function ciclos() {
  const achados = [], cor = new Map(), pilha = [];
  const anda = (n) => {
    cor.set(n, 1); pilha.push(n);
    for (const v of grafo.get(n) || []) {
      if (cor.get(v) === 1) achados.push(pilha.slice(pilha.indexOf(v)).concat(v).map((x) => barra(path.relative(APP, x))).join(' → '));
      else if (!cor.has(v)) anda(v);
    }
    pilha.pop(); cor.set(n, 2);
  };
  [...grafo.keys()].forEach((n) => { if (!cor.has(n)) anda(n); });
  return achados;
}

// ---------------------------------------------------------------- 3. arquivos do app.html
const html = ler(path.join(APP, 'app.html'));
const doHtml = [], entradas = [];
for (const m of html.matchAll(/<(script|link|img)\b[^>]*>/gi)) {
  const tag = m[0], u = (tag.match(/\s(?:src|href)="([^"]+)"/i) || [])[1];
  if (!u || !local(u)) continue;
  if (/^<link/i.test(tag) && !/rel="(?:stylesheet|icon|manifest|apple-touch-icon)"/i.test(tag)) continue;
  doHtml.push(u);
  if (/^<script/i.test(tag) && /type="module"/i.test(tag)) entradas.push(path.resolve(APP, semBusca(u)));
}
entradas.forEach(visita);
// todo módulo da pasta do app entra na conferência de ciclos, mesmo o que ainda ninguém importa
const anda = (dir, rel = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const r = rel ? `${rel}/${e.name}` : e.name;
  if (FORA.some((x) => x.test(r))) return [];
  return e.isDirectory() ? anda(path.join(dir, e.name), r) : EXT.test(e.name) ? [r] : [];
});
const daPasta = anda(APP);
daPasta.filter((r) => /\.js$/.test(r) && !r.startsWith('leaflet/')).forEach((r) => visita(path.join(APP, r)));
const circulares = ciclos();
circulares.forEach((c) => problemas.push(`Import circular: ${c}`));

if (modo === 'ciclos') {
  if (circulares.length) { console.error(circulares.map((c) => `Import circular: ${c}`).join('\n')); process.exit(1); }
  console.log(`Sem import circular (${grafo.size} módulos conferidos).`); process.exit(0);
}

// ---------------------------------------------------------------- 4. lista do sw.js
const lista = new Map(); // caminho sem ?v= → endereço como o navegador pede
const poe = (u) => { const k = barra(path.posix.normalize(semBusca(u))); if (!lista.has(k) || /\?/.test(u)) lista.set(k, u); };
doHtml.forEach(poe);
[...grafo.keys()].filter(existe).forEach((a) => { const k = barra(path.relative(APP, a)); if (!lista.has(k)) lista.set(k, k); });
daPasta.forEach((r) => {
  if (lista.has(r)) return;
  if (fs.statSync(path.join(APP, r)).size > TAMANHO_MAX) { console.warn(`Fora do pré-cache (acima de 1,5 MB): ${r}`); return; }
  lista.set(r, r);
});
EXTRAS.forEach((u) => { if (existe(path.resolve(APP, semBusca(u)))) poe(u); });
if (lista.get('app.html') !== 'app.html') lista.set('app.html', 'app.html');
for (const [k, u] of lista) if (!existe(path.resolve(APP, k))) { problemas.push(`Arquivo citado não existe: ${u}`); lista.delete(k); }

const ordem = (k) => (k === 'app.html' ? 0 : k.startsWith('..') ? 3 : /\.(js|css)$/.test(k) ? 1 : 2);
const chaves = [...lista.keys()].sort((a, b) => ordem(a) - ordem(b) || a.localeCompare(b));
const arquivos = chaves.map((k) => lista.get(k));
const h = crypto.createHash('sha256');
// texto entra sem \r para o nome do cache ser o mesmo no Windows e no Linux
chaves.forEach((k) => { h.update(lista.get(k)); const b = fs.readFileSync(path.resolve(APP, k)); h.update(/\.(js|mjs|css|json|html|svg|webmanifest)$/i.test(k) ? b.toString('utf8').replace(/\r\n/g, '\n') : b); });
const cache = `${SERIE}-${h.digest('hex').slice(0, 8)}`;

const arqSw = path.join(APP, 'sw.js'), sw = ler(arqSw).replace(/\r\n/g, '\n');
const RE = /\/\* LISTA:INICIO[^\n]*\*\/\n[\s\S]*?\/\* LISTA:FIM \*\//;
if (!RE.test(sw)) { console.error('sw.js sem as marcas /* LISTA:INICIO … */ e /* LISTA:FIM */.'); process.exit(1); }
const bloco = `/* LISTA:INICIO gerada por ferramentas/lista-sw.mjs; não edite à mão */\nconst CACHE = '${cache}';\nconst ARQUIVOS = [\n${arquivos.map((u) => `  '${u}',`).join('\n')}\n];\n/* LISTA:FIM */`;
const atual = sw.match(RE)[0];
const listaAtual = [...atual.matchAll(/^\s*'([^']+)',$/gm)].map((m) => m[1]);
const igual = listaAtual.length === arquivos.length && listaAtual.every((u, i) => u === arquivos[i]);

if (modo === 'conferir') {
  if (!igual) {
    const falta = arquivos.filter((u) => !listaAtual.includes(u)), sobra = listaAtual.filter((u) => !arquivos.includes(u));
    problemas.push(`A lista do sw.js está desatualizada.${falta.length ? ` Faltam: ${falta.join(', ')}.` : ''}${sobra.length ? ` Sobram: ${sobra.join(', ')}.` : ''}`);
  } else if (atual !== bloco) console.warn('Aviso: o conteúdo de algum arquivo mudou depois da última geração. Rode a ferramenta para trocar o nome do cache.');
  if (problemas.length) { console.error(problemas.join('\n') + '\nRode: node ferramentas/lista-sw.mjs'); process.exit(1); }
  console.log(`Tudo em dia: ${telas.length} telas, ${arquivos.length} arquivos no sw.js, ${grafo.size} módulos sem import circular.`);
  process.exit(0);
}
if (atual !== bloco) fs.writeFileSync(arqSw, sw.replace(RE, () => bloco));
console.log(`telas/indice.js: ${telas.length} telas. sw.js: ${arquivos.length} arquivos, cache ${cache}.`);
if (problemas.length) { console.error(problemas.join('\n')); process.exit(1); }
