// Hersa · dados de exemplo da demonstração (empresa e pessoas fictícias). A conta em branco mora em modelo.js.
import { projetor, areaHa, faixasDemo, deltaT, centro } from './geo.js';
import { VERSAO_MODELO, vazio, migrar } from './modelo.js';
import { FUSO_PADRAO, hoje as hojeEm, diaMais, localParaUTC, agoraHM } from './tempo.js';
import { aplicarPedido } from './os.js';

export const VERSAO = VERSAO_MODELO;
export { vazio, diaMais };

// a empresa da demonstração fica em Catalão-GO (horário de Brasília)
const hoje = () => hojeEm(FUSO_PADRAO);

// polígono em metros (em volta de um ponto) virando graus, ajustado para a área pedida
function forma(ref, pontosM, alvoHa) {
  const pr = projetor(ref);
  let pol = pontosM.map(pr.g);
  if (alvoHa) { const k = Math.sqrt(alvoHa / areaHa(pol)); pol = pontosM.map((p) => pr.g([p[0] * k, p[1] * k])); }
  return pol.map((p) => [+p[0].toFixed(7), +p[1].toFixed(7)]);
}
const desloca = (ref, dx, dy) => projetor(ref).g([dx, dy]);

// talhões de exemplo desenhados em cima de lavouras reais da imagem de satélite (Esri World Imagery), zona rural ao norte de Catalão-GO
const REAL = {"t7":[[-17.9877949,-47.8080368],[-17.9868969,-47.8075218],[-17.9864071,-47.8063202],[-17.9862438,-47.8052473],[-17.9865295,-47.804389],[-17.9867336,-47.8037453],[-17.9864479,-47.8032303],[-17.9862438,-47.802372],[-17.9863254,-47.8013849],[-17.986652,-47.8005266],[-17.9871826,-47.7997971],[-17.9878765,-47.7996683],[-17.9887745,-47.8000975],[-17.9898357,-47.8003979],[-17.9905705,-47.8001833],[-17.9904888,-47.7996254],[-17.9896725,-47.7990246],[-17.9889786,-47.7981663],[-17.9885704,-47.7972221],[-17.9903255,-47.7971363],[-17.9927746,-47.7972651],[-17.9946113,-47.7976084],[-17.9961215,-47.7980375],[-17.9953052,-47.8029728],[-17.9948154,-47.804389],[-17.9940807,-47.8056765],[-17.9933868,-47.8061056],[-17.9919582,-47.8061485],[-17.9906521,-47.806406],[-17.9895092,-47.806921],[-17.9886929,-47.8076935]],"t8":[[-17.989999,-47.8181648],[-17.9899174,-47.8149033],[-17.9903255,-47.8116846],[-17.9909786,-47.8106117],[-17.9918766,-47.8098392],[-17.9929786,-47.8092384],[-17.9944072,-47.8090239],[-17.9949786,-47.8091097],[-17.9940807,-47.8116846],[-17.9976725,-47.8122425],[-18.0024886,-47.8129292],[-18.0023254,-47.8149033],[-18.0019989,-47.8166199],[-18.0014275,-47.8178215],[-18.0006112,-47.8182507],[-18.0003255,-47.8174782],[-17.9997132,-47.8167915],[-17.9986929,-47.8168344],[-17.9978766,-47.8174782],[-17.9968562,-47.8178215],[-17.9952235,-47.8181648],[-17.9927746,-47.8184223]],"t9":[[-17.9953052,-47.8029728],[-17.9961215,-47.7980375],[-17.9978766,-47.7986813],[-17.9993867,-47.7997971],[-18.0011826,-47.8015995],[-18.0013458,-47.8020287],[-17.9997949,-47.8046036],[-17.9982847,-47.8071785],[-17.997346,-47.8066635],[-17.9967745,-47.805891],[-17.9962848,-47.8046036],[-17.9957133,-47.8035307]],"t10":[[-18.002407,-47.8191948],[-18.0024886,-47.8129721],[-18.0033866,-47.8121138],[-18.0044069,-47.81147],[-18.0052232,-47.81147],[-18.0056313,-47.8122425],[-18.0066517,-47.8123283],[-18.0091004,-47.8123283],[-18.0099167,-47.8124142],[-18.0099167,-47.8191948]],"t17":[[-17.9982847,-47.8071785],[-18.0013458,-47.8020287],[-18.0033049,-47.8033161],[-18.004815,-47.8046036],[-18.0037131,-47.8083801],[-18.0029784,-47.8089809],[-18.001754,-47.8091526],[-18.0005295,-47.8088951],[-17.9995092,-47.8083801],[-17.9988153,-47.8078222]],"t3":[[-17.9744061,-47.7958059],[-17.9726917,-47.7934456],[-17.9701199,-47.7902269],[-17.971467,-47.7886391],[-17.9728958,-47.7870941],[-17.9753042,-47.7874374],[-17.9758349,-47.7900124],[-17.9764472,-47.7934456],[-17.9778759,-47.7934456],[-17.97808,-47.7958059]],"t4":[[-17.9775901,-47.7912998],[-17.9769778,-47.7900124],[-17.9767329,-47.7870083],[-17.9775085,-47.7848625],[-17.9795087,-47.7848625],[-17.9819987,-47.785635],[-17.9807333,-47.7882957],[-17.9795087,-47.7906561],[-17.9784882,-47.7904415]],"t16":[[-17.9821619,-47.7878666],[-17.982366,-47.7859354],[-17.9833865,-47.7837896],[-17.9854274,-47.7842188],[-17.9856315,-47.7848625],[-17.9854274,-47.7874374],[-17.9837947,-47.7879953]],"t18":[[-17.9744878,-47.781086],[-17.9747327,-47.7788544],[-17.9750185,-47.7777815],[-17.9784882,-47.7777386],[-17.9784882,-47.7786398],[-17.9777534,-47.7797127],[-17.9770595,-47.7804852],[-17.9756308,-47.7809143]],"t11":[[-18.0044069,-47.776494],[-17.999101,-47.770915],[-18.0031825,-47.7691984],[-18.0039988,-47.7704859],[-18.004815,-47.7741337],[-18.0074679,-47.7722025],[-18.0105289,-47.7702713],[-18.0111411,-47.7719879],[-18.0119573,-47.7737045],[-18.0123654,-47.7745628],[-18.0091004,-47.7754211],[-18.0060395,-47.7762794]],"t12":[[-18.0123654,-47.7753353],[-18.0116308,-47.7719879],[-18.0114676,-47.7685547],[-18.014406,-47.7685547],[-18.0148141,-47.7711296],[-18.0160385,-47.7737045],[-18.0172628,-47.7754211],[-18.0184055,-47.7762794],[-18.0164466,-47.7763653],[-18.0139979,-47.7758503]],"t1":[[-17.9687728,-47.8217697],[-17.9685278,-47.817049],[-17.9685278,-47.8118992],[-17.9707322,-47.8110409],[-17.9727733,-47.8103971],[-17.9750185,-47.8094959],[-17.9762431,-47.8103971],[-17.9774677,-47.8112555],[-17.9777534,-47.8131866],[-17.9764472,-47.8138304],[-17.9748143,-47.8146887],[-17.9735897,-47.8153324],[-17.9730182,-47.8162766],[-17.9730999,-47.817049],[-17.9725692,-47.8176928],[-17.9713446,-47.8185511],[-17.9710588,-47.8194094],[-17.9713854,-47.8206968],[-17.9705281,-47.8214264]],"t2":[[-17.97808,-47.8149033],[-17.9778759,-47.81147],[-17.9775901,-47.8108263],[-17.9805292,-47.8088951],[-17.9805292,-47.8106117],[-17.9805292,-47.8146887]],"t5":[[-18.0003255,-47.7994537],[-18.0019581,-47.7981663],[-18.0029784,-47.7980375],[-18.0038763,-47.7972221],[-18.0044069,-47.797308],[-18.0044069,-47.8025866],[-18.0029784,-47.8015995],[-18.0015499,-47.8005266]],"t6":[[-17.9993051,-47.7819872],[-17.9993051,-47.7799273],[-18.001754,-47.7799273],[-18.001754,-47.7822018]],"t13":[[-17.9800393,-47.7777815],[-17.9786923,-47.7745628],[-17.9817537,-47.7732754],[-17.9829783,-47.7730608],[-17.9834681,-47.7741337],[-17.983713,-47.7754211],[-17.9833865,-47.7767086],[-17.9817537,-47.7771378]],"t14":[[-17.97261,-47.7758503],[-17.9729366,-47.7733612],[-17.9739979,-47.7725887],[-17.9759573,-47.7726316],[-17.976937,-47.7747345],[-17.9752226,-47.7752066],[-17.9735897,-47.7757645]],"t15":[[-18.0082842,-47.7831459],[-18.0079577,-47.7814293],[-18.0080801,-47.7799273],[-18.0086923,-47.7790689],[-18.0099167,-47.7784252],[-18.0115492,-47.7779961],[-18.0137939,-47.7771378],[-18.0148141,-47.7777386],[-18.0164466,-47.7780819],[-18.017875,-47.7781677],[-18.017875,-47.7807856],[-18.0172628,-47.7812147],[-18.0152223,-47.7827168],[-18.0131817,-47.7839184],[-18.0107329,-47.7840042],[-18.0091004,-47.7836609]]};
const LUGARES = {"mata":[[-17.9844478,-47.8054619],[-17.9845294,-47.7994537],[-17.9850192,-47.7976513],[-17.9855907,-47.7976513],[-17.9855499,-47.7994537],[-17.9855907,-47.8020287],[-17.9856723,-47.8046036],[-17.9854274,-47.8054619]],"corrego":[[-17.9968562,-47.8075218],[-17.9944072,-47.8076935],[-17.9919582,-47.8077793],[-17.9895092,-47.8080368],[-17.9874683,-47.8086805],[-17.9846111,-47.8093243]],"sede":[-18.0061211,-47.7994537],"apiario":[-17.9862438,-47.8187656],"perSH":[[-17.9893051,-47.8194094],[-17.9893051,-47.8088951],[-17.984407,-47.8054619],[-17.9854274,-47.7970934],[-18.004611,-47.7966642],[-18.0103248,-47.802887],[-18.0103248,-47.8194094]]};
const haDe = (pol) => Math.round(areaHa(pol) * 10) / 10;

