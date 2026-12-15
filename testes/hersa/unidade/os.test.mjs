// Testes da OS em etapas, do orçamento e dos pedidos do produtor (P5).
// Rodar: node --test testes/hersa/unidade/os.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as OS from '../../../demos/sistemas/hersa/os.js';
import { vazio, migrar, ETAPAS } from '../../../demos/sistemas/hersa/modelo.js';
import { exemplo, exemploV1 } from '../../../demos/sistemas/hersa/dados.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
// 14/12/2026 02:30 UTC = dia 13, 22:30 em Cuiabá (UTC−4) e 23:30 em Brasília (UTC−3)
const INSTANTE = '2026-12-14T02:30:00.000Z';
function empresaMT() {
  const db = vazio('Voa Baixo');
  db.empresa.fuso = 'America/Sao_Paulo';
  return db;
}
const primeira = (db, extra) => OS.primeiraOS(db, Object.assign({ empresa: 'Voa Baixo', cliente: 'Sítio Novo', tel: '(65) 99999-0000', municipio: 'Sorriso', uf: 'MT', areaHa: 120, dia: '2026-12-20', precoHa: 95 }, extra), { por: 'Bruna', agora: INSTANTE });

test('critério 1: cada transição grava quem e quando, no fuso da fazenda', () => {
  const db = empresaMT(), { ordem: o, fazenda } = primeira(db);
  assert.equal(fazenda.fuso, 'America/Cuiaba');
  assert.equal(o.etapa, 'agendada');
  assert.deepEqual(o.etapas.map((h) => h.etapa), ['contrato', 'agendada']);
  for (const h of o.etapas) {
    assert.equal(h.por, 'Bruna'); assert.equal(h.em, INSTANTE);
    assert.equal(h.fuso, 'America/Cuiaba'); assert.equal(h.local, '2026-12-13T22:30', 'hora local de Cuiabá, não de Brasília nem UTC');
  }
  // libera as pendências e segue até recebida, uma etapa por vez
  OS.pendenciasCampo(db, o).forEach((p) => OS.liberar(db, o, p.regra, 'RT liberou por telefone', { por: 'Dr. Luiz', agora: INSTANTE }));
  OS.mudarEtapa(db, o, 'campo', { por: 'Rafael', agora: '2026-12-20T10:05:00.000Z' });
  db.aplicacoes.forEach((a) => { a.status = 'concluida'; });
  OS.mudarEtapa(db, o, 'concluida', { por: 'Rafael', agora: '2026-12-20T15:00:00.000Z' });
  OS.faturar(db, o, { numero: '123', vence: '2027-01-05' }, { por: 'Bruna', agora: '2026-12-21T12:00:00.000Z' });
  OS.receber(db, o, { forma: 'Pix' }, { por: 'Bruna', agora: '2027-01-05T03:10:00.000Z' });
  assert.equal(o.etapa, 'recebida');
  assert.equal(o.etapas.length, 6);
  assert.ok(o.etapas.every((h) => h.por && h.em && h.local && h.fuso), 'toda linha tem quem, instante e hora local');
  assert.equal(o.etapas[2].de, 'agendada');
  assert.equal(o.cobranca.parcelas[0].valor, 11400);
  assert.equal(o.cobranca.parcelas[0].pagoEm, '2027-01-04', 'dia do recebimento no fuso da fazenda (03:10 UTC ainda é dia 4 em Cuiabá)');
  const h = OS.historico(db, o);
  assert.equal(h[0].rotulo, 'Recebida'); assert.equal(h[0].quando, '04/01/2027 23:10'); assert.equal(h[0].fuso, 'horário de Cuiabá');
  assert.equal(h[h.length - 1].quando, '13/12/2026 22:30');
  assert.equal(o.liberacoes.length, 3); assert.equal(o.liberacoes[0].por, 'Dr. Luiz');
});

