// node --test testes/hersa/unidade/sensiveis.test.mjs  (P10: áreas sensíveis, distância, faixa, vento e camadas do CAR)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../../demos/sistemas/hersa/sensiveis.js';
import { projetor, distM, distanciaAte, lerZip } from '../../../demos/sistemas/hersa/geo.js';
import { shapefileArquivos, zipArquivos } from '../../../demos/sistemas/hersa/mapa.js';

// talhão quadrado de 1 km x 1 km em Catalão-GO, montado em metros em volta do centro
const REF = [-18.1, -47.95], P = projetor(REF);
const m = (x, y) => P.g([x, y]); // x = leste, y = norte (metros)
const TALHAO = { id: 't1', fazendaId: 'f1', nome: 'T01', pol: [m(-500, -500), m(500, -500), m(500, 500), m(-500, 500)] };
const perto = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} contra ${b}`);

test('(3) distância de ponto, linha e polígono ao talhão bate com a referência', () => {
  // ponto 500 m a leste da borda leste: referência pela fórmula de haversine até o ponto da borda
  const casa = { id: 's1', tipo: 'casa', nome: 'Casa', ponto: m(1000, 120) };
  const refCasa = distM(casa.ponto, m(500, 120));
  perto(S.distancia(casa, TALHAO).d, refCasa, refCasa * 0.005, 'ponto');
  perto(S.distancia(casa, TALHAO).d, 500, 3, 'ponto em metros');
  // rio (linha) correndo de norte a sul 300 m a oeste da borda oeste
  const rio = { id: 's2', tipo: 'agua', nome: 'Córrego', linha: [m(-800, -900), m(-800, 0), m(-800, 900)] };
  const refRio = distM(m(-800, 0), m(-500, 0));
  perto(S.distancia(rio, TALHAO).d, refRio, refRio * 0.005, 'linha');
  // mata (polígono) 200 m ao norte da borda norte
  const mata = { id: 's3', tipo: 'mata', nome: 'APP', pol: [m(-300, 700), m(300, 700), m(300, 1100), m(-300, 1100)] };
  const refMata = distM(m(0, 700), m(0, 500));
  perto(S.distancia(mata, TALHAO).d, refMata, refMata * 0.005, 'polígono');
  // e confere com a função antiga do geo.js
  perto(S.distancia(mata, TALHAO).d, distanciaAte(mata.pol, TALHAO.pol, true), 0.5, 'mesmo valor do geo.js');
  // polígono que encosta/cruza o talhão = 0; ponto dentro = 0
  assert.equal(S.distancia({ pol: [m(400, 400), m(900, 400), m(900, 900)] }, TALHAO).d, 0);
  assert.equal(S.distancia({ ponto: m(0, 0) }, TALHAO).d, 0);
  // rumo do talhão para a área
  assert.equal(S.distancia(casa, TALHAO).rumo, 90);
  assert.equal(S.distancia(mata, TALHAO).rumo, 0);
});

test('talhão em multipolígono (geom) usa a parte mais perto', () => {
  const t = { ...TALHAO, geom: { tipo: 'MultiPolygon', coords: [[TALHAO.pol], [[m(2000, 0), m(2200, 0), m(2200, 200), m(2000, 200)]]] } };
  perto(S.distancia({ ponto: m(1900, 100) }, t).d, 100, 2, 'parte 2');
});

test('distância até o trajeto real do drone', () => {
  const traj = [[m(-450, -450), m(450, -450)], [m(-450, -400), m(450, -400)]];
  perto(S.distanciaTrajeto({ ponto: m(0, -700) }, traj), 250, 2, 'ponto ao trajeto');
  perto(S.distanciaTrajeto({ linha: [m(-900, -1000), m(900, -1000)] }, traj), 550, 2, 'linha ao trajeto');
  perto(S.distanciaTrajeto({ pol: [m(-100, -800), m(100, -800), m(100, -600), m(-100, -600)] }, traj), 150, 2, 'polígono ao trajeto');
  assert.equal(S.distanciaTrajeto({ ponto: m(0, 0) }, []), null);
});

test('(4) vento de 270° (vem do oeste) com apiário a leste dentro da faixa gera alerta; a oeste não', () => {
  const cfg = { faixas: { apiario: 1000 } };
  const leste = { id: 'a1', tipo: 'apiario', nome: 'Apiário leste', ponto: m(900, 0) };
  const oeste = { id: 'a2', tipo: 'apiario', nome: 'Apiário oeste', ponto: m(-900, 0) };
  const r = S.riscos(TALHAO, 270, { sensiveis: [oeste, leste], cfg });
  const L = r.find((x) => x.id === 'a1'), O = r.find((x) => x.id === 'a2');
  assert.equal(L.nivel, 'alerta'); assert.equal(L.aFavor, true); assert.equal(L.dentro, true);
  assert.notEqual(O.nivel, 'alerta'); assert.equal(O.aFavor, false); assert.equal(O.nivel, 'atencao');
  assert.equal(r[0].id, 'a1'); // alerta vem primeiro
  assert.match(L.motivo, /vento sopra para lá/); assert.match(L.motivo, /previsão/);
  // vento do leste (90°) inverte
  const r2 = S.riscos(TALHAO, 90, { sensiveis: [oeste, leste], cfg, origemVento: 'medicao' });
  assert.equal(r2.find((x) => x.id === 'a2').nivel, 'alerta'); assert.equal(r2.find((x) => x.id === 'a1').nivel, 'atencao');
  assert.match(r2[0].motivo, /medição em campo/);
  // fora da faixa não alerta, mesmo a favor do vento
  assert.equal(S.riscos(TALHAO, 270, { sensiveis: [{ ...leste, ponto: m(2000, 0) }], cfg })[0].nivel, 'ok');
  // sem previsão de vento: dentro da faixa fica em atenção, sem inventar direção
  const sem = S.riscos(TALHAO, null, { sensiveis: [leste], cfg })[0];
  assert.equal(sem.nivel, 'atencao'); assert.equal(sem.aFavor, null); assert.match(sem.motivo, /sem previsão de vento/);
});

test('faixa é da empresa: sem número definido, o app não inventa', () => {
  const s = { id: 'c', tipo: 'escola', nome: 'Escola', ponto: m(600, 0) };
  assert.equal(S.faixaDe(s, { faixas: { escola: null } }), null);
  assert.equal(S.riscos(TALHAO, 270, { sensiveis: [s], cfg: { faixas: {} } })[0].nivel, 'sem-faixa');
  assert.equal(S.faixaDe(s, { faixas: { escola: '500' } }), 500);
  assert.equal(S.faixaDe({ ...s, faixa: 250 }, { faixas: { escola: 500 } }), 250); // ajuste no próprio ponto vale
  assert.match(S.AVISO_NORMA, /norma do seu estado/);
});

test('riscos(talhao, vento) acha sozinho as áreas da fazenda e as faixas pelo banco registrado', () => {
  const db = { cfg: { faixas: { casa: 300 } }, fazendas: [{ id: 'f1', sensiveis: [{ id: 'k', tipo: 'casa', nome: 'Sede', ponto: m(700, 0) }] }] };
  S.usarBanco(() => db);
  try {
    const r = S.riscos(TALHAO, 270);
    assert.equal(r.length, 1); assert.equal(r[0].nivel, 'alerta');
    assert.equal(S.distancias(TALHAO, db.fazendas[0].sensiveis)[0].perto, true);
  } finally { S.usarBanco(null); }
});

test('(5) camadas do .zip do CAR viram áreas sensíveis pelo nome da camada', async () => {
  const q = (x, y, l) => [m(x, y), m(x + l, y), m(x + l, y + l), m(x, y + l)];
  const camadas = [
    ['AREA_IMOVEL', [{ nome: 'GO-5205109-1A2B', pol: q(-1500, -1500, 3000) }]],
    ['APP', [{ nome: 'GO-5205109-1A2B', pol: q(600, 0, 100) }]],
    ['HIDROGRAFIA', [{ nome: 'Corrego do Retiro', pol: q(700, 0, 50) }]],
    ['NASCENTE_OLHO_DAGUA', [{ nome: 'GO-5205109-1A2B', pol: q(800, 0, 20) }]],
    ['RESERVA_LEGAL', [{ nome: 'GO-5205109-1A2B', pol: q(-1200, 0, 300) }]],
    ['VEGETACAO_NATIVA', [{ nome: 'GO-5205109-1A2B', pol: q(-1200, 600, 200) }]],
    ['AREA_CONSOLIDADA', [{ nome: 'GO-5205109-1A2B', pol: q(-400, -400, 800) }]],
  ];
  const arqs = camadas.flatMap(([base, itens]) => shapefileArquivos(itens, base));
  const zip = zipArquivos(arqs);
  const r = await lerZip(await zip.arrayBuffer());
  assert.equal(r.areas.length, camadas.length);
  const sep = S.separarCar(r.areas);
  assert.ok(sep.perimetro && sep.perimetro.length >= 4, 'contorno do imóvel');
  const porCamada = Object.fromEntries(sep.sensiveis.map((s) => [s.camadaCar, s]));
  assert.deepEqual(Object.keys(porCamada).sort(), ['APP', 'RL', 'hidrografia', 'nascente', 'vegetacao'].sort());
  assert.equal(porCamada.APP.tipo, 'mata'); assert.equal(porCamada.RL.tipo, 'mata'); assert.equal(porCamada.vegetacao.tipo, 'mata');
  assert.equal(porCamada.hidrografia.tipo, 'agua'); assert.equal(porCamada.nascente.tipo, 'agua');
  assert.ok(sep.sensiveis.every((s) => s.fonte === 'CAR' && s.pol && s.faixa === undefined));
  assert.equal(porCamada.hidrografia.nome, 'Corrego do Retiro'); // nome do arquivo quando é nome de verdade
  assert.equal(porCamada.APP.nome, 'APP (CAR)'); // número do CAR vira o nome da camada
  assert.equal(sep.outras.length, 1); assert.equal(sep.outras[0].camada, 'AREA_CONSOLIDADA'); // candidata a talhão
});

test('nomes de camada do CAR com variações (minúsculas, acento, pasta)', () => {
  assert.deepEqual(S.classificarCamada('app'), { papel: 'sensivel', tipo: 'mata', camadaCar: 'APP' });
  assert.equal(S.classificarCamada('Área_Imóvel').papel, 'perimetro');
  assert.equal(S.classificarCamada('hidrografia_rios').tipo, 'agua');
  assert.equal(S.classificarCamada('Reserva Legal Proposta').camadaCar, 'RL');
  assert.equal(S.classificarCamada('APP_ESCADINHA_NASCENTE_OLHO_DAGUA').camadaCar, 'nascente');
  assert.equal(S.classificarCamada('USO_RESTRITO').camadaCar, 'vegetacao');
  assert.equal(S.classificarCamada('TALHOES_SAFRA'), null);
  assert.equal(S.classificarCamada('MAPPING'), null); // "APP" dentro de outra palavra não conta
  assert.equal(S.classificarCamada(''), null);
});
