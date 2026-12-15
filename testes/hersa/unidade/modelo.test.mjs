// node --test testes/hersa/unidade/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrar, vazio, validarCopia, compararCopia, docDe, VERSAO_MODELO, ETAPAS, COLECOES, LOG_MAX } from '../../../demos/sistemas/hersa/modelo.js';
import { exemplo, exemploV1 } from '../../../demos/sistemas/hersa/dados.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

// três cópias de exemplo no formato antigo (modelo 1)
const copiaMinima = () => ({ // cópia antiga só com talhões e aplicações (o caso que quebrava a tela Hoje, MC-20)
  talhoes: [{ id: 't1', fazendaId: 'f1', nome: 'T01', cultura: 'Soja', pol: [[-12.5, -55.7], [-12.5, -55.69], [-12.51, -55.69], [-12.51, -55.7]] }],
  aplicacoes: [{ id: 'a1', talhaoId: 't1', dia: '2026-11-20', ini: '06:10', fim: '08:00', status: 'concluida', voos: [], clima: [{ h: '06:10', vento: 8, temp: 24, ur: 70 }] }],
});
const copiaContaBranca = () => ({ v: 1, comecouVazia: true, empresa: { nome: 'Voa Baixo Ltda', cidade: 'Sorriso', uf: 'MT' },
  cfg: { ventoMax: 10, ventoMin: 3, deltaMin: 2, deltaMax: 8, tempMax: 32, umidMin: 50, largura: 7, precoHa: 90, kmPreco: 3.5, letra: 1, pagamentoDias: 15, contestacaoH: 48 },
  docs: [], clientes: [], fazendas: [], talhoes: [], drones: [], pessoas: [], produtos: [], receitas: [], contratos: [], aplicacoes: [], orcamentos: [], log: [], seq: { ct: 1, rec: 1, ap: 1, orc: 1 } });
const copiaCompleta = () => ({ v: 1, empresa: { nome: 'Rio Juruá Agro', cidade: 'Eirunepé', uf: 'AM' }, cfg: { ventoMax: 12 },
  docs: [{ id: 'd1', tipo: 'Registro no MAPA', numero: 'AM-1', vence: '2027-05-01' }],
  clientes: [{ id: 'c1', nome: 'Sítio Novo' }],
  fazendas: [{ id: 'f1', clienteId: 'c1', nome: 'Fazenda Juruá', municipio: 'Eirunepé', uf: 'AM', perimetro: [], sensiveis: [{ id: 's1', tipo: 'agua', nome: 'Rio', linha: [[-6.6, -69.8], [-6.61, -69.81]] }] },
    { id: 'f2', clienteId: 'c1', nome: 'Fazenda Paraná', municipio: 'Cascavel', uf: 'PR', perimetro: [] }],
  talhoes: [{ id: 't1', fazendaId: 'f1', nome: 'A', pol: [[-6.6, -69.8], [-6.6, -69.79], [-6.61, -69.79]] }, { id: 't2', fazendaId: 'f2', nome: 'B', pol: [] }],
  drones: [{ id: 'dr1', nome: 'T40', sisant: 'PR-1', tanque: 40 }],
  pessoas: [{ id: 'p1', nome: 'Ana', funcao: 'piloto', caar: 'CAAR 9', vence: '2027-01-10' }, { id: 'p2', nome: 'Dr. Luiz', funcao: 'agronomo' }],
  produtos: [{ id: 'pr1', nome: 'Fungi X' }],
  receitas: [{ id: 'r1', numero: '0001', produtoId: 'pr1', dose: 0.5, calda: 10 }],
  contratos: [{ id: 'ct1', clienteId: 'c1', fazendaId: 'f1', talhaoIds: ['t1'], areaHa: 50, precoHa: 95, status: 'concluido', criado: '2026-10-01' }],
  aplicacoes: [
    { id: 'a1', contratoId: 'ct1', talhaoId: 't1', receitaId: 'r1', dia: '2026-10-05', ini: '06:00', fim: '07:30', status: 'concluida', voos: [{ id: 'v1', droneId: 'dr1', pilotoId: 'p1', linha: [] }],
      clima: [{ h: '06:00', vento: 6, rajada: 8, dir: 90, temp: 25, ur: 80, dt: 2.1, fonte: 'Open-Meteo' }], pausas: [],
      avisos: [{ vizinhoId: 'v1', em: '2026-10-04T18:00', via: 'WhatsApp' }], aceite: { nome: 'Zé', via: 'link', em: '2026-10-05T09:00' },
      cobranca: { valor: 4000, nf: 'NF 1', pago: false },
      lacre: { hash: 'x'.repeat(64), em: '2026-10-05T10:31:00.000Z', retrato: { dia: '2026-10-05' } } },
    { id: 'a2', talhaoId: 't2', dia: '2026-12-20', ini: '07:00', status: 'agendada' },
  ],
  orcamentos: [{ id: 'o1', numero: 'ORC-0001', cliente: 'Fazenda Nova', tel: '(69) 9999', areaHa: 30, precoHa: 80, km: 20, criado: '2026-12-01', status: 'enviado' }],
  log: Array.from({ length: 450 }, (_, i) => ({ em: '2026-12-01T00:00:00Z', quem: 'x', acao: 'a' + i })), seq: { ct: 2, rec: 2, ap: 3, orc: 2 } });

