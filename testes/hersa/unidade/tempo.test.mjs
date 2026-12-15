// node --test testes/hersa/unidade/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as T from '../../../demos/sistemas/hersa/tempo.js';

const PASTA = fileURLToPath(new URL('../../../demos/sistemas/hersa/', import.meta.url));
// 23h30 de Brasília (-03:00) do dia 14/12/2026 = 02:30 UTC do dia 15
const BSB_2330 = '2026-12-15T02:30:00Z';
// 00h30 de Brasília do dia 15 = 03:30 UTC
const BSB_0030 = '2026-12-15T03:30:00Z';

test('hoje em Cuiabá às 23h30 de Brasília é o mesmo dia (22h30 lá)', () => {
  assert.equal(T.hoje('America/Cuiaba', BSB_2330), '2026-12-14');
  assert.equal(T.agoraHM('America/Cuiaba', BSB_2330), '22:30');
  assert.equal(T.hoje('America/Sao_Paulo', BSB_2330), '2026-12-14');
});

test('meia-noite e meia em Brasília ainda é ontem no oeste', () => {
  assert.equal(T.hoje('America/Sao_Paulo', BSB_0030), '2026-12-15');
  assert.equal(T.hoje('America/Cuiaba', BSB_0030), '2026-12-14'); // MT 23:30
  assert.equal(T.hoje('America/Campo_Grande', BSB_0030), '2026-12-14'); // MS 23:30
  assert.equal(T.hoje('America/Porto_Velho', BSB_0030), '2026-12-14'); // RO 23:30
  assert.equal(T.agoraHM('America/Porto_Velho', BSB_0030), '23:30');
  assert.equal(T.hoje('America/Rio_Branco', BSB_0030), '2026-12-14'); // AC 22:30
  assert.equal(T.agoraHM('America/Rio_Branco', BSB_0030), '22:30');
  assert.equal(T.hoje('America/Eirunepe', BSB_0030), '2026-12-14'); // AM oeste 22:30
  assert.equal(T.agoraHM('America/Eirunepe', BSB_0030), '22:30');
  assert.equal(T.agoraHM('America/Manaus', BSB_0030), '23:30');
  assert.equal(T.agoraHM('America/Noronha', BSB_0030), '01:30'); // Noronha à frente
  assert.equal(T.hoje('America/Noronha', BSB_2330), '2026-12-15'); // 00:30 do dia seguinte
});

test('fuso pelo município e pela UF', () => {
  assert.equal(T.fusoDe({ uf: 'MT', municipio: 'Sorriso' }), 'America/Cuiaba');
  assert.equal(T.fusoDe({ uf: 'ms', municipio: 'Dourados' }), 'America/Campo_Grande');
  assert.equal(T.fusoDe({ uf: 'RO', municipio: 'Vilhena' }), 'America/Porto_Velho');
  assert.equal(T.fusoDe({ uf: 'AC', municipio: 'Rio Branco' }), 'America/Rio_Branco');
  assert.equal(T.fusoDe({ uf: 'AM', municipio: 'Eirunepé' }), 'America/Eirunepe');
  assert.equal(T.fusoDe({ uf: 'AM', municipio: 'BENJAMIN  CONSTANT' }), 'America/Eirunepe');
  assert.equal(T.fusoDe({ uf: 'AM', municipio: 'Manaus' }), 'America/Manaus');
  assert.equal(T.fusoDe({ uf: 'RR', cidade: 'Boa Vista' }), 'America/Boa_Vista');
  assert.equal(T.fusoDe({ uf: 'PE', municipio: 'Fernando de Noronha' }), 'America/Noronha');
  assert.equal(T.fusoDe({ uf: 'PE', municipio: 'Petrolina' }), 'America/Recife');
  assert.equal(T.fusoDe({ uf: 'GO', municipio: 'Catalão' }), 'America/Sao_Paulo');
  assert.equal(T.fusoDe({ municipio: 'Sorriso' }), null);
  Object.values(T.FUSO_UF).forEach((f) => assert.ok(T.fusoValido(f), f));
  assert.equal(T.fusoValido('Lua/Base'), false);
});

