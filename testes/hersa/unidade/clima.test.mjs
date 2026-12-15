// node --test testes/hersa/unidade/clima.test.mjs  (P10: clima com origem rotulada e janelas no fuso da fazenda)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as C from '../../../demos/sistemas/hersa/clima.js';

const PASTA = fileURLToPath(new URL('../../../demos/sistemas/hersa/', import.meta.url));
const CFG = { ventoMin: 3, ventoMax: 12, deltaMin: 2, deltaMax: 8, tempMax: 32, umidMin: 50, limites: { janelaIni: 5, janelaFim: 19, rajadaExtra: 4 } };

// resposta fingida da Open-Meteo (timezone=GMT, timeformat=unixtime) a partir de 08:00 UTC de 15/12/2026
const INI = Date.parse('2026-12-15T08:00:00Z') / 1000;
function resposta(n, f) {
  const h = { time: [], temperature_2m: [], relative_humidity_2m: [], wind_speed_10m: [], wind_direction_10m: [], wind_gusts_10m: [], precipitation_probability: [], precipitation: [] };
  for (let i = 0; i < n; i++) {
    const x = Object.assign({ t: 24, ur: 70, v: 6, dir: 270, raj: 8, chuva: 5 }, f ? f(i) : {});
    h.time.push(INI + i * 3600); h.temperature_2m.push(x.t); h.relative_humidity_2m.push(x.ur); h.wind_speed_10m.push(x.v);
    h.wind_direction_10m.push(x.dir); h.wind_gusts_10m.push(x.raj); h.precipitation_probability.push(x.chuva); h.precipitation.push(0);
  }
  return { hourly: h, current: { time: INI, temperature_2m: 24, relative_humidity_2m: 70, wind_speed_10m: 6, wind_direction_10m: 270, wind_gusts_10m: 8, precipitation: 0 } };
}
const ok = (j) => async () => ({ ok: true, json: async () => j });
const semSinal = async () => { throw new TypeError('Failed to fetch'); };

test('(6) as horas e as janelas saem no fuso da fazenda (Cuiabá -4, Rio Branco -5, Brasília -3)', () => {
  const j = resposta(20);
  const cui = C.normalizar(j, 'America/Cuiaba'), bsb = C.normalizar(j, 'America/Sao_Paulo'), rb = C.normalizar(j, 'America/Rio_Branco');
  assert.equal(cui.horas[0].h, '04:00'); assert.equal(bsb.horas[0].h, '05:00'); assert.equal(rb.horas[0].h, '03:00');
  assert.equal(cui.horas[0].emUTC, '2026-12-15T08:00:00.000Z');
  // limites da empresa: 5h às 19h no horário do lugar
  const wc = C.calcularJanelas(cui.horas, CFG), wb = C.calcularJanelas(bsb.horas, CFG), wr = C.calcularJanelas(rb.horas, CFG);
  assert.deepEqual([wc[0].ini, wc[0].fim], ['05:00', '19:00']);
  assert.deepEqual([wb[0].ini, wb[0].fim], ['05:00', '19:00']);
  assert.deepEqual([wr[0].ini, wr[0].fim], ['05:00', '19:00']);
  // a mesma janela local é um instante diferente em cada fuso
  assert.equal(wc[0].iniUTC, '2026-12-15T09:00:00.000Z');
  assert.equal(wb[0].iniUTC, '2026-12-15T08:00:00.000Z');
  assert.equal(wr[0].iniUTC, '2026-12-15T10:00:00.000Z');
  assert.equal(wc[0].fimUTC, '2026-12-15T23:00:00.000Z');
});

test('janelaIni/janelaFim vêm de cfg.limites e o vento/chuva cortam a janela', () => {
  const cfg = { ...CFG, limites: { janelaIni: 6, janelaFim: 10, rajadaExtra: 4 } };
  // 08 UTC = 05h em Brasília; vento forte às 08h local (11 UTC)
  const h = C.normalizar(resposta(12, (i) => (i === 3 ? { v: 15 } : {})), 'America/Sao_Paulo').horas;
  const w = C.calcularJanelas(h, cfg);
  assert.deepEqual(w.map((x) => `${x.ini}-${x.fim}`), ['06:00-08:00', '09:00-10:00']);
  const av = C.avaliarHora(h[3], cfg); assert.equal(av.boa, false); assert.match(av.motivos.join(), /vento de 15 km\/h/);
  const chuva = C.avaliarHora({ ...h[2], chuvaProb: 60 }, cfg); assert.match(chuva.motivos.join(), /60% de chance de chuva/);
});