// conta em branco do modelo 1 (só para montar a demonstração antiga e testar a migração)
function vazioV1(nome) {
  return {
    v: 1, comecouVazia: true,
    empresa: { nome: nome || 'Minha empresa de aplicação', cnpj: '', cidade: '', uf: '', tel: '', email: '', regMapa: '', sipeagro: '', marcaCor: '' },
    cfg: { ventoMax: 12, ventoMin: 3, deltaMin: 2, deltaMax: 8, tempMax: 32, umidMin: 50, largura: 7, precoHa: 90, kmPreco: 3.5, letra: 1, pagamentoDias: 15, contestacaoH: 48 },
    docs: [], clientes: [], fazendas: [], talhoes: [], drones: [], pessoas: [], produtos: [], receitas: [], contratos: [], aplicacoes: [], orcamentos: [], log: [], seq: { ct: 1, rec: 1, ap: 1, orc: 1 },
  };
}

// série de clima de exemplo (previsão do modelo), de 6 em 6 minutos
function climaSerie(ini, fim, pico) {
  const [h0, m0] = ini.split(':').map(Number), [h1, m1] = fim.split(':').map(Number), s = [];
  for (let t = h0 * 60 + m0, k = 0; t <= h1 * 60 + m1; t += 6, k++) {
    const hh = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    let v = 7 + 1.6 * Math.sin(k / 2.3) + (k % 3) * 0.4; if (pico && t >= pico[0] && t <= pico[1]) v = 12.4 + 1.6 * Math.sin((t - pico[0]) / (pico[1] - pico[0]) * Math.PI);
    const temp = 27 + 3 * Math.sin(k / 9), ur = Math.round(66 - 6 * Math.sin(k / 9));
    s.push({ h: hh, vento: +v.toFixed(1), rajada: +(v * 1.25).toFixed(1), dir: 45, temp: +temp.toFixed(1), ur, dt: deltaT(temp, ur) });
  }
  return s;
}