test('hora local da fazenda vira UTC e volta', () => {
  assert.equal(T.localParaUTC('2026-12-14', '23:30', 'America/Cuiaba'), '2026-12-15T03:30:00.000Z');
  assert.equal(T.localParaUTC('2026-12-14', '06:00', 'America/Rio_Branco'), '2026-12-14T11:00:00.000Z');
  assert.equal(T.localParaUTC('2026-12-31', '23:59', 'America/Noronha'), '2027-01-01T01:59:00.000Z'); // virada do ano
  assert.deepEqual(T.utcParaLocal('2027-01-01T01:59:00Z', 'America/Sao_Paulo'), { dia: '2026-12-31', hm: '22:59', local: '2026-12-31T22:59' });
  for (const f of ['America/Cuiaba', 'America/Eirunepe', 'America/Noronha', 'America/Sao_Paulo']) {
    const u = T.localParaUTC('2026-03-01', '07:15', f), l = T.utcParaLocal(u, f);
    assert.equal(l.local, '2026-03-01T07:15', f);
  }
  assert.equal(T.localParaUTC('14/12/2026', '10:00', 'America/Cuiaba'), null);
});

test('horário de verão antigo: hora que não existiu e hora repetida', () => {
  // 04/11/2018 em São Paulo o relógio pulou de 00:00 para 01:00: 00:30 anda 1 hora (01:30 -02:00)
  assert.equal(T.localParaUTC('2018-11-04', '00:30', 'America/Sao_Paulo'), '2018-11-04T03:30:00.000Z');
  // 16/02/2019 23:30 aconteceu duas vezes: fica a primeira (-02:00)
  assert.equal(T.localParaUTC('2019-02-16', '23:30', 'America/Sao_Paulo'), '2019-02-17T01:30:00.000Z');
  assert.equal(T.deslocamento('America/Sao_Paulo', '2019-01-10T12:00:00Z'), -120);
  assert.equal(T.deslocamento('America/Sao_Paulo', '2026-01-10T12:00:00Z'), -180);
});

test('rótulos e contas de calendário', () => {
  assert.equal(T.rotuloFuso('America/Cuiaba'), 'horário de Cuiabá');
  assert.equal(T.rotuloFuso('fuso/errado'), 'horário de Brasília');
  assert.equal(T.rotuloUTC('America/Rio_Branco', BSB_2330), 'UTC−5');
  assert.equal(T.diaMais('2026-12-31', 1), '2027-01-01');
  assert.equal(T.diaMais('2028-03-01', -1), '2028-02-29');
  assert.equal(T.diasEntre('2026-12-14', '2027-01-13'), 30);
  const a = T.agora('America/Cuiaba', BSB_2330);
  assert.deepEqual(a, { utc: '2026-12-15T02:30:00.000Z', dia: '2026-12-14', hm: '22:30', local: '2026-12-14T22:30', fuso: 'America/Cuiaba' });
});

test('nenhum "- 3 * 3600e3" (fuso fixo) nos arquivos do núcleo', () => {
  const meus = ['nucleo.js', 'dados.js', 'tempo.js', 'modelo.js', 'canon.js', 'lacre.js'];
  meus.forEach((f) => assert.doesNotMatch(readFileSync(PASTA + f, 'utf8'), /3\s*\*\s*3600e3/, f));
  // aviso (não falha) para os outros arquivos da Hersa que ainda têm o fuso fixo
  const resto = readdirSync(PASTA).filter((f) => f.endsWith('.js') && !meus.includes(f) && /3\s*\*\s*3600e3/.test(readFileSync(PASTA + f, 'utf8')));
  if (resto.length) console.log(`# ainda com fuso fixo (fora do P1): ${resto.join(', ')}`);
});