test('previsão baixada é rotulada "previsao" e cada hora tem emUTC', async () => {
  C.limparMemoria();
  const p = await C.previsao({ chave: 'f1', lat: -18.1, lon: -47.9, fuso: 'America/Sao_Paulo' }, { fetch: ok(resposta(6)), armazem: null });
  assert.equal(p.origem, 'previsao'); assert.ok(p.baixadaEm);
  assert.ok(p.horas.every((x) => x.origem === 'previsao' && /Z$/.test(x.emUTC)));
  assert.equal(p.atual.origem, 'previsao');
});

test('(2) sem sinal e sem previsão guardada: "sem previsão", nenhum número padrão', async () => {
  C.limparMemoria();
  const p = await C.previsao({ chave: 'f9', lat: -15, lon: -55, fuso: 'America/Cuiaba' }, { fetch: semSinal, armazem: null });
  assert.equal(p.semPrevisao, true); assert.equal(p.texto, 'sem previsão (sem sinal)');
  assert.deepEqual(p.horas, []); assert.equal(p.atual, null);
  await assert.rejects(C.climaAgora(-15, -55, 'America/Cuiaba', { fetch: semSinal, armazem: null }), /sem previsão/);
  await assert.rejects(C.janelas(-15, -55, CFG, 'America/Cuiaba', { fetch: semSinal, armazem: null }), /sem previsão/);
  assert.equal(C.textoLeitura(null), 'sem previsão (sem sinal)');
  assert.deepEqual(C.sugestaoRemarcar('2026-12-15T12:00:00Z', [], [], CFG), { semPrevisao: true, texto: 'sem previsão (sem sinal)' });
});

test('sem sinal com previsão guardada no aparelho: usa a guardada, marcada como antiga', async () => {
  C.limparMemoria();
  const guardado = new Map();
  const armazem = { guardar: async (loja, v) => { guardado.set(v.fazendaId, v); }, ler: async (loja, k) => guardado.get(k) };
  const agora = () => Date.parse('2026-12-15T09:30:00Z');
  await C.previsao({ chave: 'f2', lat: -18, lon: -48, fuso: 'America/Sao_Paulo' }, { fetch: ok(resposta(10)), armazem, agora });
  C.limparMemoria();
  const p = await C.previsao({ chave: 'f2', lat: -18, lon: -48, fuso: 'America/Sao_Paulo' }, { fetch: semSinal, armazem, agora: () => Date.parse('2026-12-15T11:30:00Z') });
  assert.equal(p.antiga, true); assert.equal(p.semPrevisao, undefined);
  assert.equal(p.horas[0].emUTC, '2026-12-15T11:00:00.000Z'); // horas que já passaram saem
  assert.ok(p.baixadaEm.startsWith('2026-12-15T09:30'));
  // guardada há mais de 48 h não vale
  C.limparMemoria();
  const velha = await C.previsao({ chave: 'f2', lat: -18, lon: -48, fuso: 'America/Sao_Paulo' }, { fetch: semSinal, armazem, agora: () => Date.parse('2026-12-18T11:30:00Z') });
  assert.equal(velha.semPrevisao, true);
});

test('leitura gravada na aplicação: origem e emUTC sempre presentes', () => {
  const p = C.normalizar(resposta(2), 'America/Cuiaba');
  const r = C.leituraClima({ ...p.atual, fonte: p.fonte }, { h: '10:05' });
  assert.equal(r.origem, 'previsao'); assert.match(r.emUTC, /^\d{4}-\d\d-\d\dT.*Z$/); assert.equal(r.h, '10:05'); assert.equal(r.validaPara, p.atual.emUTC);
  const m = C.leituraClima({ vento: 7, temp: 25, ur: 60, dir: 90 }, { origem: 'medicao', aparelho: 'Kestrel 3000' });
  assert.equal(m.origem, 'medicao'); assert.equal(m.aparelho, 'Kestrel 3000'); assert.equal(m.fonte, 'Kestrel 3000');
});

