// node --test testes/hersa/unidade/frota.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../../../demos/sistemas/hersa/frota.js';
import { vazio, docDe } from '../../../demos/sistemas/hersa/modelo.js';

// 14/12/2026 22:30 em Cuiabá = 15/12 02:30 UTC. Em Brasília ainda é 14/12 23:30.
const NOITE_CUIABA = '2026-12-15T02:30:00Z';

function base(extra) {
  const db = vazio('Teste');
  db.empresa.fuso = 'America/Cuiaba';
  db.docs.push({ id: 'd1', tipo: 'Registro no MAPA', numero: 'MAPA-1', vence: '2027-12-31' });
  db.drones.push({ id: 'dr1', nome: 'T50-01', modelo: 'DJI Agras T50', sisant: { numero: 'S1', vence: '2027-06-01' }, reta: { numero: 'R1', vence: '2027-06-01' }, casco: { numero: 'C1', vence: '2027-06-01' }, status: 'disponivel', planos: [], ciclos: 0 });
  db.pessoas.push({ id: 'p1', nome: 'Ana', funcao: 'piloto', papel: 'piloto', caar: { numero: 'CAAR1', vence: '2027-06-01' } });
  db.receitas.push({ id: 'r1', nome: 'Receita 1' });
  db.talhoes.push({ id: 't1', nome: 'T07', fazendaId: 'f1' }); db.fazendas.push({ id: 'f1', nome: 'Fazenda Sol' });
  db.aplicacoes.push({ id: 'a1', talhaoId: 't1', receitaId: 'r1', dia: '2026-12-15', status: 'agendada', drones: ['dr1'], equipe: ['p1'], voos: [], liberacoes: [] });
  return Object.assign(db, extra || {});
}
const tipos = (r) => r.itens.map((i) => i.tipo);

test('agenda sem problema: nada impede', () => {
  const r = F.amanha(base(), '2026-12-15', { instante: NOITE_CUIABA });
  assert.equal(r.ok, true); assert.deepEqual(r.itens, []);
});

test('amanhã usa o fuso da empresa: 22h30 em Cuiabá ainda é dia 14, amanhã é 15', () => {
  const db = base();
  assert.equal(F.hojeEmpresa(db, NOITE_CUIABA), '2026-12-14');
  assert.equal(F.amanha(db, undefined, { instante: NOITE_CUIABA }).data, '2026-12-15');
  // 00h30 do dia 15 em Brasília: já é dia 15 lá (amanhã = 16); em Cuiabá ainda são 23h30 do dia 14 (amanhã = 15)
  db.empresa.fuso = 'America/Sao_Paulo';
  assert.equal(F.amanha(db, undefined, { instante: '2026-12-15T03:30:00Z' }).data, '2026-12-16');
  db.empresa.fuso = 'America/Cuiaba';
  assert.equal(F.amanha(db, undefined, { instante: '2026-12-15T03:30:00Z' }).data, '2026-12-15');
});

test('(1) bateria acima do limite aparece em amanhã se o drone está na agenda', () => {
  const db = base();
  db.baterias.push({ id: 'b1', droneId: 'dr1', serie: 'BAT-1', ciclos: 85, ciclosLimite: 80 });
  db.baterias.push({ id: 'b2', droneId: 'dr1', serie: 'BAT-2', ciclos: 10, ciclosLimite: 80 });
  const r = F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA });
  const it = r.itens.find((i) => i.tipo === 'bateria-ciclos');
  assert.ok(it); assert.equal(it.nivel, 1); assert.match(it.motivo, /BAT-1.*85 ciclos.*limite 80/); assert.ok(it.resolver);
  assert.doesNotMatch(it.motivo, /BAT-2/);
  // drone fora da agenda: não aparece
  db.aplicacoes[0].drones = [];
  assert.ok(!tipos(F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA })).includes('bateria-ciclos'));
});