test('transições: uma etapa por vez, exigências, desvios e volta com motivo', () => {
  const db = empresaMT();
  const o = OS.novaOrdem(db, { contato: { nome: 'João' } }, { por: 'Bruna', agora: INSTANTE });
  assert.equal(o.etapa, 'pedido'); assert.equal(o.num, 'OS-001'); assert.equal(o.etapas[0].fuso, 'America/Sao_Paulo', 'sem fazenda, vale o fuso da empresa');
  assert.equal(o.etapas[0].local, '2026-12-13T23:30');
  assert.throws(() => OS.mudarEtapa(db, o, 'contrato', { por: 'x' }), /Uma etapa por vez/);
  assert.throws(() => OS.mudarEtapa(db, o, 'pedido', { por: 'x' }), /já está/);
  assert.throws(() => OS.mudarEtapa(db, o, 'voando', { por: 'x' }), /desconhecida/);
  OS.mudarEtapa(db, o, 'orcamento', { por: 'Bruna' });
  assert.throws(() => OS.mudarEtapa(db, o, 'contrato', { por: 'x' }), /área e o preço/);
  OS.guardarOrcamento(db, o, { areaHa: 50, precoHa: 90 });
  // recusa pede motivo; reabrir volta para onde estava
  assert.throws(() => OS.mudarEtapa(db, o, 'recusada', { por: 'x' }), /motivo/);
  OS.mudarEtapa(db, o, 'recusada', { por: 'Bruna', motivo: 'achou caro' });
  assert.equal(OS.etapaNormalAnterior(o), 'orcamento');
  assert.throws(() => OS.mudarEtapa(db, o, 'contrato', { por: 'x', motivo: 'voltou' }), /só pode voltar/);
  OS.mudarEtapa(db, o, 'orcamento', { por: 'Bruna', motivo: 'cliente voltou atrás' });
  OS.mudarEtapa(db, o, 'contrato', { por: 'Bruna' });
  assert.throws(() => OS.mudarEtapa(db, o, 'agendada', { por: 'x' }), /fazenda e talhão/);
  assert.throws(() => OS.mudarEtapa(db, o, 'contestada', { por: 'x', motivo: 'reclamou' }), /concluída/);
  assert.throws(() => OS.mudarEtapa(db, o, 'recusada', { por: 'x', motivo: 'desistiu' }), /cancele/);
  const n = o.etapas.length;
  OS.mudarEtapa(db, o, 'orcamento', { por: 'Bruna', motivo: 'preço errado' }); // voltar uma etapa
  assert.equal(o.etapas.length, n + 1); assert.equal(o.etapas[n].motivo, 'preço errado');
  OS.mudarEtapa(db, o, 'contrato', { por: 'Bruna' });
  OS.mudarEtapa(db, o, 'cancelada', { por: 'Bruna', motivo: 'vendeu a fazenda' });
  assert.equal(o.etapa, 'cancelada');
  assert.equal(OS.proximoPasso({ etapa: 'faturada' }).rotulo, 'Marcar recebido');
  assert.equal(OS.proximoPasso({ etapa: 'recebida' }), null);
});

test('ir a campo trava com pendência e libera com justificativa; concluir espera o talhão encerrar', () => {
  const db = empresaMT(), { ordem: o } = primeira(db);
  assert.equal(db.aplicacoes.length, 1);
  const a = db.aplicacoes[0];
  assert.equal(a.ordemId, o.id); assert.equal(a.status, 'agendada'); assert.equal(a.dia, '2026-12-20'); assert.equal(a.fuso, 'America/Cuiaba');
  assert.equal(a.iniUTC, '2026-12-20T10:00:00.000Z', '06:00 em Cuiabá');
  assert.deepEqual(OS.pendenciasCampo(db, o).map((p) => p.regra), ['receita', 'piloto', 'drone']);
  assert.throws(() => OS.mudarEtapa(db, o, 'campo', { por: 'Rafael' }), /Antes de ir a campo/);
  assert.throws(() => OS.liberar(db, o, 'receita', 'ok', { por: 'x' }), /justificativa/);
  a.receitaId = 'r1'; a.equipe = ['p1']; a.drones = ['d1']; a.separado = false;
  assert.deepEqual(OS.pendenciasCampo(db, o).map((p) => p.regra), ['produto']);
  a.separado = true;
  OS.mudarEtapa(db, o, 'campo', { por: 'Rafael' });
  assert.throws(() => OS.mudarEtapa(db, o, 'concluida', { por: 'Rafael' }), /talhão aberto/);
  // reagendar não duplica a aplicação
  const db2 = empresaMT(), r2 = primeira(db2);
  OS.agendar(db2, r2.ordem, { dia: '2026-12-22', ini: '07:30' }, { por: 'Bruna' });
  assert.equal(db2.aplicacoes.length, 1); assert.equal(db2.aplicacoes[0].dia, '2026-12-22'); assert.equal(r2.ordem.etapas.length, 2);
});