test('(1) previsão e reanálise nunca são chamadas de "medido"', () => {
  const medido = /\bmedid[oa]s?\b|medição/i;
  for (const o of ['previsao', 'reanalise', undefined, 'qualquer']) {
    assert.doesNotMatch(C.rotuloOrigem({ origem: o }), medido, `rótulo de ${o}`);
    assert.doesNotMatch(C.textoLeitura({ origem: o, vento: 8, dir: 90, temp: 25, ur: 60, dt: 5, h: '08:00' }), medido);
  }
  assert.match(C.rotuloOrigem({ origem: 'medicao', aparelho: 'anemômetro' }), /medição em campo \(anemômetro\)/);
  for (const k of ['previsao', 'reanalise', 'exemplo']) assert.doesNotMatch(C.FONTES[k], /\bmedid[oa]s?\b/i);
  assert.equal(C.normalizar(resposta(2), 'America/Sao_Paulo', { origem: 'reanalise' }).horas[0].origem, 'reanalise');
  // busca de texto nos geradores do P10: "medido" só pode aparecer longe de clima/vento/previsão
  for (const arq of ['clima.js', 'sensiveis.js', 'mapa.js', 'telas/agenda.js', 'telas/fazendas.js']) {
    readFileSync(PASTA + arq, 'utf8').split('\n').forEach((l, i) => {
      if (/\bmedid[oa]s?\b/i.test(l)) assert.doesNotMatch(l, /clima|vento|previs|rean[aá]lise|janela/i, `${arq}:${i + 1}`);
    });
  }
});

test('fila da agenda: janela, depois prazo, depois distância', () => {
  const f = C.ordenarFila([
    { id: 'semJanelaPerto', janelaUTC: null, prazo: '2026-12-16', distKm: 2 },
    { id: 'janelaTarde', janelaUTC: '2026-12-16T15:00:00Z', prazo: null, distKm: 10 },
    { id: 'janelaCedoLonge', janelaUTC: '2026-12-16T09:00:00Z', prazo: '2026-12-20', distKm: 80 },
    { id: 'janelaCedoPerto', janelaUTC: '2026-12-16T09:00:00Z', prazo: '2026-12-20', distKm: 5 },
    { id: 'semJanelaPrazoCurto', janelaUTC: null, prazo: '2026-12-15', distKm: 50 },
  ]);
  assert.deepEqual(f.map((x) => x.id), ['janelaCedoPerto', 'janelaCedoLonge', 'janelaTarde', 'semJanelaPrazoCurto', 'semJanelaPerto']);
});

test('sugestão de remarcar: hora fora da janela aponta a próxima janela e o motivo', () => {
  const horas = C.normalizar(resposta(14, (i) => (i < 3 ? { v: 16 } : {})), 'America/Sao_Paulo').horas; // 05h–07h ventando
  const js = C.calcularJanelas(horas, CFG);
  const s = C.sugestaoRemarcar('2026-12-15T09:00:00Z', horas, js, CFG, '2026-12-15T07:00:00Z'); // marcada 06:00 local
  assert.match(s.motivos.join(), /vento de 16 km\/h/);
  assert.equal(s.janela.ini, '08:00');
  assert.equal(C.sugestaoRemarcar('2026-12-15T12:00:00Z', horas, js, CFG, '2026-12-15T07:00:00Z'), null); // 09:00 local está na janela
});

test('previsão de exemplo da demonstração vem marcada como exemplo', () => {
  const p = C.previsaoExemplo({ chave: 'f1', fuso: 'America/Cuiaba' }, Date.parse('2026-12-15T12:00:00Z'));
  assert.equal(p.exemplo, true); assert.match(p.fonte, /exemplo/); assert.ok(p.horas.length > 24);
  assert.equal(p.horas[1].h, '08:00');
});