test('bateria sem limite próprio usa o limite geral da empresa; sem nenhum, não acusa', () => {
  const db = base(); db.baterias.push({ id: 'b1', droneId: 'dr1', serie: 'X', ciclos: 90 });
  assert.equal(F.situacaoBaterias(db, 'dr1')[0].estado, 'sem-limite');
  db.cfg.limites.ciclosBateria = 80;
  assert.equal(F.situacaoBaterias(db, 'dr1')[0].estado, 'acima');
  db.baterias[0].ciclos = 74; assert.equal(F.situacaoBaterias(db, 'dr1')[0].estado, 'perto');
});

test('(2) drone em manutenção não entra na escala sem liberação com justificativa', () => {
  const db = base(); db.drones[0].status = 'manutencao';
  const ap = db.aplicacoes[0]; ap.drones = [];
  assert.equal(F.podeEscalar(db, 'dr1').ok, false);
  let r = F.escalarDrone(db, ap, 'dr1');
  assert.equal(r.ok, false); assert.deepEqual(ap.drones, []);
  r = F.escalarDrone(db, ap, 'dr1', { liberacao: { motivo: 'ok', por: 'Ana' } });
  assert.equal(r.ok, false); assert.deepEqual(ap.drones, []);
  r = F.escalarDrone(db, ap, 'dr1', { liberacao: { motivo: 'Só falta trocar o adesivo da hélice, voo curto', por: 'Ana' }, instante: NOITE_CUIABA });
  assert.equal(r.ok, true); assert.deepEqual(ap.drones, ['dr1']);
  assert.equal(ap.liberacoes.length, 1);
  assert.deepEqual(Object.keys(ap.liberacoes[0]).sort(), ['droneId', 'em', 'motivo', 'por', 'regra']);
  assert.equal(ap.liberacoes[0].regra, 'drone-manutencao'); assert.equal(ap.liberacoes[0].em, '2026-12-15T02:30:00.000Z');
  // escalar de novo não duplica liberação
  F.escalarDrone(db, ap, 'dr1'); assert.equal(ap.liberacoes.length, 1);
});

test('drone baixado nunca é liberado; reserva entra com aviso', () => {
  const db = base(); const ap = db.aplicacoes[0]; ap.drones = [];
  db.drones[0].status = 'baixado';
  const r = F.escalarDrone(db, ap, 'dr1', { liberacao: { motivo: 'preciso muito desse drone mesmo', por: 'x' } });
  assert.equal(r.ok, false); assert.deepEqual(ap.drones, []);
  db.drones[0].status = 'reserva';
  assert.equal(F.escalarDrone(db, ap, 'dr1').ok, true);
  assert.ok(F.podeEscalar(db, 'dr1').aviso);
});

test('em amanhã: drone em manutenção é impedimento; liberado vira informação', () => {
  const db = base(); db.drones[0].status = 'manutencao';
  let r = F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA });
  assert.equal(r.itens[0].tipo, 'drone-indisponivel'); assert.equal(r.ok, false);
  db.aplicacoes[0].liberacoes.push({ regra: 'drone-manutencao', droneId: 'dr1', motivo: 'voo curto, risco aceito', por: 'Ana', em: NOITE_CUIABA });
  r = F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA });
  assert.equal(r.itens[0].tipo, 'drone-liberado'); assert.equal(r.itens[0].nivel, 4); assert.equal(r.ok, true);
});