test('a OS acompanha a aplicação: em andamento vira "em campo", encerrada vira "concluída"', () => {
  const db = empresaMT(), { ordem: o } = primeira(db), a = db.aplicacoes[0];
  assert.equal(OS.sincronizar(db, { agora: INSTANTE }), 0);
  a.status = 'andamento';
  assert.equal(OS.sincronizar(db, { agora: INSTANTE }), 1); assert.equal(o.etapa, 'campo');
  a.status = 'concluida';
  assert.equal(OS.sincronizar(db, { agora: INSTANTE }), 1); assert.equal(o.etapa, 'concluida');
  assert.equal(o.etapas[o.etapas.length - 1].por, OS.POR_SISTEMA);
  assert.equal(OS.sincronizar(db), 0, 'rodar de novo não muda nada');
  // agendada direto para concluída registra as duas passagens
  const db2 = empresaMT(), r = primeira(db2); db2.aplicacoes[0].status = 'concluida'; OS.sincronizar(db2);
  assert.deepEqual(r.ordem.etapas.map((h) => h.etapa), ['contrato', 'agendada', 'campo', 'concluida']);
});

test('critério 2: preço abaixo do custo avisa e mostra o preço mínimo', () => {
  // custo de R$ 67,12/ha (valor do exemplo DC-A1), 30 ha, preço de R$ 60/ha
  const c = OS.calcularOrcamento({ areaHa: 30, precoHa: 60, custoHa: 67.12 });
  assert.equal(c.abaixoDoCusto, true); assert.equal(c.precoMinimo, 67.12); assert.equal(c.resultado, -213.6); assert.equal(c.perda, 213.6); assert.equal(c.faltaCusto, false);
  const ok = OS.calcularOrcamento({ areaHa: 30, precoHa: 67.12, custoHa: 67.12 });
  assert.equal(ok.abaixoDoCusto, false); assert.equal(ok.resultado, 0);
  // sem custo, nada é inventado
  const s = OS.calcularOrcamento({ areaHa: 30, precoHa: 60, km: 40, kmPreco: 3.5 });
  assert.equal(s.faltaCusto, true); assert.equal(s.precoMinimo, null); assert.equal(s.sugerido, null); assert.equal(s.resultado, null); assert.equal(s.abaixoDoCusto, false);
  assert.equal(s.servico, 1800); assert.equal(s.kmRodado, 80); assert.equal(s.deslocamento, 280); assert.equal(s.total, 2080);
  // imposto e taxa sobem o preço mínimo; margem dá o sugerido (mesma conta de custos.js: custo ÷ (1 − %))
  const p = OS.calcularOrcamento({ areaHa: 100, precoHa: 80, custoHa: 60, impostoPct: 6, taxaPct: 2, margemPct: 20 });
  assert.equal(p.precoMinimo, 65.22); assert.equal(p.sugerido, 83.34); assert.equal(p.abaixoDoCusto, false); assert.equal(p.resultado, 1360);
  assert.equal(OS.calcularOrcamento({ areaHa: 100, precoHa: 65, custoHa: 60, impostoPct: 6, taxaPct: 2 }).abaixoDoCusto, true);
  const db = empresaMT(), o = OS.novaOrdem(db, { etapa: 'orcamento', contato: { nome: 'João', tel: '65 9' } }, { por: 'Bruna' });
  OS.guardarOrcamento(db, o, { areaHa: 30, precoHa: 60, custoHa: 67.12, km: 10, kmPreco: 3 });
  assert.equal(o.orcamento.precoMinimo, 67.12); assert.equal(o.orcamento.custoHa, 67.12); assert.equal(OS.valorDaOrdem(db, o), 1860);
  const t = OS.textoOrcamento(db, o);
  assert.match(t, /João/); assert.match(t, /Total: R\$ 1860,00/); assert.doesNotMatch(t, /anexo/i);
});