// modelo atual a partir do modelo 1, com custos e faixas de EXEMPLO
function montar(v1) {
  const db = migrar(v1);
  // custos e faixas de EXEMPLO, marcados em cfg.exemplo: a tela avisa que são de exemplo. A conta de verdade começa vazia.
  Object.assign(db.cfg.custos, { imposto: 6, taxaCartao: 0, margemAlvo: 20, diaria: 250, veiculoRsKm: 1.2, geradorLh: 4, combustivelRsL: 6.2, seguroAno: 12000, areaSafraHa: 6000 });
  const PRECO = { 'DJI Agras T50': [230000, 30000, 20000, 13, 3.5], 'DJI Agras T100': [380000, 50000, 30000, 18, 6] };
  db.drones.forEach((d) => { const p = PRECO[d.modelo]; if (p) Object.assign(d, { valorCompra: p[0], valorResidual: p[1], vidaUtil: { ha: p[2] }, custoCiclo: p[3], haPorCiclo: p[4] }); });
  Object.assign(db.cfg.faixas, { casa: 250, escola: 500, apiario: 1000, agua: 30, mata: 30, organico: 250 });
  db.cfg.exemplo = { custos: true, faixas: true };
  // documentos no formato novo {numero, vence}: RETA dos drones e ART do agrônomo (números de exemplo, como o resto)
  const dia = (n) => diaMais(hoje(), n), art = db.docs.find((x) => x.id === 'dc4');
  db.drones.forEach((d, i) => { if (!d.reta) d.reta = { numero: `RETA ex. ${1001 + i}`, vence: dia(150 + i * 40) }; });
  db.pessoas.filter((p) => p.funcao === 'agronomo').forEach((p) => { if (!p.art) p.art = { numero: art ? art.numero : 'ART de exemplo', vence: art ? art.vence : dia(120) }; });
  return db;
}

// demonstração base no modelo atual (é a que os testes de unidade usam)
export function exemplo() { return montar(exemploV1()); }