test('(3) alertas 60/30/7 dias contados no fuso da empresa', () => {
  const db = base();
  const f = (venc) => { db.docs[0].vence = venc; return F.vencimentos(db, NOITE_CUIABA).find((i) => i.id === 'doc:d1'); };
  // hoje na empresa = 14/12/2026 (em UTC e em Brasília já seria dia 15)
  let i = f('2027-02-12'); assert.equal(i.dias, 60); assert.equal(i.faixa, 60); assert.equal(i.estado, 'vence'); assert.equal(i.nivel, 4);
  i = f('2027-02-13'); assert.equal(i.dias, 61); assert.equal(i.faixa, null); assert.equal(i.estado, 'ok');
  i = f('2027-01-13'); assert.equal(i.dias, 30); assert.equal(i.faixa, 30); assert.equal(i.nivel, 3);
  i = f('2027-01-14'); assert.equal(i.dias, 31); assert.equal(i.faixa, 60);
  i = f('2026-12-21'); assert.equal(i.dias, 7); assert.equal(i.faixa, 7);
  i = f('2026-12-22'); assert.equal(i.dias, 8); assert.equal(i.faixa, 30);
  i = f('2026-12-14'); assert.equal(i.dias, 0); assert.equal(i.estado, 'vence-hoje'); assert.equal(i.nivel, 3); assert.equal(i.faixa, 0);
  i = f('2026-12-13'); assert.equal(i.dias, -1); assert.equal(i.estado, 'vencido'); assert.equal(i.nivel, 1);
  // mesmo instante em Brasília: o dia é outro, então os dias também
  db.empresa.fuso = 'America/Sao_Paulo'; db.docs[0].vence = '2026-12-21';
  assert.equal(F.vencimentos(db, NOITE_CUIABA).find((x) => x.id === 'doc:d1').dias, 7);
  assert.equal(F.vencimentos(db, '2026-12-15T03:30:00Z').find((x) => x.id === 'doc:d1').dias, 6);
});

test('faixas vêm da configuração da empresa', () => {
  assert.equal(F.faixaAlerta(10, [90, 15, 3]), 15);
  const db = base(); db.cfg.alertas.dias = [90, 15, 3]; db.docs[0].vence = '2027-02-20';
  assert.equal(F.vencimentos(db, NOITE_CUIABA).find((i) => i.id === 'doc:d1').faixa, 90);
});

test('documentos: drone (SISANT, RETA, casco), piloto (CAAR), RT (ART) e MAPA sem número', () => {
  const db = base(); db.pessoas.push({ id: 'p2', nome: 'Rui', funcao: 'agronomo', papel: 'rt' });
  db.drones[0].reta = { numero: '', vence: '' };
  db.docs.length = 0;
  const v = F.vencimentos(db, NOITE_CUIABA), por = (id) => v.find((i) => i.id === id);
  assert.equal(por('reta:dr1').estado, 'falta'); assert.equal(por('art:p2').estado, 'falta'); assert.equal(por('doc:mapa').estado, 'falta');
  assert.equal(por('sisant:dr1').estado, 'ok'); assert.equal(por('caar:p1').estado, 'ok');
  assert.ok(por('reta:dr1').resolver);
});

test('documento vencido do piloto e do drone na agenda impede o voo; leitura do formato antigo continua', () => {
  const db = base();
  db.pessoas[0].caar = 'CAAR-ANTIGO'; db.pessoas[0].vence = '2026-12-10'; // formato antigo
  db.drones[0].sisantVence = '2026-12-01'; db.drones[0].sisant = 'S-ANTIGO';
  const r = F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA });
  const ids = r.itens.map((i) => i.id);
  assert.ok(ids.includes('doc:caar:p1')); assert.ok(ids.includes('doc:sisant:dr1'));
  // piloto fora da agenda não entra
  db.aplicacoes[0].equipe = [];
  assert.ok(!F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA }).itens.some((i) => i.id === 'doc:caar:p1'));
});

test('documento que vence antes do dia do voo já conta como vencido nesse dia', () => {
  const db = base(); db.pessoas[0].caar = { numero: 'C', vence: '2026-12-14' }; // vence na véspera... ainda vale hoje
  const r = F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA });
  assert.ok(r.itens.some((i) => i.id === 'doc:caar:p1' && i.nivel === 1));
});