const CASOS = { 'demonstração antiga (modelo 1)': exemploV1, 'demonstração atual': exemplo, 'cópia mínima': copiaMinima, 'conta em branco antiga': copiaContaBranca, 'cópia completa (AM oeste)': copiaCompleta, 'conta nova': () => vazio('X') };

for (const [nome, fazer] of Object.entries(CASOS)) {
  test(`migrar(migrar(db)) = migrar(db): ${nome}`, () => {
    const db = fazer(), antes = clone(db);
    const m1 = migrar(db), m2 = migrar(m1);
    assert.deepEqual(m2, m1);
    assert.deepEqual(migrar(clone(m1)), m1, 'ida e volta por JSON');
    assert.deepEqual(db, antes, 'não mexe no objeto recebido');
    assert.equal(m1.v, VERSAO_MODELO);
    COLECOES.forEach((k) => assert.ok(Array.isArray(m1[k]), k));
    assert.ok(m1.cfg.limites && m1.cfg.custos && m1.cfg.faixas && Array.isArray(m1.cfg.alertas.dias));
  });
}

test('mesma entrada em dois aparelhos dá o mesmo resultado (ids e números fixos)', () => {
  assert.deepEqual(migrar(copiaCompleta()), migrar(copiaCompleta()));
});

test('o que a migração faz na cópia completa', () => {
  const m = migrar(copiaCompleta());
  assert.equal(m.empresa.fuso, 'America/Eirunepe');
  assert.equal(m.fazendas[0].fuso, 'America/Eirunepe');
  assert.equal(m.fazendas[1].fuso, 'America/Sao_Paulo');
  assert.equal(m.aplicacoes[0].fuso, 'America/Eirunepe');
  assert.equal(m.aplicacoes[0].iniUTC, '2026-10-05T11:00:00.000Z'); // 06:00 em UTC-5
  assert.equal(m.aplicacoes[0].clima[0].origem, 'previsao');
  assert.equal(m.aplicacoes[0].clima[0].emUTC, '2026-10-05T11:00:00.000Z');
  assert.equal(m.aplicacoes[0].avisos[0].emUTC, '2026-10-04T21:00:00.000Z'); // gravado em -03:00 fixo
  assert.equal(m.aplicacoes[0].aceite.emUTC, '2026-10-05T12:00:00.000Z');
  assert.deepEqual(m.aplicacoes[0].lacre, copiaCompleta().aplicacoes[0].lacre, 'lacre antigo não é tocado');
  assert.deepEqual(m.talhoes[0].geom, { tipo: 'MultiPolygon', coords: [[copiaCompleta().talhoes[0].pol]] });
  assert.deepEqual(m.talhoes[0].pol, copiaCompleta().talhoes[0].pol, 'pol antigo fica');
  assert.equal(m.talhoes[1].geom, null);
  assert.deepEqual(m.receitas[0].itens, [{ produtoId: 'pr1', dose: 0.5, unidade: 'L/ha', ordem: 1 }]);
  assert.equal(m.receitas[0].taxaLha, 10);
  assert.equal(m.receitas[0].dose, 0.5, 'campo antigo continua');
  assert.equal(m.pessoas[0].papel, 'piloto'); assert.equal(m.pessoas[1].papel, 'rt');
  assert.equal(m.cfg.ventoMax, 12); assert.equal(m.cfg.limites.toleranciaDose, 10); assert.equal(m.cfg.custos.imposto, null); assert.equal(m.cfg.faixas.apiario, null);
  assert.equal(m.log.length, LOG_MAX);
  // ordens: 1 do contrato, 1 da aplicação solta, 1 do orçamento
  assert.deepEqual(m.ordens.map((o) => [o.id, o.etapa, o.num]), [['os-ct1', 'faturada', 'OS-001'], ['os-ap-a2', 'agendada', 'OS-002'], ['os-orc-o1', 'orcamento', 'OS-003']]);
  assert.deepEqual(m.ordens[0].aplicacaoIds, ['a1']);
  assert.equal(m.aplicacoes[0].ordemId, 'os-ct1'); assert.equal(m.aplicacoes[1].ordemId, 'os-ap-a2');
  assert.equal(m.seq.os, 4);
  m.ordens.forEach((o) => assert.ok(ETAPAS.includes(o.etapa)));
});

test('aplicação nova num contrato já migrado entra na OS dele', () => {
  const m = migrar(copiaCompleta());
  m.aplicacoes.push({ id: 'a9', contratoId: 'ct1', talhaoId: 't1', dia: '2026-12-22', ini: '06:00', status: 'agendada' });
  const m2 = migrar(m);
  assert.deepEqual(m2.ordens.find((o) => o.id === 'os-ct1').aplicacaoIds, ['a1', 'a9']);
  assert.equal(m2.ordens.length, 3);
  assert.deepEqual(migrar(m2), m2);
});