// ---------------------------------------------------------------- demonstração completa (a que o app abre)
// Parte da base acima e acrescenta o que falta para ver o sistema inteiro num minuto: OS em todas as etapas, voos
// importados do arquivo do drone, clima medido em campo, conferência da calda, custos completos (km de cada OS),
// parcela na colheita, conta atrasada e despesas fixas. Tudo fictício, como o resto. Datas saem de "hoje".
const CLAUSULAS = { ventoMax: 12, deltaMax: 8, pagamentoDias: 15, produto: 'por conta do contratante', paradaSemCusto: true };
const hexDe = (t) => { let h = 0x811c9dc5, o = ''; for (let k = 0; k < 8; k++) { for (const c of t + k) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } o += h.toString(16).padStart(8, '0'); } return o; };
const hmMais = (hm, min) => { const [h, m] = hm.split(':').map(Number), t = h * 60 + m + min; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

// tela Em campo: no fim da tarde de hoje, três drones trabalhando ao mesmo tempo e uma aplicação marcada para as 18:10.
// O Rafael e o Lucas saem do T07 (encerrado às 16:27) para outros talhões; o Diego segue no T03 (a2).
// Só ACRESCENTA (talhões t16 a t18, aplicações a6 a a8): as concluídas, os lacres e os ids dos testes não mudam.
function equipesEmCampo(v1, H) {
  const sh = [-17.9924, -47.7981], bv = [-17.9160, -47.7905];
  const med = (h, vento, rajada, dir, temp, ur, antes) => ({ h, emUTC: localParaUTC(H, h, FUSO_PADRAO), origem: 'medicao', vento, rajada, dir, temp, ur, dt: deltaT(temp, ur), chuva: false,
    fonte: 'anemômetro do piloto', aparelho: 'anemômetro do piloto', ...(antes ? { antesDoVoo: true } : {}) });
  const t17 = { id: 't17', fazendaId: 'f1', nome: 'T11', cultura: 'Soja', origem: 'kml', pol: REAL.t17 };
  const t16 = { id: 't16', fazendaId: 'f2', nome: 'T05', cultura: 'Milho', origem: 'kml', pol: REAL.t16 };
  const t18 = { id: 't18', fazendaId: 'f2', nome: 'T06', cultura: 'Milho', origem: 'kml', pol: REAL.t18 };
  v1.talhoes.push(t16, t17, t18);
  v1.contratos.find((c) => c.id === 'ct14').talhaoIds.push('t17');
  v1.contratos.find((c) => c.id === 'ct17').talhaoIds.push('t16', 't18');
  v1.receitas.find((r) => r.id === 'r147').talhaoIds.push('t17');
  v1.receitas.find((r) => r.id === 'r148').talhaoIds.push('t16', 't18');
  const parte = (l, f) => l.slice(0, Math.max(2, Math.floor(l.length * f / 2) * 2));
  // Lucas com o T50-02 no Boa Vista T05: começou 16:46, uns 20% feitos
  v1.aplicacoes.push({ id: 'a6', contratoId: 'ct17', talhaoId: 't16', receitaId: 'r148', dia: H, status: 'andamento', ini: '16:46', fim: '', equipe: ['p2'], drones: ['dr2'],
    voos: [{ id: 'v6', droneId: 'dr2', pilotoId: 'p2', ini: '16:46', fim: '', minutos: 30, linha: parte(faixasDemo(t16.pol, 7, 8), 0.26), largura: 7, caldaL: Math.round(areaHa(t16.pol) * 0.22 * 12), origem: 'kml', arquivo: 'T50-02_parcial.kml' }],
    clima: [med('16:42', 7.8, 9.6, 60, 29.4, 58, true)], pausas: [], avisos: [], correcoes: [] });
  // Rafael com o T50-01 no Santa Helena T11: pausou às 17:06 com rajada acima do limite (medido no anemômetro)
  v1.aplicacoes.push({ id: 'a7', contratoId: 'ct14', talhaoId: 't17', receitaId: 'r147', dia: H, status: 'pausada', ini: '16:40', fim: '', equipe: ['p1'], drones: ['dr1'],
    voos: [{ id: 'v7', droneId: 'dr1', pilotoId: 'p1', ini: '16:40', fim: '17:06', minutos: 24, linha: parte(faixasDemo(t17.pol, 7, 4), 0.16), largura: 7, caldaL: Math.round(areaHa(t17.pol) * 0.16 * 10), origem: 'kml', arquivo: 'T50-01_parcial.kml' }],
    clima: [med('16:36', 8.4, 10.2, 70, 30.8, 54, true), med('17:05', 13.2, 16.4, 75, 31.6, 51)],
    pausas: [{ ini: '17:06', fim: '', motivo: 'rajada de 16 km/h no anemômetro (limite 12 km/h)' }], avisos: [], correcoes: [] });
  // Diego com o T100-01 no Boa Vista T06 depois do T03: marcada para as 18:10
  v1.aplicacoes.push({ id: 'a8', contratoId: 'ct17', talhaoId: 't18', receitaId: 'r148', dia: H, status: 'agendada', ini: '18:10', fim: '', equipe: ['p5'], drones: ['dr3'],
    voos: [], clima: [], pausas: [], avisos: [], correcoes: [] });
}

// O "em campo" da demonstração foi escrito para as 17:30. Quem abre em outra hora vê a mesma cena deslocada para agora
// (só a2 e a6–a8, que não têm lacre; a a1 lacrada fica como está). Limitado ao dia: entre 06:00 e 23:30.
function aoVivo(v1, H) {
  const ref = 17 * 60 + 30, [hh, mm] = agoraHM(FUSO_PADRAO).split(':').map(Number);
  const desl = hh * 60 + mm - ref; // qualquer hora do dia: o exemplo anda junto com o relógio (o que cairia antes de 00:00 ou depois de 23:59 fica na borda do dia)
  if (!desl) return;
  const mv = (h) => { if (!/^\d{2}:\d{2}$/.test(h || '')) return h; const t = Math.max(0, Math.min(23 * 60 + 59, +h.slice(0, 2) * 60 + +h.slice(3) + desl)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
  v1.aplicacoes.filter((a) => ['a2', 'a6', 'a7', 'a8'].includes(a.id) && a.dia === H).forEach((a) => {
    a.ini = mv(a.ini); a.fim = mv(a.fim);
    (a.voos || []).forEach((v) => { v.ini = mv(v.ini); v.fim = mv(v.fim); });
    (a.pausas || []).forEach((p) => { p.ini = mv(p.ini); p.fim = mv(p.fim); });
    (a.clima || []).forEach((c) => { if (c.h) { c.h = mv(c.h); c.emUTC = localParaUTC(H, c.h, FUSO_PADRAO); } });
  });
}

export function demonstracao() {
  const H = hoje(), d = (n) => diaMais(H, n);
  const v1 = exemploV1();
  // etapa Contrato: a São José assinou ontem e ainda não tem data
  const ct21 = v1.contratos.find((c) => c.id === 'ct21');
  Object.assign(ct21, { status: 'assinado', assinado: { em: d(-1), por: 'Paulo Henrique Lima e Cerrado Alto Drones', via: 'gov.br' } });
  delete ct21.enviado; delete ct21.limite;
  // etapa Concluída: Boa Vista T04 aplicado anteontem, falta faturar
  v1.contratos.push({ id: 'ct23', numero: 'CT-2026-023', clienteId: 'c2', fazendaId: 'f2', talhaoIds: ['t4'], cultura: 'Milho', areaHa: haDe(REAL.t4), precoHa: 90, status: 'concluido',
    assinado: { em: d(-6), por: 'João Batista Rocha e Cerrado Alto Drones', via: 'gov.br' }, clausulas: { ...CLAUSULAS }, recebimentos: [], criado: d(-8) });
  v1.aplicacoes.push({ id: 'h8', contratoId: 'ct23', talhaoId: 't4', receitaId: 'r148', dia: d(-2), status: 'concluida', ini: '06:40', fim: '09:25',
    voos: [{ id: 'hv8', droneId: 'dr3', pilotoId: 'p5', ini: '06:40', fim: '09:25', minutos: 68, linha: [], largura: 9, caldaL: Math.round(haDe(REAL.t4) * 12), areaHa: haDe(REAL.t4), origem: 'manual' }],
    clima: climaSerie('06:40', '09:25'), pausas: [], produtoL: +(haDe(REAL.t4) * 0.3).toFixed(1), avisos: [], correcoes: [], lacrar: true, aceite: { nome: 'João Batista Rocha', em: d(-2) + 'T10:05', via: 'link' } });
  // conta atrasada: a aplicação do T10 venceu e a Santa Helena ainda não pagou
  const h7 = v1.aplicacoes.find((a) => a.id === 'h7'); h7.cobranca.pago = false; h7.cobranca.pagoEm = '';
  v1.aplicacoes.forEach((a) => { delete a.faltando; }); // altura e clima medido entram mais abaixo: o mês passado fica pronto
  // orçamento solto de um produtor novo, com preço apertado (a tela do orçamento mostra o preço mínimo)
  Object.assign(v1.orcamentos[0], { cliente: 'Fazenda Pontal', tel: '(64) 99999-8888', areaHa: 140, precoHa: 62, km: 41 });
  equipesEmCampo(v1, H);
  aoVivo(v1, H);

  const db = montar(v1), fuso = db.empresa.fuso;
  const ap = (id) => db.aplicacoes.find((a) => a.id === id), os = (id) => db.ordens.find((o) => o.id === id);
  Object.assign(db.empresa, { chavePix: 'financeiro@exemplo.com', caixaInicial: 18500 });

  // custos completos: km de cada OS e pilotos com salário fixo ("sem comissão": o custo da equipe está na diária).
  // Com isso a tela Resultado fecha a conta. Nenhum custo novo entra aqui além dos de cfg.custos e dos drones.
  db.pessoas.forEach((p) => { if (p.funcao === 'piloto') p.comissao = { regras: [{ tipo: 'nenhuma', valor: null }] }; });
  const KM = { 'os-ct14': 38, 'os-ct17': 52, 'os-ct19': 27, 'os-ct20': 64, 'os-ct9': 45, 'os-ct21': 31, 'os-ct22': 58, 'os-ct23': 52 };
  db.ordens.forEach((o) => { if (o.orcamento && KM[o.id] != null) o.orcamento.km = KM[o.id]; });
  db.drones.forEach((dr) => { dr.ponta = 'atomizador centrífugo (disco rotativo)'; });
  // orçamentos abertos já com o custo por hectare usado na conta (a tela mostra o preço mínimo e o deslocamento)
  ['os-orc-o3', 'os-ct22'].forEach((id) => { const o = os(id); if (o && o.orcamento) Object.assign(o.orcamento, { custoHa: 29.5, precoMinimo: 31.39, margemPct: 20, kmPreco: 3.5, validade: d(7) }); });

  // voos de hoje vieram do arquivo do drone (tela Importar voos), sem digitar de novo
  const a1 = ap('a1'), importadoEm = localParaUTC(H, '16:41', fuso);
  a1.voos.forEach((v, i) => {
    const dr = db.drones.find((x) => x.id === v.droneId), pi = db.pessoas.find((x) => x.id === v.pilotoId), arq = `${dr.nome}_${H}.kml`;
    Object.assign(v, { origem: 'importado', arquivo: arq, arquivoHash: hexDe(arq), altura: 3, velocidade: 6.5, edicoes: [],
      importe: { chave: `${dr.sisant}|${localParaUTC(H, v.ini, fuso)}`, idx: 0, perfil: 'dji-agras-kml', em: importadoEm, por: 'Bruna Teixeira', confianca: 'alta', fracao: i ? 0.49 : 0.51,
        inicioArquivo: localParaUTC(H, v.ini, fuso), fuso, dados: { drone: dr.nome, serie: '', piloto: pi.nome, baterias: [], areaHa: null, tarefa: 'T07', velocidade: 6.5 } } });
  });
  // histórico: altura de voo, clima medido no anemômetro e conferência da calda (o que a Portaria 298 pede)
  db.aplicacoes.filter((a) => a.status === 'concluida').forEach((a, k) => {
    a.voos.forEach((v) => { if (v.altura == null) v.altura = 3; });
    const piloto = db.pessoas.find((p) => p.id === (a.voos[0] && a.voos[0].pilotoId)), rec = db.receitas.find((r) => r.id === a.receitaId);
    const drone = db.drones.find((x) => x.id === (a.voos[0] && a.voos[0].droneId));
    if (rec && drone) {
      const esperado = +(drone.tanque / rec.calda * rec.dose).toFixed(2); // litros de produto por tanque cheio
      a.conferencias = [{ em: localParaUTC(a.dia, hmMais(a.ini, -18), fuso), por: piloto ? piloto.nome : '', receitaId: rec.id, carga: 'cheia', ok: true, linhas: [{ produtoId: rec.produtoId, esperado, lido: esperado, ok: true }] }];
    }
    // a de hoje e uma do mês passado ficam só com a previsão: o Relatório MAPA aponta o campo que falta antes do dia 15
    if (a.id === 'a1' || a.id === 'h2') return;
    const dur = (() => { const [h0, m0] = a.ini.split(':').map(Number), [h1, m1] = a.fim.split(':').map(Number); return h1 * 60 + m1 - h0 * 60 - m0; })();
    [0, Math.round(dur / 2), dur].forEach((min, j) => {
      const h = hmMais(a.ini, min), temp = 23.5 + j * 1.8 + (k % 3) * 0.4, ur = 71 - j * 4 - (k % 2), vento = +(5.5 + j * 1.2 + (k % 4) * 0.3).toFixed(1);
      a.clima.push({ h, emUTC: localParaUTC(a.dia, h, fuso), origem: 'medicao', vento, rajada: +(vento * 1.2).toFixed(1), dir: 45 + (k % 3) * 20, temp: +temp.toFixed(1), ur, dt: deltaT(temp, ur), chuva: false,
        fonte: 'anemômetro do piloto', aparelho: 'anemômetro do piloto' });
    });
  });

  // etapa Pedido: chegou ontem pelo link de pedido da empresa
  aplicarPedido(db, { id: 'ex1', token: 'exemplo', acao: 'pedido', criado: localParaUTC(d(-1), '19:42', fuso),
    dados: { nome: 'Sérgio Antunes', tel: '(64) 99999-9090', municipio: 'Catalão', uf: 'GO', cultura: 'Soja', area: '180', alvo: 'percevejo-marrom', data: d(4), obs: 'Soja em R3. Tem rede elétrica na divisa do fundo.' } });

  // financeiro: sinal pago e o resto na colheita (Sítio Ipê, café), limite de crédito e despesas fixas
  const o20 = os('os-ct20');
  if (o20) {
    o20.cobranca = { limite: null, parcelas: [
      { valor: 3000, vence: d(-40), sinal: true, pagoEm: d(-40), forma: 'Pix' },
      { valor: 7450, naColheita: true, colheitaEstimada: d(150), pagoEm: null, forma: '' }] };
    o20.fiscal = { numero: 'NFS-e nº 0203', link: '', provedor: '' };
  }
  const c1 = db.clientes.find((c) => c.id === 'c1'); if (c1) c1.limiteCredito = 60000;
  const fixa = (id, descricao, categoria, valor, dia, vezes) => ({ id, descricao, categoria, valor, data: d(-60).slice(0, 8) + String(dia).padStart(2, '0'),
    recorrente: { cadaMeses: 1, dia, inicio: d(-60).slice(0, 8) + String(dia).padStart(2, '0'), fim: null, vezes: vezes || null, pagas: [] } });
  db.despesas.push(
    fixa('dsp-ex1', 'Parcela do T100-01', 'financiamento', 3450, 10, 24),
    fixa('dsp-ex2', 'Galpão e internet', 'fixa', 1450, 5),
    fixa('dsp-ex3', 'Contador', 'fixa', 380, 20),
    { id: 'dsp-ex4', descricao: 'Revisão anual da caminhonete', categoria: 'veículo', valor: 1280, data: d(12) });
  return db;
}
// a demonstração como o app antigo (modelo 1) gravava
export function exemploV1() {
  const H = hoje(), d = (n) => diaMais(H, n);
  const db = vazioV1('Cerrado Alto Drones');
  db.demo = true; delete db.comecouVazia;
  db.empresa = { nome: 'Cerrado Alto Drones', cnpj: '12.345.678/0001-90', cidade: 'Catalão', uf: 'GO', tel: '(64) 99999-0000', email: 'contato@exemplo.com', regMapa: 'GO-00123', sipeagro: 'PR-GO-00123-4', marcaCor: '' };
  db.docs = [
    { id: 'dc1', tipo: 'Registro no MAPA (prestador de serviço)', numero: 'GO-00123', vence: d(410) },
    { id: 'dc2', tipo: 'SIPEAGRO', numero: 'PR-GO-00123-4', vence: d(410) },
    { id: 'dc3', tipo: 'Seguro de responsabilidade civil', numero: 'Apólice RC 77-0412 · cobertura R$ 1.000.000,00', vence: d(236) },
    { id: 'dc4', tipo: 'ART do responsável técnico', numero: 'ART nº 2026-0318', vence: d(120) },
  ];
  db.pessoas = [
    { id: 'p1', nome: 'Rafael Souza', funcao: 'piloto', caar: 'CAAR nº 0412', vence: d(300), tel: '(64) 99999-0101' },
    { id: 'p2', nome: 'Lucas Prado', funcao: 'piloto', caar: 'CAAR nº 0587', vence: d(48), tel: '(64) 99999-0102', obs: 'renovação já pedida' },
    { id: 'p3', nome: 'Eng. Agr. Marcelo Ribeiro Alves', funcao: 'agronomo', caar: 'CREA-GO 123456/D-GO', vence: '', tel: '(64) 99999-0103' },
    { id: 'p4', nome: 'Bruna Teixeira', funcao: 'escritorio', caar: '', vence: '', tel: '(64) 99999-0104' },
    { id: 'p5', nome: 'Diego Martins', funcao: 'piloto', caar: 'CAAR nº 0633', vence: d(210), tel: '(64) 99999-0105' },
  ];
  db.drones = [
    { id: 'dr1', nome: 'T50-01', modelo: 'DJI Agras T50', sisant: 'PR-123456789', tanque: 40, baterias: 4, ciclos: 312 },
    { id: 'dr2', nome: 'T50-02', modelo: 'DJI Agras T50', sisant: 'PR-123456790', tanque: 40, baterias: 4, ciclos: 288 },
    { id: 'dr3', nome: 'T100-01', modelo: 'DJI Agras T100', sisant: 'PR-123456791', tanque: 75, baterias: 3, ciclos: 97 },
  ];
  db.produtos = [
    { id: 'pr1', nome: 'Tebuzol 200', ingrediente: 'tebuconazol', tipo: 'fungicida', registro: 'MAPA nº 00000', abelhas: false },
    { id: 'pr2', nome: 'Glifosato 480', ingrediente: 'glifosato', tipo: 'herbicida', registro: 'MAPA nº 00001', abelhas: false },
    { id: 'pr3', nome: 'Imida 200 SC', ingrediente: 'imidacloprido', tipo: 'inseticida', registro: 'MAPA nº 00002', abelhas: true },
    { id: 'pr4', nome: 'Azox Pro', ingrediente: 'azoxistrobina + ciproconazol', tipo: 'fungicida', registro: 'MAPA nº 00003', abelhas: false },
  ];
  db.clientes = [
    { id: 'c1', nome: 'Agropecuária Santa Helena', doc: '98.765.432/0001-10', contato: 'Carlos Henrique Mendes, gerente', tel: '(64) 99999-1111' },
    { id: 'c2', nome: 'Fazenda Boa Vista', doc: '123.456.789-00', contato: 'João Batista Rocha', tel: '(64) 99999-2222' },
    { id: 'c3', nome: 'Fazenda Córrego Fundo', doc: '234.567.890-11', contato: 'Helena Moraes', tel: '(64) 99999-3333' },
    { id: 'c4', nome: 'Sítio Ipê', doc: '345.678.901-22', contato: 'Antônio Ferreira', tel: '(64) 99999-4444' },
    { id: 'c5', nome: 'Fazenda Lagoa Seca', doc: '456.789.012-33', contato: 'Márcio Teles', tel: '(64) 99999-5555' },
    { id: 'c6', nome: 'Fazenda São José', doc: '567.890.123-44', contato: 'Paulo Henrique Lima', tel: '(64) 99999-6666' },
    { id: 'c7', nome: 'Fazenda Três Barras', doc: '678.901.234-55', contato: 'Rita Campos', tel: '(64) 99999-7777' },
  ];

  // Santa Helena (zona rural de Catalão-GO, chapada ao norte da cidade): centro do talhão T07
  const sh = [-17.9924, -47.7981];
  const t07 = REAL.t7, t08 = REAL.t8, t09 = REAL.t9, t10 = REAL.t10, perSH = LUGARES.perSH;
  db.fazendas = [
    { id: 'f1', clienteId: 'c1', nome: 'Fazenda Santa Helena', municipio: 'Catalão', uf: 'GO', car: 'GO-5205109-1A2B3C4D5E6F7A8B9C0D1E2F3A4B5C6D', perimetro: perSH, origem: 'car',
      sensiveis: [
        { id: 's1', tipo: 'mata', nome: 'Mata / APP', pol: LUGARES.mata },
        { id: 's2', tipo: 'agua', nome: 'Córrego do Retiro', linha: LUGARES.corrego },
        { id: 's3', tipo: 'casa', nome: 'Sede', ponto: LUGARES.sede },
        { id: 's4', tipo: 'apiario', nome: 'Apiário do Sr. Ademir (vizinho)', ponto: LUGARES.apiario },
      ],
      vizinhos: [
        { id: 'v1', nome: 'Ademir Costa (apiário)', tel: '(64) 99999-8181', tipo: 'apiario', obs: '42 caixas a ~1,1 km do T07' },
        { id: 'v2', nome: 'Horta Orgânica Bom Retiro', tel: '(64) 99999-8282', tipo: 'organico', obs: 'certificação orgânica' },
        { id: 'v3', nome: 'Fazenda Retiro (vizinha ao norte)', tel: '(64) 99999-8383', tipo: 'lavoura', obs: '' },
      ] },
  ];
  db.talhoes = [
    { id: 't7', fazendaId: 'f1', nome: 'T07', cultura: 'Soja', pol: t07, origem: 'kml' },
    { id: 't8', fazendaId: 'f1', nome: 'T08', cultura: 'Soja', pol: t08, origem: 'kml' },
    { id: 't9', fazendaId: 'f1', nome: 'T09', cultura: 'Soja', pol: t09, origem: 'voo' },
    { id: 't10', fazendaId: 'f1', nome: 'T10', cultura: 'Soja', pol: t10, origem: 'desenho' },
  ];
  // as outras fazendas, mais simples
  const outras = [
    ['f2', 'c2', 'Fazenda Boa Vista', 'Catalão', [-17.9160, -47.7905], [['t3', 'T03', 'Milho', 112.0], ['t4', 'T04', 'Milho', 98.5]]],
    ['f3', 'c3', 'Fazenda Córrego Fundo', 'Catalão', [-17.9850, -47.7650], [['t11', 'T11', 'Cana', 151.4], ['t12', 'T12', 'Cana', 140.0]]],
    ['f4', 'c4', 'Sítio Ipê', 'Catalão', [-17.9300, -47.8100], [['t1', 'T01', 'Café', 48.0], ['t2', 'T02', 'Café', 47.0]]],
    ['f5', 'c5', 'Fazenda Lagoa Seca', 'Catalão', [-17.8800, -47.8500], [['t5', 'T05', 'Soja', 150.0], ['t6', 'T06', 'Soja', 150.0]]],
    ['f6', 'c6', 'Fazenda São José', 'Catalão', [-17.8742, -47.8345], [['t13', 'T01', 'Soja', 175.0], ['t14', 'T02', 'Soja', 175.0]]],
    ['f7', 'c7', 'Fazenda Três Barras', 'Catalão', [-17.8600, -47.8000], [['t15', 'T01', 'Feijão', 220.0]]],
  ];
  outras.forEach(([fid, cid, nome, mun, ref, ts]) => {
    db.fazendas.push({ id: fid, clienteId: cid, nome, municipio: mun, uf: 'GO', car: '', perimetro: [], origem: 'kml', sensiveis: [], vizinhos: [] });
    ts.forEach(([tid, tn, cult, ha], i) => db.talhoes.push({ id: tid, fazendaId: fid, nome: tn, cultura: cult, origem: 'kml',
      pol: REAL[tid] }));
  });

  db.receitas = [
    { id: 'r147', numero: '0147', emitida: d(-1), agronomoId: 'p3', clienteId: 'c1', talhaoIds: ['t7', 't8', 't9', 't10'], produtoId: 'pr1', dose: 0.5, calda: 10, alvo: 'ferrugem-asiática (Phakopsora)', cultura: 'Soja', estadio: 'R1', gota: 'média 200 µm', reentradaH: 24, carenciaD: 30, modalidade: 'aplicação aérea por drone' },
    { id: 'r148', numero: '0148', emitida: d(-2), agronomoId: 'p3', clienteId: 'c2', talhaoIds: ['t3', 't4'], produtoId: 'pr4', dose: 0.3, calda: 12, alvo: 'cercosporiose', cultura: 'Milho', estadio: 'V12', gota: 'média 200 µm', reentradaH: 24, carenciaD: 30, modalidade: 'aplicação aérea por drone' },
    { id: 'r149', numero: '0149', emitida: d(0), agronomoId: 'p3', clienteId: 'c3', talhaoIds: ['t11', 't12'], produtoId: 'pr2', dose: 2.0, calda: 15, alvo: 'plantas daninhas', cultura: 'Cana', estadio: 'soqueira', gota: 'grossa 350 µm', reentradaH: 24, carenciaD: 0, modalidade: 'aplicação aérea por drone' },
  ];
  db.seq = { ct: 23, rec: 150, ap: 1, orc: 4 };

  db.contratos = [
    { id: 'ct14', numero: 'CT-2026-014', clienteId: 'c1', fazendaId: 'f1', talhaoIds: ['t7', 't8', 't9', 't10'], cultura: 'Soja', areaHa: 1200, precoHa: 90, status: 'andamento', assinado: { em: d(-23), por: 'Carlos Henrique Mendes (procurador) e Cerrado Alto Drones', via: 'gov.br' }, clausulas: { ventoMax: 12, deltaMax: 8, pagamentoDias: 15, produto: 'por conta do contratante', paradaSemCusto: true }, recebimentos: [], criado: d(-30), proxima: 'T09 e T10 em ' + d(5).split('-').reverse().slice(0, 2).join('/') },
    { id: 'ct17', numero: 'CT-2026-017', clienteId: 'c2', fazendaId: 'f2', talhaoIds: ['t3', 't4'], cultura: 'Milho', areaHa: 480, precoHa: 90, status: 'andamento', assinado: { em: d(-12), por: 'João Batista Rocha e Cerrado Alto Drones', via: 'gov.br' }, clausulas: { ventoMax: 12, deltaMax: 8, pagamentoDias: 15, produto: 'por conta do contratante', paradaSemCusto: true }, recebimentos: [], criado: d(-15) },
    { id: 'ct19', numero: 'CT-2026-019', clienteId: 'c3', fazendaId: 'f3', talhaoIds: ['t11', 't12'], cultura: 'Cana', areaHa: 600, precoHa: 85, status: 'assinado', assinado: { em: d(-3), por: 'Helena Moraes e Cerrado Alto Drones', via: 'gov.br' }, clausulas: { ventoMax: 12, deltaMax: 8, pagamentoDias: 15, produto: 'por conta do contratante', paradaSemCusto: true }, recebimentos: [], criado: d(-8) },
    { id: 'ct20', numero: 'CT-2026-020', clienteId: 'c4', fazendaId: 'f4', talhaoIds: ['t1', 't2'], cultura: 'Café', areaHa: 95, precoHa: 110, status: 'concluido', assinado: { em: d(-40), por: 'Antônio Ferreira e Cerrado Alto Drones', via: 'gov.br' }, clausulas: { ventoMax: 12, deltaMax: 8, pagamentoDias: 15, produto: 'por conta do contratante', paradaSemCusto: true }, recebimentos: [], vence: d(11), criado: d(-45) },
    { id: 'ct9', numero: 'CT-2026-009', clienteId: 'c5', fazendaId: 'f5', talhaoIds: ['t5', 't6'], cultura: 'Soja', areaHa: 300, precoHa: 90, status: 'encerrado', assinado: { em: d(-70), por: 'Márcio Teles e Cerrado Alto Drones', via: 'gov.br' }, clausulas: { ventoMax: 12, deltaMax: 8, pagamentoDias: 15, produto: 'por conta do contratante', paradaSemCusto: true }, recebimentos: [], criado: d(-75) },
    { id: 'ct21', numero: 'CT-2026-021', clienteId: 'c6', fazendaId: 'f6', talhaoIds: ['t13', 't14'], cultura: 'Soja', areaHa: 350, precoHa: 92, status: 'aguardando', enviado: d(-3), limite: d(7), clausulas: { ventoMax: 12, deltaMax: 8, pagamentoDias: 15, produto: 'por conta do contratante', paradaSemCusto: true }, recebimentos: [], criado: d(-4) },
    { id: 'ct22', numero: 'CT-2026-022', clienteId: 'c7', fazendaId: 'f7', talhaoIds: ['t15'], cultura: 'Feijão', areaHa: 220, precoHa: 95, status: 'proposta', clausulas: { ventoMax: 12, deltaMax: 8, pagamentoDias: 15, produto: 'por conta do contratante', paradaSemCusto: true }, recebimentos: [], criado: d(-1) },
  ];

  // ----- aplicações
  const ap = [];
  const tal = (id) => db.talhoes.find((t) => t.id === id);
  // hoje: Santa Helena T07 concluída por dois drones, com pausa por vento das 15:10 às 15:22
  const ha7 = areaHa(t07), linhas7 = faixasDemo(t07, 7, 18);
  const meio = Math.floor(linhas7.length / 4) * 2;
  ap.push({ id: 'a1', contratoId: 'ct14', talhaoId: 't7', receitaId: 'r147', dia: H, status: 'concluida', ini: '14:03', fim: '16:27',
    voos: [
      { id: 'v1', droneId: 'dr1', pilotoId: 'p1', ini: '14:03', fim: '16:27', minutos: 56, linha: linhas7.slice(0, meio), largura: 7, caldaL: Math.round(ha7 * 5.14), origem: 'kml', arquivo: 'T50-01_' + H + '.kml' },
      { id: 'v2', droneId: 'dr2', pilotoId: 'p2', ini: '14:05', fim: '16:20', minutos: 52, linha: linhas7.slice(meio), largura: 7, caldaL: Math.round(ha7 * 4.86), origem: 'kml', arquivo: 'T50-02_' + H + '.kml' },
    ],
    clima: climaSerie('14:03', '16:27', [15 * 60 + 10, 15 * 60 + 22]), pausas: [{ ini: '15:10', fim: '15:22', motivo: 'rajada de 14 km/h (limite 12 km/h)' }],
    produtoL: +(ha7 * 0.5).toFixed(1), avisos: [{ vizinhoId: 'v1', em: diaMais(H, -1) + 'T18:02', via: 'WhatsApp' }, { vizinhoId: 'v2', em: diaMais(H, -1) + 'T18:03', via: 'WhatsApp' }, { vizinhoId: 'v3', em: diaMais(H, -1) + 'T18:03', via: 'WhatsApp' }],
    aceite: { nome: 'Carlos Henrique Mendes, gerente', em: H + 'T17:12', via: 'código por SMS ao (64) 9••••-1111', codigo: '' },
    cobranca: { valor: Math.round(ha7 * 90), nf: 'NFS-e nº 0231', vence: d(15), pago: false }, correcoes: [], lacrar: true });
  // em andamento: Boa Vista T03 (48%), com o T100-01 sem sinal
  const t3 = tal('t3'), l3 = faixasDemo(t3.pol, 9, -10);
  ap.push({ id: 'a2', contratoId: 'ct17', talhaoId: 't3', receitaId: 'r148', dia: H, status: 'andamento', ini: '15:40', fim: '',
    voos: [{ id: 'v3', droneId: 'dr3', pilotoId: 'p5', ini: '15:40', fim: '', minutos: 61, linha: l3.slice(0, Math.floor(l3.length * 0.48 / 2) * 2), largura: 9, caldaL: Math.round(areaHa(t3.pol) * 0.48 * 12.1), origem: 'kml', arquivo: 'T100-01_parcial.kml' }],
    clima: climaSerie('15:40', '16:40'), pausas: [], semSinalMin: 18, avisos: [], correcoes: [] });
  // amanhã e depois
  ap.push({ id: 'a3', contratoId: 'ct19', talhaoId: 't11', receitaId: 'r149', dia: d(1), status: 'agendada', ini: '06:00', fim: '', voos: [], clima: [], pausas: [], equipe: ['p1', 'p2'], drones: ['dr1', 'dr2'], avisos: [], correcoes: [] });
  ap.push({ id: 'a4', contratoId: 'ct14', talhaoId: 't9', receitaId: 'r147', dia: d(5), status: 'agendada', ini: '06:30', fim: '', voos: [], clima: [], pausas: [], equipe: ['p1'], drones: ['dr1'], avisos: [], correcoes: [] });
  ap.push({ id: 'a5', contratoId: 'ct14', talhaoId: 't10', receitaId: 'r147', dia: d(5), status: 'agendada', ini: '09:00', fim: '', voos: [], clima: [], pausas: [], equipe: ['p2'], drones: ['dr2'], avisos: [], correcoes: [] });
  // histórico: aplicações já concluídas (para o MAPA do mês passado e o financeiro)
  const hist = [['t8', 'ct14', 'r147', -9], ['t5', 'ct9', 'r147', -26], ['t6', 'ct9', 'r147', -25], ['t1', 'ct20', 'r148', -6], ['t2', 'ct20', 'r148', -6], ['t8', 'ct14', 'r147', -33], ['t9', 'ct14', 'r147', -32], ['t10', 'ct14', 'r147', -31]].map((h) => [...h, haDe(tal(h[0]).pol)]);
  hist.forEach(([tid, cid, rid, dd, ha], i) => {
    const pil = i % 2 ? 'p2' : 'p1', dr = i % 2 ? 'dr2' : 'dr1', calda = Math.round(ha * 10 * (1 + (i % 3) * 0.01));
    ap.push({ id: 'h' + i, contratoId: cid, talhaoId: tid, receitaId: rid, dia: d(dd), status: 'concluida', ini: '07:10', fim: '10:40',
      voos: [{ id: 'hv' + i, droneId: dr, pilotoId: pil, ini: '07:10', fim: '10:40', minutos: Math.round(ha / 1.4), linha: [], largura: 7, caldaL: calda, areaHa: ha, origem: 'manual' }],
      clima: climaSerie('07:10', '10:40'), pausas: [], produtoL: +(ha * 0.5).toFixed(1), avisos: [], correcoes: [], lacrar: true,
      aceite: { nome: 'contratante', em: d(dd) + 'T11:30', via: 'link' },
      cobranca: { valor: 0, nf: 'NFS-e nº 0' + (200 + i), vence: d(dd + 15), pago: dd + 15 < 0, pagoEm: dd + 15 < 0 ? d(dd + 14) : '' } });
  });
  // um registro de mês passado sem altura de voo e um sem coordenada final, para o MAPA mostrar o que falta
  ap.find((a) => a.id === 'h5').faltando = ['altura de voo'];
  ap.find((a) => a.id === 'h6').faltando = ['coordenada final'];
  db.aplicacoes = ap;
  // área contratada = soma dos talhões reais (soja da Santa Helena, milho e cana com duas passadas)
  const passadas = { ct14: 2, ct17: 1.5, ct19: 2 };
  db.contratos.forEach((c) => { c.areaHa = Math.round(c.talhaoIds.reduce((s, id) => s + areaHa(tal(id).pol), 0) * (passadas[c.id] || 1)); });
  db.orcamentos = [{ id: 'o3', numero: 'ORC-0003', cliente: 'Fazenda Três Barras', tel: '(64) 99999-7777', areaHa: Math.round(areaHa(REAL.t15)), precoHa: 95, km: 64, criado: d(-1), status: 'enviado' }];
  db.log = [];
  return db;
}

export { hoje, centro };