test('gravarDoc grava objeto {numero, vence} e docDe lê', () => {
  const d = { sisant: 'velho', sisantVence: '2026-01-01' };
  F.gravarDoc(d, 'sisant', { numero: ' S9 ', vence: '2028-01-01' });
  assert.deepEqual(d.sisant, { numero: 'S9', vence: '2028-01-01' }); assert.equal(d.sisantVence, undefined);
  assert.deepEqual(docDe(d, 'sisant'), { numero: 'S9', vence: '2028-01-01' });
  const p = {}; F.gravarDoc(p, 'caar', { numero: 'C1', vence: '2027-03-03' });
  assert.deepEqual(docDe(p, 'caar'), { numero: 'C1', vence: '2027-03-03' });
});

test('amanhã: sem receita, receita vencida, produto não separado, sem janela e cliente em atraso', () => {
  const db = base(); const a = db.aplicacoes[0];
  a.receitaId = null; assert.ok(tipos(F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA })).includes('sem-receita'));
  a.receitaId = 'r1'; db.receitas[0].validade = '2026-12-14';
  assert.ok(tipos(F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA })).includes('receita-vencida'));
  db.receitas[0].validade = null; a.separado = false;
  assert.ok(tipos(F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA })).includes('produto-nao-separado'));
  a.separado = true;
  assert.ok(tipos(F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA, janelaDe: () => [] })).includes('sem-janela'));
  assert.ok(!tipos(F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA, janelaDe: () => null })).includes('sem-janela'));
  db.clientes.push({ id: 'c1', nome: 'Seu Zé' }); db.ordens.push({ id: 'o1', clienteId: 'c1', aplicacaoIds: ['a1'], cobranca: { parcelas: [{ valor: 1000, vence: '2026-12-01' }] } });
  const it = F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA }).itens.find((i) => i.tipo === 'cliente-atraso');
  assert.ok(it); assert.equal(it.nivel, 2); assert.match(it.motivo, /1\.000,00/);
});

test('destaque tem no máximo 3, os que impedem primeiro; todo item tem motivo e como resolver', () => {
  const db = base(); db.drones[0].status = 'manutencao'; db.baterias.push({ id: 'b1', droneId: 'dr1', ciclos: 99, ciclosLimite: 80, serie: 'B' });
  db.aplicacoes[0].receitaId = null; db.aplicacoes[0].separado = false; db.pessoas[0].caar = { numero: 'C', vence: '2026-01-01' };
  db.clientes.push({ id: 'c1', nome: 'Z' }); db.ordens.push({ id: 'o1', clienteId: 'c1', aplicacaoIds: ['a1'], cobranca: { parcelas: [{ valor: 1, vence: '2026-12-01' }] } });
  const r = F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA });
  assert.equal(r.destaque.length, 3); assert.ok(r.itens.length > 3); assert.equal(r.pendencias, r.itens.length - 3);
  assert.ok(r.destaque.every((i) => i.nivel === 1));
  const niveis = r.itens.map((i) => i.nivel); assert.deepEqual(niveis, [...niveis].sort((x, y) => x - y));
  r.itens.forEach((i) => { assert.ok(i.titulo && i.motivo && i.resolver, i.id); });
});

