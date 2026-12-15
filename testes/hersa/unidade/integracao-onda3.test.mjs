// Integração depois da Onda 3: Pix compartilhado, CSV seguro, checklist no lacre, desfazer o primeiro voo, link revogado.
// Rodar: node --test testes/hersa/unidade/integracao-onda3.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chavePix } from '../../../demos/sistemas/base/pix.js';
import { csv, textoSeguro } from '../../../demos/sistemas/hersa/relatorios.js';
import * as OS from '../../../demos/sistemas/hersa/os.js';
import * as R from '../../../demos/sistemas/hersa/reaplicacao.js';
import { propriosV3 } from '../../../demos/sistemas/hersa/lacre.js';
import { vazio } from '../../../demos/sistemas/hersa/modelo.js';

test('chavePix: CPF válido que começa com DD9 continua CPF; celular e CNPJ alfanumérico', () => {
  assert.equal(chavePix('529.982.247-25'), '52998224725');
  assert.equal(chavePix('52998224725'), '52998224725');
  assert.equal(chavePix('11987654321'), '+5511987654321'); // não fecha como CPF: celular
  assert.equal(chavePix('(11) 98765-4321'), '+5511987654321');
  assert.equal(chavePix('12.ABC.345/01DE-35'), '12ABC34501DE35');
  assert.equal(chavePix('12.345.678/0001-95'), '12345678000195');
  assert.equal(chavePix('A@B.com'), 'a@b.com');
});

test('csv: texto que vira fórmula ganha apóstrofo; número e texto numérico não', () => {
  assert.equal(textoSeguro('=1+1'), "'=1+1");
  for (const c of ['+SOMA(A1)', '-2+3', '@x', '\tabc', '\rabc']) assert.equal(textoSeguro(c)[0], "'");
  assert.equal(textoSeguro('-12,5'), '-12,5');
  assert.equal(textoSeguro('Fazenda'), 'Fazenda');
  const s = csv([['a', '=HYPERLINK("x")', -5, '-7,2', null]]);
  assert.match(s, /a;"'=HYPERLINK\(""x""\)";-5;-7,2;/);
});

test('lacre: o checklist do piloto (itens e hora) entra no retrato, em ordem fixa', async () => {
  const db = vazio('Voa Baixo');
  const a = { id: 'a1', voos: [], clima: [], pausas: [], checklist: { epi: '2026-12-14T10:00:00.000Z', bateria: '2026-12-14T10:01:00.000Z', livre: null } };
  const p = await propriosV3(a, db);
  assert.deepEqual(p.checklist, [{ item: 'bateria', em: '2026-12-14T10:01:00.000Z' }, { item: 'epi', em: '2026-12-14T10:00:00.000Z' }]);
  assert.deepEqual((await propriosV3({ id: 'a2', voos: [] }, db)).checklist, []);
});

test('desfazer o primeiro voo devolve a OS de "em campo" para "agendada"; marcação manual não é desfeita', () => {
  const db = vazio('Voa Baixo');
  const { ordem: o } = OS.primeiraOS(db, { empresa: 'Voa Baixo', cliente: 'Sítio Novo', tel: '(65) 99999-0000', municipio: 'Sorriso', uf: 'MT', areaHa: 120, dia: '2026-12-20', precoHa: 95 }, { por: 'Bruna' });
  const a = db.aplicacoes[0];
  a.status = 'andamento'; OS.sincronizar(db); assert.equal(o.etapa, 'campo');
  a.status = 'agendada'; // o piloto desfez o primeiro voo
  assert.equal(OS.sincronizar(db), 1); assert.equal(o.etapa, 'agendada');
  assert.equal(OS.sincronizar(db), 0);
  const db2 = vazio('Voa Baixo');
  const { ordem: o2 } = OS.primeiraOS(db2, { empresa: 'Voa Baixo', cliente: 'Sítio Novo', tel: '(65) 99999-0000', municipio: 'Sorriso', uf: 'MT', areaHa: 120, dia: '2026-12-20', precoHa: 95 }, { por: 'Bruna' });
  OS.mudarEtapa(db2, o2, 'campo', { livre: true, por: 'Bruna' });
  assert.equal(OS.sincronizar(db2), 0); assert.equal(o2.etapa, 'campo', 'quem pôs em campo foi a empresa: fica');
});

test('link revogado não é republicado sem ação explícita', async () => {
  const db = vazio('Voa Baixo');
  const o = { id: 'o1', num: 'OS-1', portal: { token: 'tk', url: 'https://x.test/c/#tk', revogado: true } };
  const fila = { n: 0, async publicarLink() { this.n++; return { token: 'tk', url: 'https://x.test/c/#tk' }; } };
  await assert.rejects(() => R.publicarRelatorio(db, o, fila), /revogado/);
  assert.equal(fila.n, 0); assert.equal(o.portal.revogado, true);
});
