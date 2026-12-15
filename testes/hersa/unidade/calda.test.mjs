// node --test testes/hersa/unidade/calda.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { calcularCalda, itensDaReceita, conferirMistura, ordemSugerida } from '../../../demos/sistemas/hersa/calda.js';
import { migrar } from '../../../demos/sistemas/hersa/modelo.js';
import { leitorCsv, novoCatalogo, arquivosDoCatalogo, COLUNAS, gravar } from '../../../ferramentas/agrofit.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../../..');
const AMOSTRA = path.join(RAIZ, 'testes/hersa/arquivos/agrofit/agrofit-formulados-amostra300.csv');
const DADOS = path.join(RAIZ, 'demos/sistemas/hersa/dados');

test('critério 3: 47 ha, 10 L/ha, tanque 40 L, dose 0,5 L/ha (conta exata)', () => {
  const c = calcularCalda({ areaHa: 47, taxaLha: 10, tanqueL: 40, itens: [{ produtoId: 'pr1', nome: 'Fungicida', dose: 0.5, unidade: 'L/ha', ordem: 1 }] });
  assert.equal(c.ok, true);
  assert.equal(c.caldaL, 470);
  assert.equal(c.cargasCheias, 11);
  assert.equal(c.ultimaL, 30);
  assert.equal(c.nCargas, 12);
  assert.equal(c.haPorCarga, 4);
  assert.equal(c.haUltima, 3);
  assert.equal(c.itens[0].total, 23.5);
  for (let i = 0; i < 11; i++) { assert.equal(c.cargas[i].caldaL, 40); assert.equal(c.cargas[i].produtos[0].qtd, 2); assert.equal(c.cargas[i].aguaL, 38); }
  assert.equal(c.cargas[11].caldaL, 30); assert.equal(c.cargas[11].produtos[0].qtd, 1.5); assert.equal(c.cargas[11].ha, 3); assert.equal(c.cargas[11].parcial, true);
  assert.equal(c.cargas.reduce((s, x) => s + x.produtos[0].qtd, 0), 23.5);
  assert.equal(c.aguaTotalL, 446.5);
  assert.equal(c.sobraSeEncherL, 10);
  assert.match(c.avisos.join(' '), /só 30 L/);
});

test('vários produtos: ordem de mistura, unidades e água', () => {
  const c = calcularCalda({ areaHa: 10, taxaLha: 10, tanqueL: 40, itens: [
    { produtoId: 'b', nome: 'Óleo', dose: 250, unidade: 'mL/ha', ordem: 3 },
    { produtoId: 'a', nome: 'Pó WG', dose: 200, unidade: 'g/ha', ordem: 1 },
    { produtoId: 'c', nome: 'SC', dose: 0.5, unidade: 'L/ha', ordem: 2 }] });
  assert.equal(c.ok, true);
  assert.deepEqual(c.itens.map((x) => x.nome), ['Pó WG', 'SC', 'Óleo']);
  assert.equal(c.nCargas, 3); assert.equal(c.ultimaL, 20);
  assert.equal(c.cargas[0].produtos[0].qtd, 0.8); // kg de pó por carga de 4 ha
  assert.equal(c.cargas[0].aguaL, 40 - 2 - 1); // pó não ocupa volume; 2 L de SC + 1 L de óleo
  assert.equal(c.itens.find((x) => x.nome === 'Óleo').total, 2.5);
});

test('sem dose, sem taxa ou produto demais: erro explicado, nada inventado', () => {
  assert.match(calcularCalda({ areaHa: 10, taxaLha: 10, tanqueL: 40, itens: [{ produtoId: 'a', nome: 'X', dose: null }] }).erros.join(), /Falta a dose de X/);
  assert.match(calcularCalda({ areaHa: 10, taxaLha: '', tanqueL: 40, itens: [{ produtoId: 'a', dose: 1 }] }).erros.join(), /taxa/);
  assert.match(calcularCalda({ areaHa: 10, taxaLha: 2, tanqueL: 40, itens: [{ produtoId: 'a', nome: 'X', dose: 3 }] }).erros.join(), /mais que a calda/);
  assert.equal(calcularCalda({ areaHa: 10, taxaLha: 10, tanqueL: 40, itens: [] }).ok, false);
});