test('plano de manutenção por horas, ha, ciclos e dias', () => {
  const db = base(); const d = db.drones[0];
  d.planos = [{ id: 'pl1', nome: 'Revisão de 50 h', tipo: 'horas', cada: 50 }, { id: 'pl2', nome: 'Troca de bicos', tipo: 'ha', cada: 1000 }, { id: 'pl3', nome: 'Hélices', tipo: 'dias', cada: 30 }];
  assert.ok(F.planosDrone(db, 'dr1', NOITE_CUIABA).every((p) => p.estado === 'sem-registro'));
  F.registrarManutencao(db, { ativoId: 'dr1', planoId: 'pl1', data: '2026-10-01', custo: 300 }, NOITE_CUIABA);
  F.registrarManutencao(db, { ativoId: 'dr1', planoId: 'pl3', data: '2026-10-01', custo: 50 }, NOITE_CUIABA);
  db.aplicacoes.push({ id: 'a9', dia: '2026-11-01', status: 'concluida', voos: [{ droneId: 'dr1', minutos: 3000, areaHa: 400 }] });
  const p = Object.fromEntries(F.planosDrone(db, 'dr1', NOITE_CUIABA).map((x) => [x.planoId, x]));
  assert.equal(p.pl1.usado, 50); assert.equal(p.pl1.estado, 'vencido');
  assert.equal(p.pl3.estado, 'vencido'); assert.equal(p.pl3.usado, 74);
  assert.equal(p.pl2.estado, 'sem-registro');
  const r = F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA });
  assert.ok(r.itens.some((i) => i.tipo === 'plano-vencido' && i.nivel === 3));
});

test('garantia de peça: vence e vencida', () => {
  const db = base(); db.manutencoes.push({ id: 'm1', ativoId: 'dr1', data: '2026-01-01', custo: 10, pecas: [{ nome: 'Motor', garantiaAte: '2026-12-20' }, { nome: 'Hélice', garantiaAte: '2026-12-01' }, { nome: 'Bico', garantiaAte: '2028-01-01' }] });
  const g = F.garantias(db, NOITE_CUIABA);
  assert.deepEqual(g.map((x) => [x.peca, x.estado]), [['Hélice', 'vencida'], ['Motor', 'vence']]);
});

test('(4) custosAtivo: manutenção + depreciação por hora e por ha, período, e o que falta', () => {
  const db = base(); const d = db.drones[0];
  d.valorCompra = 100000; d.valorResidual = 20000; d.vidaUtil = { ha: 8000 };
  db.manutencoes.push({ id: 'm1', ativoId: 'dr1', data: '2026-11-10', custo: 1500 }, { id: 'm2', ativoId: 'dr1', data: '2026-12-02', custo: 500 }, { id: 'm3', ativoId: 'dr1', data: '2026-09-01', custo: 700 });
  db.aplicacoes.push({ id: 'a8', dia: '2026-11-20', status: 'concluida', voos: [{ droneId: 'dr1', minutos: 120, areaHa: 100 }, { droneId: 'dr1', minutos: 60, areaHa: 50 }] });
  db.aplicacoes.push({ id: 'a7', dia: '2026-08-20', status: 'concluida', voos: [{ droneId: 'dr1', minutos: 600, areaHa: 500 }] });
  const c = F.custosAtivo('dr1', { de: '2026-11-01', ate: '2026-12-31' }, db);
  assert.equal(c.manutencao, 2000); assert.equal(c.ha, 150); assert.equal(c.horas, 3);
  assert.equal(c.depreciacao, 1500); // 80.000 × 150 / 8.000
  assert.equal(c.total, 3500); assert.equal(c.porHa, 23.33); assert.equal(c.porHora, 1166.67);
  assert.equal(c.incompleto, false);
  assert.equal(F.custosAtivo('dr1', '2026-11', db).manutencao, 1500);
  assert.equal(F.custosAtivo('dr1', null, db).manutencao, 2700);
  // por horas de vida útil
  d.vidaUtil = { horas: 1000 }; assert.equal(F.custosAtivo('dr1', { de: '2026-11-01', ate: '2026-12-31' }, db).depreciacao, 240);
  // sem valor de compra: depreciação vazia e marcada como falta, nunca zero inventado
  d.valorCompra = null; const f = F.custosAtivo('dr1', null, db);
  assert.equal(f.depreciacao, null); assert.equal(f.incompleto, true); assert.ok(f.falta.some((x) => /compra/.test(x)));
  // manutenção sem custo entra em falta
  db.manutencoes.push({ id: 'm4', ativoId: 'dr1', data: '2026-12-03', custo: null });
  assert.ok(F.custosAtivo('dr1', null, db).falta.some((x) => /sem custo/.test(x)));
  assert.equal(F.custosAtivo('nada', null, db).incompleto, true);
});

