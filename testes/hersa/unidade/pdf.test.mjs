// node --test testes/hersa/unidade/pdf.test.mjs · motor de PDF (jsPDF local, sem rede): texto pesquisável, logo, cor, mapa, QR
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import * as P from '../../../demos/sistemas/hersa/pdf.js';

const require = createRequire(import.meta.url);
const VENDOR = new URL('../../../demos/sistemas/hersa/vendor/jspdf.umd.min.js', import.meta.url);
P.usarJsPDF(require(fileURLToPath(VENDOR)));
const texto = (b) => P.textoDoPdf(b, zlib.inflateSync);
// PNG 1x1 vermelho
const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

test('a biblioteca é a cópia local do npm (jsPDF 4.2.1) e a licença está junto', () => {
  const src = readFileSync(VENDOR, 'utf8');
  assert.ok(src.length > 100000);
  assert.ok(readFileSync(new URL('../../../demos/sistemas/hersa/vendor/jspdf-LICENCA-MIT.txt', import.meta.url), 'utf8').includes('MIT'));
  assert.equal(createHash('sha256').update(readFileSync(VENDOR)).digest('hex'), 'e6551fcdc32f09d6853b2c5126d18d01d9447e0da618a41a11ebeee0f6c20d54', 'jsPDF 4.2.1 sem alteração');
});

test('limpo troca o que a fonte padrão não tem e não deixa espaço duplo', () => {
  assert.equal(P.limpo('Delta T ≥ 2 °C — ok'), P.limpo('Delta T ≥ 2 °C — ok'));
  assert.doesNotMatch(P.limpo('ΔT 4 °C'), / {2}/);
  assert.match(P.limpo('São João · 1.234,5 ha'), /São João/);
  assert.doesNotMatch(P.limpo('🚁 drone'), /[^\x00-\xff]/);
});

test('documento com marca, mapa, tabela e QR: texto pesquisável e várias páginas', async () => {
  const D = await P.novoDoc({ titulo: 'Relatório de teste', subtitulo: 'sub', marca: { nome: 'Empresa Teste Ltda', linhas: ['CNPJ 00.000.000/0001-00'], logo: LOGO, cor: '#2255AA' }, rodape: { texto: 'rodapé', codigo: 'ABCD' }, demo: true });
  D.secao('Mapa');
  D.mapa({ camadas: [{ tipo: 'poligono', aneis: [[[-18, -47], [-18, -47.01], [-18.01, -47.01], [-18.01, -47]]], preencher: [250, 220, 190], contorno: [240, 122, 27], rotulo: 'Talhão X' },
    { tipo: 'linha', pts: [[-18.001, -47.001], [-18.009, -47.009]], cor: [30, 74, 44] }, { tipo: 'ponto', pt: [-18.02, -47.02], cor: [200, 0, 0], rotulo: 'Apiário' }],
    legenda: [{ cor: [30, 74, 44], texto: 'Trajeto do drone', forma: 'linha' }] });
  D.secao('Tabela');
  D.tabela({ colunas: [{ titulo: 'A', larg: 40 }, { titulo: 'B' }], linhas: Array.from({ length: 80 }, (_, i) => [`linha ${i}`, 'valor']) });
  D.qr('https://bluerose-store.com/c/#token-de-teste-123', { tam: 30 });
  const b = D.bytes(), t = texto(b);
  assert.equal(String.fromCharCode(...b.slice(0, 5)), '%PDF-');
  assert.ok(D.paginas() >= 2);
  for (const s of ['Relatório de teste', 'Empresa Teste Ltda', 'Talhão X', 'Trajeto do drone', 'linha 79', 'DEMONSTRAÇÃO', 'ABCD']) assert.ok(t.includes(P.limpo(s)), `faltou "${s}"`);
  const bruto = Buffer.from(b).toString('latin1');
  assert.match(bruto, /\/Subtype \/Image/, 'logo embutido');
  assert.match(bruto, /\/URI \(https:\/\/bluerose-store\.com\/c\/#token-de-teste-123\)/, 'QR com link clicável');
  // cor da marca (#2255AA = 0.133 0.333 0.667) aparece nos comandos de desenho
  const conteudo = [...bruto.matchAll(/stream\r?\n([\s\S]*?)endstream/g)].map((m) => { try { return zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch (e) { return ''; } }).join('\n');
  assert.match(conteudo, /0\.13\d* 0\.33\d* 0\.66\d* (rg|RG)/);
  assert.match(conteudo, / re\b/); // mapa e QR são desenho vetorial (retângulos/caminhos), não imagem
});

test('cores: contraste e texto legível sobre a cor da marca', () => {
  assert.deepEqual(P.corHex('#1E4A2C'), [30, 74, 44]);
  assert.ok(P.contraste(P.corDeTexto([255, 220, 0]), [255, 255, 255]) >= 4.5, 'marca amarela escurece para dar leitura no papel');
  assert.ok(P.contraste([0, 0, 0], [255, 255, 255]) > 20);
});