test('área múltipla exata do tanque não cria carga vazia', () => {
  const c = calcularCalda({ areaHa: 8, taxaLha: 10, tanqueL: 40, itens: [{ produtoId: 'a', dose: 1 }] });
  assert.equal(c.nCargas, 2); assert.equal(c.ultimaL, 0); assert.equal(c.sobraSeEncherL, 0);
  const d = calcularCalda({ areaHa: 0.3, taxaLha: 10, tanqueL: 40, itens: [{ produtoId: 'a', dose: 1 }] });
  assert.equal(d.cargasCheias, 0); assert.equal(d.nCargas, 1); assert.equal(d.ultimaL, 3);
});

test('critério 5: receita antiga de 1 produto vira itens[0]', () => {
  const db = migrar({ talhoes: [], aplicacoes: [], receitas: [{ id: 'r1', numero: '0001', produtoId: 'pr1', dose: 0.5, calda: 10 }] });
  assert.deepEqual(db.receitas[0].itens, [{ produtoId: 'pr1', dose: 0.5, unidade: 'L/ha', ordem: 1 }]);
  assert.equal(db.receitas[0].taxaLha, 10);
  assert.deepEqual(itensDaReceita({ produtoId: 'pr1', dose: 0.5 }), [{ produtoId: 'pr1', dose: 0.5, unidade: 'L/ha', ordem: 1 }]);
  assert.deepEqual(migrar(db).receitas[0].itens, db.receitas[0].itens); // de novo não muda
});

test('dupla checagem do auxiliar', () => {
  const c = calcularCalda({ areaHa: 47, taxaLha: 10, tanqueL: 40, itens: [{ produtoId: 'pr1', nome: 'Fungicida', dose: 0.5 }, { produtoId: 'pr2', nome: 'Óleo', dose: 0.1 }] });
  const carga = c.cargas[0];
  assert.equal(conferirMistura(carga, [{ produtoId: 'pr1', qtd: 2 }, { produtoId: 'pr2', qtd: 0.4 }]).ok, true);
  const errado = conferirMistura(carga, [{ produtoId: 'pr1', qtd: 2.5 }, { produtoId: 'pr9', qtd: 1 }]);
  assert.equal(errado.ok, false);
  assert.equal(errado.faltam.length, 2);
  assert.equal(errado.sobram[0].motivo, 'produto fora da receita');
  // pelo registro MAPA lido na embalagem
  assert.equal(conferirMistura(carga, [{ registro: '35226', qtd: 2 }, { produtoId: 'pr2', qtd: 0.4 }], { produtos: [{ id: 'pr1', agrofitRegistro: '35226' }] }).ok, true);
});

test('ordem sugerida pela formulação', () => {
  assert.ok(ordemSugerida('WG - Grânulos Dispersíveis em Água') < ordemSugerida('SC - Suspensão Concentrada'));
  assert.ok(ordemSugerida('SC - Suspensão Concentrada') < ordemSugerida('EC - Concentrado Emulsionável'));
  assert.ok(ordemSugerida('SL - Concentrado Solúvel') < ordemSugerida('adjuvante'));
});

// ---------------------------------------------------------------- Agrofit (critério 4: só colunas confirmadas no P0b)
function catalogoDaAmostra() {
  const cat = novoCatalogo();
  const l = leitorCsv((cols) => cat.linha(cols));
  const txt = fs.readFileSync(AMOSTRA, 'utf8');
  // em pedaços pequenos, para cortar aspas e linhas no meio
  for (let i = 0; i < txt.length; i += 997) l.pedaco(txt.slice(i, i + 997));
  l.fim();
  return cat.resultado();
}