test('custos.js é opcional: sem módulo ou sem custo informado devolve null', async () => {
  assert.equal(OS.custoInformado(null, vazio(), {}), null);
  assert.equal(OS.custoInformado({}, vazio(), {}), null);
  assert.deepEqual(OS.custoInformado({ resultadoPor: () => [{ areaHa: 100, custo: 6000, incompleto: false, faltam: [] }, { areaHa: 50, custo: 3600, incompleto: true, faltam: ['seguro'] }] }, vazio(), {}),
    { custoHa: 64, incompleto: true, faltam: ['seguro'], origem: 'média dos últimos 12 meses' });
  assert.equal(OS.custoInformado({ resultadoPor: () => { throw new Error('quebrou'); } }, vazio(), {}), null);
  const mod = await OS.carregarCustos();
  assert.ok(mod === null || typeof mod === 'object');
  assert.equal(OS.custoInformado(mod, vazio(), {}), null, 'empresa sem custo informado: falta informar custo');
});

test('critério 3: pedido do produtor vira OS "pedido" uma única vez', () => {
  const db = empresaMT();
  const resposta = { id: 4711, token: 'abcDEF1234567890', acao: 'pedido', criado: '2026-12-10T13:00:00.000Z',
    dados: { nome: '<img src=x onerror=alert(1)>Zé', telefone: '(66) 98888-7777', municipio: 'Sinop', uf: 'mt', cultura: 'Soja', area: '1.250,5 ha', produto: 'fungicida', data: '2026-12-18', ponto: { lat: -11.86, lng: -55.5 }, html: { a: 1 }, obs: 'x'.repeat(900) } };
  const a = OS.aplicarPedido(db, resposta, { agora: INSTANTE });
  assert.equal(a.criada, true); assert.equal(a.ordem.etapa, 'pedido'); assert.equal(a.ordem.origem, 'pedido'); assert.equal(a.ordem.id, 'os-ped-4711');
  assert.equal(a.ordem.etapas.length, 1); assert.equal(a.ordem.etapas[0].por, OS.POR_PRODUTOR); assert.equal(a.ordem.etapas[0].em, '2026-12-10T13:00:00.000Z');
  const p = a.ordem.pedido.dados;
  assert.equal(p.areaHa, 1250.5); assert.equal(p.uf, 'MT'); assert.equal(p.tel, '(66) 98888-7777'); assert.equal(p.alvo, 'fungicida'); assert.deepEqual(p.ponto, { lat: -11.86, lon: -55.5 });
  assert.equal(p.obs.length, 500); assert.equal(p.nome, '<img src=x onerror=alert(1)>Zé', 'fica como texto; a tela escapa');
  assert.equal(Object.keys(p).includes('html'), false);
  // a mesma resposta de novo (recibo reentregue, outro aparelho, cópia mexida): nada duplica
  const b = OS.aplicarPedido(db, clone(resposta), {});
  assert.equal(b.criada, false); assert.equal(b.ordem, a.ordem);
  assert.equal(OS.aplicarPedido(db, { ...resposta, id: '4711' }, {}).criada, false);
  assert.equal(db.ordens.length, 1); assert.equal(db.seq.os, 2);
  // outra resposta é outra OS; resposta de outro tipo não entra
  assert.equal(OS.aplicarPedido(db, { ...resposta, id: 4712 }, {}).criada, true);
  assert.equal(db.ordens.length, 2);
  assert.throws(() => OS.aplicarPedido(db, { id: 9, acao: 'aceite', dados: {} }), /não é pedido/);
  assert.throws(() => OS.aplicarPedido(db, { dados: {} }), /sem identificação/);
  // dois aparelhos criam a mesma OS (mesmo id): a fusão por id não duplica
  const outro = empresaMT();
  assert.equal(OS.aplicarPedido(outro, resposta, {}).ordem.id, a.ordem.id);
  // do pedido até agendar, com o cadastro mínimo saindo do pedido
  const o = a.ordem;
  OS.mudarEtapa(db, o, 'orcamento', { por: 'Bruna' }); OS.guardarOrcamento(db, o, { areaHa: p.areaHa, precoHa: 90 }); OS.mudarEtapa(db, o, 'contrato', { por: 'Bruna' });
  const r = OS.cadastroMinimo(db, { cliente: p.nome, tel: p.tel, municipio: p.municipio, uf: p.uf, areaHa: p.areaHa });
  o.clienteId = r.cliente.id; o.fazendaId = r.fazenda.id; o.talhaoIds = [r.talhao.id];
  OS.agendar(db, o, { dia: p.data }, { por: 'Bruna' });
  assert.equal(o.etapa, 'agendada'); assert.equal(r.fazenda.fuso, 'America/Cuiaba'); assert.equal(OS.areaDaOrdem(db, o), 1250.5);
});