test('demonstração: todas as aplicações dentro de uma OS', () => {
  const m = exemplo();
  m.aplicacoes.forEach((a) => { const o = m.ordens.find((x) => x.id === a.ordemId); assert.ok(o && o.aplicacaoIds.includes(a.id), a.id); });
  assert.equal(m.empresa.fuso, 'America/Sao_Paulo');
});

test('docDe lê o formato antigo e o novo', () => {
  assert.deepEqual(docDe({ caar: 'CAAR 9', vence: '2027-01-10' }, 'caar'), { numero: 'CAAR 9', vence: '2027-01-10' });
  assert.deepEqual(docDe({ caar: { numero: 'C1', vence: '2028-01-01' } }, 'caar'), { numero: 'C1', vence: '2028-01-01' });
  assert.deepEqual(docDe({ sisant: 'PR-1' }, 'sisant'), { numero: 'PR-1', vence: '' });
  assert.deepEqual(docDe({ reta: { numero: 'R', vence: '2027-02-02' } }, 'reta'), { numero: 'R', vence: '2027-02-02' });
});

test('validarCopia: aceita cópia antiga e devolve já migrada', () => {
  const r = validarCopia(copiaMinima());
  assert.equal(r.ok, true, r.erros.join('; '));
  assert.ok(Array.isArray(r.db.docs) && Array.isArray(r.db.orcamentos) && r.db.cfg.ventoMax === 12);
  assert.ok(r.avisos.some((x) => /não tem/.test(x)));
  assert.equal(r.resumo.aplicacoes, 1);
  assert.equal(validarCopia(JSON.stringify(copiaCompleta())).ok, true);
});

test('validarCopia: recusa o que não é cópia ou está quebrado', () => {
  assert.equal(validarCopia('{ não é json').ok, false);
  assert.equal(validarCopia([1, 2]).ok, false);
  assert.equal(validarCopia({ nome: 'planilha qualquer' }).ok, false);
  assert.match(validarCopia({ talhoes: {}, aplicacoes: [] }).erros.join(), /talhões" deveria ser uma lista/);
  assert.match(validarCopia({ talhoes: [{ nome: 'sem id' }] }).erros.join(), /sem identificação/);
  assert.match(validarCopia({ v: 99, talhoes: [] }).erros.join(), /versão mais nova/);
  assert.match(validarCopia({ talhoes: [], empresa: 'texto' }).erros.join(), /empresa/);
  const rep = validarCopia({ talhoes: [{ id: 't' }, { id: 't' }], aplicacoes: [{ id: 'a', talhaoId: 'zz' }] });
  assert.equal(rep.ok, true); assert.ok(rep.avisos.some((x) => /repetido/.test(x))); assert.ok(rep.avisos.some((x) => /talhão que não está/.test(x)));
});

test('compararCopia mostra o que vai mudar', () => {
  const dif = compararCopia(migrar(copiaCompleta()), migrar(copiaMinima()));
  assert.ok(dif.find((d) => d.colecao === 'aplicacoes' && d.antes === 2 && d.depois === 1));
  assert.equal(dif[0].colecao, 'empresa');
  assert.deepEqual(compararCopia(exemplo(), exemplo()), []);
});

// ---- integração da Onda 2
test('custos novos (seguro, área da safra, custo por ciclo) começam vazios e a migração não inventa número', () => {
  const v = vazio();
  assert.equal(v.cfg.custos.seguroAno, null); assert.equal(v.cfg.custos.areaSafraHa, null);
  const m = migrar({ talhoes: [], aplicacoes: [], drones: [{ id: 'd1', nome: 'T50' }], cfg: { custos: { imposto: 6 } } });
  assert.equal(m.cfg.custos.imposto, 6); assert.equal(m.cfg.custos.seguroAno, null); assert.equal(m.cfg.custos.areaSafraHa, null);
  assert.equal(m.drones[0].custoCiclo, null); assert.equal(m.drones[0].haPorCiclo, null);
  assert.deepEqual(migrar(m), m);
});

test('demonstração: custos e faixas de exemplo vêm marcados como exemplo', () => {
  const m = exemplo();
  assert.deepEqual(m.cfg.exemplo, { custos: true, faixas: true });
  assert.ok(m.cfg.custos.diaria > 0 && m.cfg.custos.seguroAno > 0 && m.cfg.custos.areaSafraHa > 0);
  m.drones.forEach((d) => { assert.ok(d.custoCiclo > 0, d.nome); assert.ok(d.vidaUtil && d.vidaUtil.ha > 0, d.nome); });
  assert.ok(m.cfg.faixas.apiario > 0 && m.cfg.faixas.casa > 0);
  // a conta em branco não herda nada disso
  const v = vazio(); assert.equal(v.cfg.exemplo, undefined); assert.ok(Object.values(v.cfg.faixas).every((x) => x == null));
});