test('agrofit: leitor lê a amostra real do MAPA com as 15 colunas', () => {
  const r = catalogoDaAmostra();
  assert.deepEqual(r.colunas, COLUNAS);
  assert.equal(r.linhas, 300);
  assert.equal(r.ruins, 0);
  assert.ok(r.produtos.size > 0);
  const p = r.produtos.get('35226');
  assert.ok(p, 'registro com espaço no fim vira "35226"');
  assert.equal(p.m, 'Endemic; Protenac'); // ';' dentro de aspas
});

test('agrofit: aspas e quebra de linha dentro do campo, cortadas entre pedaços', () => {
  const linhas = [];
  const l = leitorCsv((c) => linhas.push(c));
  const txt = 'a;"b ""x"" ; y";c\r\n1;"linha\ncom quebra";3\n';
  for (const ch of txt) l.pedaco(ch);
  l.fim();
  assert.deepEqual(linhas, [['a', 'b "x" ; y', 'c'], ['1', 'linha\ncom quebra', '3']]);
});

test('agrofit: CSV com coluna a menos é recusado (não promete campo que não existe)', () => {
  const cat = novoCatalogo();
  assert.throws(() => cat.linha(COLUNAS.filter((c) => c !== 'CULTURA')), /faltam as colunas CULTURA/);
});

test('agrofit: arquivos gerados sem dose, deduplicados e só ativos', () => {
  const cat = novoCatalogo();
  cat.linha(COLUNAS);
  const lin = (reg, marca, cult, praga, sit) => COLUNAS.map((k) => ({ NR_REGISTRO: reg, MARCA_COMERCIAL: marca, FORMULACAO: 'SC - Suspensão Concentrada', INGREDIENTE_ATIVO: 'x (200 g/L)', CLASSE: 'Fungicida', CULTURA: cult, PRAGA_NOME_COMUM: praga, SITUACAO: sit }[k] || ''));
  cat.linha(lin('1 ', 'Alfa', 'Soja', 'Ferrugem', 'TRUE'));
  cat.linha(lin('1', 'Alfa', 'Soja', 'Oídio', 'TRUE'));
  cat.linha(lin('1', 'Alfa', 'Milho', 'Ferrugem', 'TRUE'));
  cat.linha(lin('2', 'Beta', 'Soja', 'Ferrugem', 'FALSE'));
  const arq = arquivosDoCatalogo(cat.resultado(), { geradoEm: '2026-12-15' });
  const ind = arq['agrofit-indice.json'];
  assert.equal(ind.totais.produtos, 1);
  assert.deepEqual(ind.culturas.map((c) => c.nome), ['Milho', 'Soja']);
  assert.deepEqual(arq['agrofit-p-a.json'].produtos, [['1', 'Alfa', 'SC - Suspensão Concentrada', 'x (200 g/L)', 'Fungicida', [0, 1]]]);
  assert.deepEqual(arq['agrofit-c-soja.json'].pragas, ['Ferrugem', 'Oídio']);
  assert.deepEqual(arq['agrofit-c-soja.json'].produtos, { 1: [0, 1] });
  assert.ok(!/dose/i.test(JSON.stringify(arq['agrofit-p-a.json'])));
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'agrofit-'));
  assert.ok(gravar(arq, pasta) > 0);
  assert.equal(fs.readdirSync(pasta).length, Object.keys(arq).length);
});

test('agrofit: catálogo publicado no app tem índice, arquivos citados e tamanho razoável', () => {
  const ind = JSON.parse(fs.readFileSync(path.join(DADOS, 'agrofit-indice.json'), 'utf8'));
  assert.equal(ind.licenca, 'CC-BY');
  assert.ok(ind.totais.produtos > 1000);
  let total = 0;
  for (const x of [...ind.culturas, ...ind.letras]) { const f = path.join(DADOS, x.arq); assert.ok(fs.existsSync(f), x.arq); total += fs.statSync(f).size; }
  assert.ok(total < 6 * 1024 * 1024, `catálogo com ${total} bytes`);
  for (const x of ind.letras) assert.ok(fs.statSync(path.join(DADOS, x.arq)).size < 400 * 1024, x.arq);
  const soja = ind.culturas.find((c) => c.nome === 'Soja');
  assert.ok(soja && soja.produtos > 100);
});