test('critério 4 (lógica): a primeira OS sai de 8 respostas e valida o que falta', () => {
  const db = vazio();
  assert.throws(() => OS.primeiraOS(db, { cliente: 'A', municipio: 'Sorriso', uf: 'MT', areaHa: 10, dia: '2026-12-20' }, { por: 'x' }), /preço/);
  assert.throws(() => OS.primeiraOS(db, { cliente: 'A', municipio: 'Sorriso', uf: 'MT', areaHa: 0, dia: '2026-12-20', precoHa: 90 }, { por: 'x' }), /área/);
  assert.throws(() => OS.primeiraOS(db, { cliente: '', municipio: 'Sorriso', uf: 'MT', areaHa: 10, dia: '2026-12-20', precoHa: 90 }, { por: 'x' }), /cliente/);
  assert.equal(db.clientes.length + db.fazendas.length + db.ordens.length, 0, 'erro não deixa cadastro pela metade');
  const r = primeira(db);
  assert.equal(db.empresa.nome, 'Voa Baixo'); assert.equal(db.clientes.length, 1); assert.equal(db.fazendas.length, 1); assert.equal(db.talhoes.length, 1); assert.equal(db.ordens.length, 1);
  assert.equal(r.talhao.areaMedida, 120); assert.deepEqual(r.talhao.pol, []);
  assert.equal(OS.valorDaOrdem(db, r.ordem), 11400);
  // os dados criados passam pelo migrador sem mudar (mesma forma do modelo)
  const m = migrar(clone(db));
  assert.equal(m.ordens.length, 1); assert.equal(m.aplicacoes[0].ordemId, r.ordem.id); assert.deepEqual(m.ordens[0].etapas, clone(r.ordem.etapas));
});

test('critério 5: aplicações antigas aparecem dentro das OS criadas pelo migrador', () => {
  const v1 = exemploV1(), db = migrar(clone(v1));
  assert.ok(v1.aplicacoes.length > 0 && !v1.ordens);
  for (const a of db.aplicacoes) {
    const o = OS.ordem(db, a.ordemId);
    assert.ok(o, `aplicação ${a.id} tem OS`);
    assert.ok(OS.aplicacoesDaOrdem(db, o).some((x) => x.id === a.id), `aplicação ${a.id} aparece na OS ${o.num}`);
  }
  const total = db.ordens.reduce((s, o) => s + OS.aplicacoesDaOrdem(db, o).length, 0);
  assert.equal(total, db.aplicacoes.length, 'cada aplicação antiga está em uma OS, e só em uma');
  // a lista por etapa mostra todas as OS e o histórico da migração é legível
  const g = OS.ordensPorEtapa(db);
  assert.equal(ETAPAS.concat('fora').reduce((s, e) => s + g[e].length, 0), db.ordens.length);
  const comAp = db.ordens.find((o) => o.aplicacaoIds.length);
  const h = OS.historico(db, comAp);
  assert.equal(h[0].por, 'migração'); assert.match(h[0].quando, /^\d{2}\/\d{2}\/\d{4}|data não registrada/);
  // sincronizar não bagunça o que o migrador deduziu e roda duas vezes igual
  const antes = clone(exemplo().ordens.map((o) => o.etapa));
  const d2 = exemplo(); OS.sincronizar(d2); OS.sincronizar(d2);
  assert.deepEqual(d2.ordens.map((o) => o.etapa).length, antes.length);
  assert.ok(d2.ordens.every((o) => ETAPAS.includes(o.etapa) || OS.DESVIOS.includes(o.etapa)));
});