test('custosAtivo usa o db definido por definirDb quando não recebe db', () => {
  const db = base(); db.manutencoes.push({ id: 'm1', ativoId: 'dr1', data: '2026-11-10', custo: 99 });
  F.definirDb(() => db);
  assert.equal(F.custosAtivo('dr1', null).manutencao, 99);
});

test('custo de bateria pelo preço e limite de ciclos', () => {
  const db = base(); db.baterias.push({ id: 'b1', droneId: 'dr1', serie: 'B', ciclos: 5, ciclosLimite: 400, preco: 4000 });
  db.aplicacoes.push({ id: 'a8', dia: '2026-11-20', status: 'concluida', voos: [{ droneId: 'dr1', minutos: 60, areaHa: 20, bateriaIds: ['b1'], ciclosUsados: 4 }] });
  const c = F.custosAtivo('b1', null, db);
  assert.equal(c.depreciacao, 40); assert.equal(c.ciclos, 4);
});

test('uso do drone soma voos não cancelados', () => {
  const db = base();
  db.aplicacoes.push({ id: 'a8', dia: '2026-11-20', status: 'concluida', voos: [{ droneId: 'dr1', minutos: 90, areaHa: 33.3, ciclosUsados: 3 }] });
  db.aplicacoes.push({ id: 'a6', dia: '2026-11-21', status: 'cancelada', voos: [{ droneId: 'dr1', minutos: 90, areaHa: 99 }] });
  assert.deepEqual(F.usoDrone(db, 'dr1'), { horas: 1.5, ha: 33.3, ciclos: 3, voos: 1 });
});

test('registrarManutencao grava uso, status e não aceita ativo inexistente', () => {
  const db = base();
  const m = F.registrarManutencao(db, { ativoId: 'dr1', tipo: 'reparo', custo: '120', status: 'manutencao', pecas: [{ nome: 'Motor', garantiaAte: '2027-01-01' }, { nome: '' }] }, NOITE_CUIABA);
  assert.equal(m.data, '2026-12-14'); assert.equal(m.custo, 120); assert.equal(m.pecas.length, 1); assert.equal(db.drones[0].status, 'manutencao');
  assert.throws(() => F.registrarManutencao(db, { ativoId: 'xx' }));
});

test('seguro casco vencido ou sem número é atenção, não impede o voo; RETA sem número impede', () => {
  const db = base(); db.drones[0].casco = { numero: '', vence: '' }; db.drones[0].reta = { numero: '', vence: '' };
  const v = F.vencimentos(db, NOITE_CUIABA), por = (id) => v.find((i) => i.id === id);
  assert.equal(por('casco:dr1').nivel, 3); assert.equal(por('reta:dr1').nivel, 1);
  const r = F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA });
  assert.equal(r.itens.find((i) => i.id === 'doc:casco:dr1').nivel, 3); assert.equal(r.itens.find((i) => i.id === 'doc:reta:dr1').nivel, 1);
  assert.match(r.itens.find((i) => i.id === 'doc:casco:dr1').titulo, /sem número/);
});

test('SARPAS por operação vencido impede só aquela operação', () => {
  const db = base(); db.aplicacoes[0].sarpas = { numero: 'SARPAS-1', vence: '2026-12-14' };
  const r = F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA });
  assert.ok(r.itens.some((i) => i.id === 'doc:sarpas:a1' && i.nivel === 1));
  db.aplicacoes[0].sarpas.vence = '2026-12-15';
  assert.ok(!F.amanha(db, '2026-12-15', { instante: NOITE_CUIABA }).itens.some((i) => i.id === 'doc:sarpas:a1' && i.nivel === 1)); // vale até o dia da validade
});
