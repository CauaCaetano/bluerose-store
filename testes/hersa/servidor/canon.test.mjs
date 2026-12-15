// A Edge Function precisa da MESMA canonização do app (demos/sistemas/hersa/canon.js, dono: P1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import * as S from '../../../supabase/hersa/funcoes/hersa-lacre/canon.js';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const doApp = resolve(raiz, 'demos/sistemas/hersa/canon.js');

const amostras = [
  null, 0, -0, 1.5, 1e21, 'ação "x" \\ \n   😀', true, [], {}, [undefined, null, 1],
  { b: 1, a: { d: [3, { z: undefined, y: 'ç' }], c: null }, A: 0, 'ã': 1, '10': 2, '9': 3 },
  { v: 3, proprios: { id: 'ap1', areaHa: 12.345, voos: [{ id: 'v1', pontos: 700, trajeto: 'ab'.repeat(32) }], clima: [{ origem: 'medicao', vento: 7.2 }] } },
];

test('valores de referência da canonização (regra 2.3)', async () => {
  assert.equal(S.canon({ b: 1, a: [2, undefined], c: undefined }), '{"a":[2,null],"b":1}');
  assert.equal(S.canon({ x: 'á' }), '{"x":"á"}');
  assert.equal(await S.sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(await S.sha256(S.canon({ a: 1 })), '015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862');
});

test('igual à canonização do lacre v2 em nucleo.js (lacres antigos continuam conferindo)', async () => {
  const src = readFileSync(resolve(raiz, 'demos/sistemas/hersa/nucleo.js'), 'utf8');
  const m = src.match(/function canon\(v\) \{[\s\S]*?\n\}/);
  if (!m) return; // P1 pode ter tirado canon de nucleo.js; aí vale o teste seguinte
  // avalia só o trecho da função canon do próprio repositório (arquivo versionado, não entrada externa)
  const canonV2 = new Function(m[0] + '; return canon;')();
  for (const a of amostras) assert.equal(S.canon(a), canonV2(a));
});

test('igual a demos/sistemas/hersa/canon.js (cópia do P1)', { skip: !existsSync(doApp) && 'canon.js do app ainda não existe (P1 em andamento)' }, async () => {
  const A = await import(pathToFileURL(doApp).href);
  for (const a of amostras) {
    assert.equal(S.canon(a), A.canon(a));
    assert.equal(await S.sha256(S.canon(a)), await A.sha256(A.canon(a)));
  }
  // a Edge Function usa uma CÓPIA SEM MUDANÇA do arquivo do app
  const app = readFileSync(doApp, 'utf8').replace(/\r\n/g, '\n');
  const srv = readFileSync(resolve(raiz, 'supabase/hersa/funcoes/hersa-lacre/canon.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(srv, app, 'supabase/hersa/funcoes/hersa-lacre/canon.js difere de demos/sistemas/hersa/canon.js: copie o arquivo do app');
});
