// Hersa · motor de regras (F6): antes de ir a campo, o sistema diz o que TRAVA e o que só AVISA, por quê, como resolver
// e qual tela abrir. A decisão de aplicar é do RT/piloto: uma trava pode ser liberada com justificativa escrita, e a
// liberação entra no lacre da aplicação (lacre.js -> propriosV3 -> liberacoes).
// Sem DOM: roda no navegador e no Node (testes).
//
// API
//   avaliar(ctx) -> { pode, itens[], travas[], avisos[] }
//     ctx = { db, aplicacao?  (ou ordem?), receitaId?, talhaoId?, pilotoIds?, droneIds?, clima?, dose?, hoje?, extras? }
//       aplicacao/ordem  o alvo (a aplicação agendada ou a OS). Dele saem receita, talhão, equipe, drones e liberações.
//       clima            leitura do momento { vento, rajada, dir, temp, ur, dt?, chuva?, origem: 'previsao'|'reanalise'|'aparelho'|'estacao' }
//       dose             { difProd, difCalda } em % (nucleo.conferenciaDose) para o aviso de dose fora da receita
//       hoje             'AAAA-MM-DD' no fuso da fazenda (padrão: hoje no fuso da aplicação)
//       extras           { frota, sensiveis } módulos opcionais (P8 e P10); sem eles vale a regra própria daqui
//     item = { id, regra, nivel: 'bloqueia'|'avisa', texto, porque, comoResolver, rota, botao, liberavel, liberado }
//   liberar(alvo, item, { motivo, por, em }) grava a liberação em alvo.liberacoes (exige justificativa).
//   REGRAS                  catálogo das regras (para a tela de ajuda e para os testes).
//   carregarExtras()        tenta carregar frota.js (P8) e sensiveis.js (P10); sem eles, segue sem erro.
//   htmlItens(itens, o)     faixas prontas (classes .mp-aviso-*) com o botão que leva à tela que resolve.
import { docDe, fusoDaAplicacao, LIMITES_PADRAO } from './modelo.js';
import { hoje as hojeEm, diasEntre } from './tempo.js';
import { deltaT, distanciaAte, centro, projetor, rumo } from './geo.js';
import { itensDaReceita } from './calda.js';

export const MOTIVO_MIN = 10; // caracteres mínimos da justificativa

// ---------------------------------------------------------------- catálogo
// texto e porque podem ser função dos dados (d) do item. rota: tela que resolve. liberavel: o RT/piloto pode liberar.
export const REGRAS = {
  'sem-receita': { nivel: 'bloqueia', liberavel: false, rota: 'receitas', botao: 'Abrir receitas',
    texto: (d) => (d.naoAgro ? `Sem receita agronômica${d.produto ? ` (${d.produto})` : ''}` : 'Sem receita agronômica'),
    porque: (d) => (d.naoAgro ? 'Para fertilizante, inoculante, corretivo e semeadura a Portaria não pede receita de agrônomo. Confira a dose na bula ou com o responsável.' : 'A lei dos agrotóxicos (Lei 14.785/2023) exige receita de agrônomo para cada aplicação. Sem ela a OS não vai a campo.'),
    como: (d) => (d.naoAgro ? 'Receita não é exigida para este produto (não é agrotóxico). Confira a dose na bula ou com o responsável e siga.' : 'Cadastre a receita do talhão em Receitas e escolha a receita na OS ou na agenda. Se o produto na verdade não é agrotóxico (fertilizante, inoculante, corretivo, semeadura), escolha o produto na OS ou na agenda.') },
  'receita-sem-produto': { nivel: 'bloqueia', liberavel: false, rota: 'receitas', botao: 'Completar receita',
    texto: (d) => `Receita nº ${d.numero} sem produto ou sem dose`,
    porque: () => 'Sem produto e dose não há como preparar a calda nem conferir o que foi aplicado.',
    como: () => 'Abra a receita e informe cada produto com a dose por hectare (da receita ou da bula).' },
  'receita-sem-rt': { nivel: 'bloqueia', liberavel: true, rota: 'receitas', botao: 'Abrir receita',
    texto: (d) => `Receita nº ${d.numero} sem responsável técnico`,
    porque: () => 'A receita só vale assinada por engenheiro agrônomo (ou florestal) com registro no CREA.',
    como: () => 'Escolha o agrônomo da receita. Se ele ainda não está cadastrado, cadastre em Equipe.' },
  'receita-vencida': { nivel: 'bloqueia', liberavel: true, rota: 'receitas', botao: 'Abrir receita',
    texto: (d) => `Receita nº ${d.numero} venceu em ${dataBr(d.vence)}`,
    porque: () => 'Passada a validade que o agrônomo deu, a recomendação pode não valer mais para a lavoura (estádio, praga, clima).',
    como: () => 'Peça ao agrônomo uma receita nova ou a confirmação da validade, e troque na OS.' },
  'receita-outro-talhao': { nivel: 'bloqueia', liberavel: true, rota: 'receitas', botao: 'Abrir receita',
    texto: (d) => `A receita nº ${d.numero} não cita o talhão ${d.talhao}`,
    porque: () => 'A receita vale para as áreas que o agrônomo listou. Aplicar em outro talhão é aplicar sem receita.',
    como: () => 'Use a receita certa deste talhão ou peça ao agrônomo para incluir o talhão na receita.' },
  'receita-outra-cultura': { nivel: 'avisa', liberavel: true, rota: 'receitas', botao: 'Abrir receita',
    texto: (d) => `Receita para ${d.receita}, talhão com ${d.talhao}`,
    porque: () => 'A cultura da receita é diferente da cultura cadastrada no talhão.',
    como: () => 'Confira com o agrônomo. Se o cadastro do talhão está velho, corrija a cultura em Fazendas.' },
  'caar-vencido': { nivel: 'bloqueia', liberavel: true, rota: 'documentos', botao: 'Ver documentos',
    texto: (d) => (d.falta ? `${d.nome} sem CAAR cadastrado` : `CAAR de ${d.nome} venceu em ${dataBr(d.vence)}`),
    porque: () => 'Piloto de aplicação aérea precisa do Certificado de Aplicador Aeroagrícola Remoto (CAAR) em dia (Portaria MAPA 298/2021).',
    como: (d) => `Troque o piloto da OS ou atualize o CAAR de ${d.nome} em Documentos.` },
  'caar-vencendo': { nivel: 'avisa', liberavel: false, rota: 'documentos', botao: 'Ver documentos',
    texto: (d) => `CAAR de ${d.nome} vence em ${d.dias} dia${d.dias === 1 ? '' : 's'}`,
    porque: () => 'Depois do vencimento esse piloto não pode ser escalado.',
    como: () => 'Comece a renovação agora.' },
  'registro-mapa-vencido': { nivel: 'bloqueia', liberavel: true, rota: 'documentos', botao: 'Ver documentos',
    texto: (d) => `Registro da empresa no MAPA venceu em ${dataBr(d.vence)}`,
    porque: () => 'Prestador de serviço de aplicação aérea precisa do registro no MAPA válido para operar.',
    como: () => 'Renove o registro e atualize a validade em Documentos.' },
  'registro-mapa-falta': { nivel: 'avisa', liberavel: false, rota: 'documentos', botao: 'Ver documentos',
    texto: () => 'Registro da empresa no MAPA não cadastrado',
    porque: () => 'O relatório da aplicação e o relatório mensal pedem o número do registro.',
    como: () => 'Cadastre o número e a validade em Documentos.' },
  'reta-vencido': { nivel: 'bloqueia', liberavel: true, rota: 'frota', botao: 'Abrir frota',
    texto: (d) => `Seguro RETA do ${d.nome} venceu em ${dataBr(d.vence)}`,
    porque: () => 'Drone de uso comercial voa com o seguro RETA em dia (exigência da ANAC).',
    como: (d) => `Troque o drone da OS ou renove o seguro do ${d.nome} em Frota.` },
  'reta-vencendo': { nivel: 'avisa', liberavel: false, rota: 'frota', botao: 'Abrir frota',
    texto: (d) => `Seguro RETA do ${d.nome} vence em ${d.dias} dia${d.dias === 1 ? '' : 's'}`,
    porque: () => 'Depois que vencer, o drone não deve voar.', como: () => 'Renove antes da data.' },
  'sisant-falta': { nivel: 'avisa', liberavel: false, rota: 'frota', botao: 'Abrir frota',
    texto: (d) => (d.vence ? `SISANT do ${d.nome} venceu em ${dataBr(d.vence)}` : `${d.nome} sem número SISANT`),
    porque: () => 'O cadastro do drone na ANAC (SISANT) aparece no relatório da aplicação.',
    como: (d) => `Informe o SISANT do ${d.nome} em Frota.` },
  'drone-manutencao': { nivel: 'bloqueia', liberavel: true, rota: 'frota', botao: 'Abrir frota',
    texto: (d) => `${d.nome} está em manutenção`,
    porque: (d) => (d.motivo ? `Marcado em manutenção: ${d.motivo}.` : 'O drone foi marcado em manutenção e não foi liberado.'),
    como: (d) => `Escolha outro drone ou dê baixa na manutenção do ${d.nome} em Frota.` },
  'drone-baixado': { nivel: 'bloqueia', liberavel: false, rota: 'frota', botao: 'Abrir frota',
    texto: (d) => `${d.nome} está baixado (fora de uso)`,
    porque: () => 'Drone baixado saiu da frota e não pode ser escalado.',
    como: (d) => `Escolha outro drone ou reative o ${d.nome} em Frota.` },
  'sem-clima': { nivel: 'avisa', liberavel: false, rota: '', botao: '',
    texto: () => 'Sem leitura de clima agora',
    porque: () => 'Sem sinal ou sem estação, o sistema não tem vento nem Delta T para conferir.',
    como: () => 'Meça com o anemômetro e anote, ou espere o sinal para buscar a previsão.' },
  'vento-alto': { nivel: 'bloqueia', liberavel: true, rota: 'config', botao: 'Ver limites',
    texto: (d) => `Vento de ${n1(d.valor)} km/h (limite ${n1(d.limite)})${d.fonte}`,
    porque: () => 'Vento acima do limite leva a gota para fora do talhão (deriva).',
    como: () => 'Espere o vento baixar. A agenda mostra as próximas janelas boas.' },
  'rajada-alta': { nivel: 'avisa', liberavel: false, rota: 'config', botao: 'Ver limites',
    texto: (d) => `Rajada de ${n1(d.valor)} km/h${d.fonte}`,
    porque: () => 'Rajada forte desvia a faixa mesmo com o vento médio dentro do limite.',
    como: () => 'Acompanhe o anemômetro; se repetir, pause.' },
  'vento-baixo': { nivel: 'avisa', liberavel: false, rota: 'config', botao: 'Ver limites',
    texto: (d) => `Vento de ${n1(d.valor)} km/h, abaixo de ${n1(d.limite)}${d.fonte}`,
    porque: () => 'Ar parado pode ser inversão térmica: a gota fina fica suspensa e anda longe.',
    como: () => 'Espere o vento firmar, comum logo depois do nascer do sol.' },
  'delta-t-alto': { nivel: 'bloqueia', liberavel: true, rota: 'config', botao: 'Ver limites',
    texto: (d) => `Delta T ${n1(d.valor)} °C (acima de ${n1(d.limite)})${d.fonte}`,
    porque: () => 'Ar quente e seco: a gota evapora antes de chegar na folha.',
    como: () => 'Espere a temperatura cair ou a umidade subir, ou use gota mais grossa se a receita permitir.' },
  'delta-t-baixo': { nivel: 'bloqueia', liberavel: true, rota: 'config', botao: 'Ver limites',
    texto: (d) => `Delta T ${n1(d.valor)} °C (abaixo de ${n1(d.limite)})${d.fonte}`,
    porque: () => 'Ar muito úmido e frio: risco de escorrimento e de inversão térmica.',
    como: () => 'Espere o Delta T subir para a faixa boa.' },
  'temperatura-alta': { nivel: 'avisa', liberavel: false, rota: 'config', botao: 'Ver limites',
    texto: (d) => `Temperatura de ${n1(d.valor)} °C (limite ${n1(d.limite)})${d.fonte}`,
    porque: () => 'Calor forte aumenta a evaporação da gota.', como: () => 'Prefira o começo da manhã ou o fim da tarde.' },
  'umidade-baixa': { nivel: 'avisa', liberavel: false, rota: 'config', botao: 'Ver limites',
    texto: (d) => `Umidade de ${n0(d.valor)}% (mínimo ${n0(d.limite)}%)${d.fonte}`,
    porque: () => 'Ar seco aumenta a evaporação da gota.', como: () => 'Espere a umidade subir.' },
  'chuva': { nivel: 'bloqueia', liberavel: true, rota: '', botao: '',
    texto: (d) => `Chuva agora${d.fonte}`,
    porque: () => 'A chuva lava o produto da folha.', como: () => 'Espere parar e confira o intervalo sem chuva da bula.' },
  'dose-fora': { nivel: 'avisa', liberavel: false, rota: '', botao: '',
    texto: (d) => `${d.oque} ${d.dif > 0 ? 'acima' : 'abaixo'} da receita (${d.dif > 0 ? '+' : ''}${n0(d.dif)}%)`,
    porque: (d) => `A diferença passa da tolerância de ${n0(d.tol)}%.`,
    como: () => 'Confira a vazão, a largura de faixa e a calda do tanque antes do próximo voo.' },
  'faixa-sem-limite': { nivel: 'avisa', liberavel: false, rota: 'config', botao: 'Definir faixas',
    texto: (d) => `${d.qtd} área${d.qtd === 1 ? '' : 's'} sensíve${d.qtd === 1 ? 'l' : 'is'} sem distância de segurança definida`,
    porque: () => 'Sem a distância de cada tipo (casa, escola, apiário, água, mata), o sistema não confere a faixa.',
    como: () => 'Defina as faixas em Configurações, conforme a bula, a lei estadual e o contrato.' },
  'sensivel-na-faixa': { nivel: 'avisa', liberavel: true, rota: 'fazendas', botao: 'Ver mapa',
    texto: (d) => `${d.nome} a ${n0(d.dist)} m do talhão (faixa de ${n0(d.faixa)} m)${d.vento ? `, com vento ${d.vento}` : ''}`,
    porque: (d) => (d.vento ? 'A área sensível está dentro da faixa de segurança e o vento sopra na direção dela.' : 'A área sensível está dentro da faixa de segurança.'),
    como: () => 'Não aplique na borda do lado da área: deixe a faixa sem aplicar ou espere o vento virar.' },
  'apiario-produto-toxico': { nivel: 'bloqueia', liberavel: true, rota: 'fazendas', botao: 'Ver vizinhos',
    texto: (d) => `Apiário "${d.nome}" na faixa, com ${d.produto} (tóxico para abelhas)${d.vento ? ` e vento ${d.vento}` : ''}`,
    porque: () => 'Produto tóxico para abelhas perto do apiário, com o vento levando a calda para lá.',
    como: () => 'Avise o apicultor para fechar as caixas, aplique fora do horário de voo das abelhas ou espere o vento virar.' },
};

// ---------------------------------------------------------------- ajudas
const n0 = (v) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(v || 0);
const n1 = (v) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v || 0);
const dataBr = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const lista = (x) => (Array.isArray(x) ? x : []);
const acha = (db, k, id) => lista(db && db[k]).find((x) => x && x.id === id);
const ehNum = (x) => x !== null && x !== '' && x !== undefined && isFinite(+x);
const limiteDe = (db, k) => { const l = db && db.cfg && db.cfg.limites; return l && ehNum(l[k]) ? +l[k] : LIMITES_PADRAO[k]; };
const ORIGEM = { previsao: ' (previsão)', reanalise: ' (reanálise)', aparelho: ' (anemômetro)', estacao: ' (estação)' };

// extras opcionais (P8 frota.js, P10 sensiveis.js). O nome vai numa variável para a ferramenta do sw.js não exigir o arquivo.
const EXTRAS = {};
export async function carregarExtras() {
  for (const [k, arq] of [['frota', './frota.js'], ['sensiveis', './sensiveis.js']]) {
    if (k in EXTRAS) continue;
    try { EXTRAS[k] = await import(new URL(arq, import.meta.url).href); } catch (e) { EXTRAS[k] = null; }
  }
  return EXTRAS;
}

// drone em manutenção ou baixado: frota.js do P8 (podeEscalar) quando existir; senão o status do próprio drone
function manutencaoDe(db, d, frota) {
  if (frota && typeof frota.podeEscalar === 'function') {
    try {
      const p = frota.podeEscalar(db, d.id);
      if (p && !p.ok && p.bloqueio === 'baixado') return { baixado: true, motivo: '' };
      if (p && !p.ok && p.bloqueio !== 'manutencao') return null;
      if (p && p.ok) return null;
    } catch (e) { /* cai na regra própria */ }
  }
  if (frota && typeof frota.emManutencao === 'function') {
    try { const r = frota.emManutencao(d, db); if (r && typeof r === 'object') return r.em === false ? null : { motivo: r.motivo || '' }; return r ? { motivo: '' } : null; } catch (e) { /* regra própria */ }
  }
  if (d.status === 'baixado') return { baixado: true, motivo: '' };
  if (d.status === 'manutencao') {
    const m = lista(db.manutencoes).filter((x) => x && x.droneId === d.id && !x.fim && !x.baixa).pop();
    return { motivo: (m && (m.motivo || m.descricao)) || '' };
  }
  return null;
}

// documento vencido ou vencendo (docDe aceita o formato antigo e o novo)
function estadoDoc(x, tipo, hoje, avisoDias) {
  const d = docDe(x, tipo);
  if (!d.numero) return { estado: 'falta', ...d };
  if (!d.vence) return { estado: 'ok', ...d };
  const dias = diasEntre(hoje, d.vence);
  return { estado: dias < 0 ? 'vencido' : dias <= avisoDias ? 'vence' : 'ok', dias, ...d };
}

// direção para onde o vento sopra (o "dir" meteorológico é de onde vem) e rumo do talhão até a área
const rumoGraus = (de, para) => { const pr = projetor(de), p = pr.m(para); return ((Math.atan2(p[0], p[1]) * 180 / Math.PI) + 360) % 360; };
const difAng = (a, b) => { const x = Math.abs(((a - b) % 360) + 360) % 360; return x > 180 ? 360 - x : x; };
export function ventoNaDirecao(dirVento, polTalhao, alvo, abertura = 45) {
  if (!ehNum(dirVento) || !polTalhao || polTalhao.length < 3 || !alvo) return false;
  const c = centro(polTalhao), p = Array.isArray(alvo[0]) ? centro(alvo) : alvo;
  if (!c || !p) return false;
  return difAng((+dirVento + 180) % 360, rumoGraus(c, p)) <= abertura;
}

// áreas sensíveis na faixa (regra própria; o P10 pode fornecer sensiveis.js com a mesma conta e mais camadas)
function sensiveisNaFaixa(db, t, f, clima, sens) {
  if (!t || !f) return { achadas: [], semLimite: 0 };
  if (sens && typeof sens.riscos === 'function') {
    try {
      const temVento = clima && ehNum(clima.dir) && ehNum(clima.vento) && +clima.vento > 0;
      const rs = sens.riscos(t, temVento ? +clima.dir : null, { db, cfg: db.cfg, sensiveis: lista(f.sensiveis), origemVento: clima && ['aparelho', 'estacao'].includes(clima.origem) ? 'medicao' : 'previsao' });
      if (Array.isArray(rs)) {
        return { semLimite: rs.filter((x) => x.nivel === 'sem-faixa').length,
          achadas: rs.filter((x) => x.nivel === 'alerta' || x.nivel === 'atencao').map((x) => ({ id: x.id, nome: x.nome || x.tipo, tipo: x.tipo, dist: x.d, faixa: x.faixa, aSotavento: x.nivel === 'alerta', dirVento: clima && clima.dir })) };
      }
    } catch (e) { /* regra própria */ }
  }
  const faixas = (db.cfg && db.cfg.faixas) || {}, achadas = []; let semLimite = 0;
  const pol = t.pol || [];
  lista(f.sensiveis).forEach((s) => {
    const forma = s.ponto || s.linha || s.pol; if (!forma) return;
    const lim = ehNum(faixas[s.tipo]) ? +faixas[s.tipo] : ehNum(faixas.outro) ? +faixas.outro : null;
    if (lim == null) { semLimite++; return; }
    const dist = distanciaAte(forma, pol, !!s.pol);
    if (dist > lim) return;
    const aSota = clima && ehNum(clima.dir) && ehNum(clima.vento) && +clima.vento > 0 ? ventoNaDirecao(clima.dir, pol, forma) : false;
    achadas.push({ id: s.id, nome: s.nome || s.tipo, tipo: s.tipo, dist, faixa: lim, aSotavento: aSota, dirVento: clima && clima.dir });
  });
  return { achadas, semLimite };
}

// agrotóxico? (mesma ideia de relatorios.js: fungicida, inseticida, herbicida, acaricida, nematicida, "agrotóxico").
// Sem receita, o produto vem de alvo.produtoId (escolhido ao agendar ou escalar) e a atividade de alvo.atividade.
const RE_AGRO = /fungicid|inseticid|herbicid|acaricid|nematicid|bactericid|formicid|molusquicid|agrot[óo]xic|agrotoxic|defensiv|pesticid|praguicid/i;
const RE_NAO_AGRO = /fertiliz|foliar|nutri|inoculant|corretiv|calc[áa]rio|gesso|semente|semead/i;
export function agrotoxicoSemReceita(db, alvo) {
  const p = acha(db, 'produtos', alvo && alvo.produtoId), ativ = alvo && alvo.atividade;
  const texto = (x) => (RE_AGRO.test(x) ? true : RE_NAO_AGRO.test(x) ? false : null);
  const nome = p ? p.nome : '';
  if (ativ) { const v = texto(String(ativ)); if (v != null) return { agro: v, produto: nome }; }
  if (p) { const v = texto(String(p.tipo || '')); if (v != null) return { agro: v, produto: nome }; }
  return { agro: true, produto: nome };
}

// ---------------------------------------------------------------- avaliação
export function avaliar(ctx) {
  const c = ctx || {}, db = c.db || {}, alvo = c.aplicacao || c.ordem || {};
  const extras = c.extras || EXTRAS;
  const a = c.aplicacao || null;
  const hoje = c.hoje || hojeEm(a ? fusoDaAplicacao(db, a) : (db.empresa && db.empresa.fuso));
  const itens = [];
  const poe = (regra, d, chave) => {
    const R = REGRAS[regra], dd = d || {};
    itens.push({ id: chave ? `${regra}:${chave}` : regra, regra, nivel: R.nivel, texto: R.texto(dd), porque: R.porque(dd), comoResolver: R.como(dd),
      rota: R.rota === 'fazendas' && f ? `fazenda/${f.id}` : R.rota, botao: R.botao, liberavel: R.liberavel, chave: chave || null, dados: dd, liberado: null });
  };

  // ---- receita
  const talhaoId = c.talhaoId || alvo.talhaoId || lista(alvo.talhaoIds)[0] || null;
  const t = acha(db, 'talhoes', talhaoId), f = t && acha(db, 'fazendas', t.fazendaId);
  const rec = acha(db, 'receitas', c.receitaId || alvo.receitaId);
  if (!rec) {
    // só agrotóxico exige receita (Lei 14.785/2023); sem saber o produto nem a atividade, vale a trava
    const ag = agrotoxicoSemReceita(db, alvo);
    poe('sem-receita', { naoAgro: !ag.agro, produto: ag.produto });
    if (!ag.agro) itens[itens.length - 1].nivel = 'avisa'; // fertilizante, inoculante, corretivo, semeadura: só aviso
  } else {
    const num = rec.numero || rec.id;
    const its = itensDaReceita(rec);
    if (!its.length || its.some((x) => !ehNum(x.dose) || +x.dose <= 0 || !x.produtoId)) poe('receita-sem-produto', { numero: num });
    const rt = acha(db, 'pessoas', rec.agronomoId || rec.rtId);
    if (!rt) poe('receita-sem-rt', { numero: num });
    if (rec.validade && diasEntre(hoje, rec.validade) < 0) poe('receita-vencida', { numero: num, vence: rec.validade });
    const talhoesAlvo = talhaoId ? [talhaoId] : [];
    lista(alvo.talhaoIds).forEach((x) => { if (!talhoesAlvo.includes(x)) talhoesAlvo.push(x); });
    if (lista(rec.talhaoIds).length) talhoesAlvo.filter((x) => !rec.talhaoIds.includes(x)).forEach((x) => { const tt = acha(db, 'talhoes', x); poe('receita-outro-talhao', { numero: num, talhao: tt ? tt.nome : x }, x); });
    const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    if (t && t.cultura && rec.cultura && !norm(rec.cultura).startsWith(norm(t.cultura)) && !norm(t.cultura).startsWith(norm(rec.cultura))) poe('receita-outra-cultura', { receita: rec.cultura, talhao: t.cultura });
  }

  // ---- equipe e drones escalados
  const voos = lista(a && a.voos);
  const pilotos = [...new Set([].concat(c.pilotoIds || [], lista(alvo.equipe), lista(alvo.pilotoIds), voos.map((v) => v.pilotoId)).filter(Boolean))];
  const drones = [...new Set([].concat(c.droneIds || [], lista(alvo.drones), lista(alvo.droneIds), voos.map((v) => v.droneId)).filter(Boolean))];
  const avisoDias = limiteDe(db, 'avisoCaarDias');
  pilotos.forEach((id) => {
    const p = acha(db, 'pessoas', id); if (!p) return;
    if (p.funcao && p.funcao !== 'piloto' && p.papel !== 'piloto') return; // auxiliar escalado não precisa de CAAR
    const e = estadoDoc(p, 'caar', hoje, avisoDias);
    if (e.estado === 'falta') poe('caar-vencido', { nome: p.nome, falta: true }, id);
    else if (e.estado === 'vencido') poe('caar-vencido', { nome: p.nome, vence: e.vence }, id);
    else if (e.estado === 'vence') poe('caar-vencendo', { nome: p.nome, dias: e.dias }, id);
  });
  drones.forEach((id) => {
    const d = acha(db, 'drones', id); if (!d) return;
    const m = manutencaoDe(db, d, extras.frota);
    if (m) poe(m.baixado ? 'drone-baixado' : 'drone-manutencao', { nome: d.nome, motivo: m.motivo }, id);
    const reta = estadoDoc(d, 'reta', hoje, avisoDias);
    if (reta.estado === 'vencido') poe('reta-vencido', { nome: d.nome, vence: reta.vence }, id);
    else if (reta.estado === 'vence') poe('reta-vencendo', { nome: d.nome, dias: reta.dias }, id);
    const sis = estadoDoc(d, 'sisant', hoje, avisoDias);
    if (sis.estado === 'falta' || sis.estado === 'vencido') poe('sisant-falta', { nome: d.nome, vence: sis.estado === 'vencido' ? sis.vence : '' }, id);
  });

  // ---- registro da empresa no MAPA
  const regs = lista(db.docs).filter((x) => x && /mapa/i.test(x.tipo || '') && !/sipeagro/i.test(x.tipo || ''));
  if (!regs.length && !(db.empresa && db.empresa.regMapa)) poe('registro-mapa-falta');
  else if (regs.length) {
    const vivo = regs.some((x) => !x.vence || diasEntre(hoje, x.vence) >= 0);
    if (!vivo) poe('registro-mapa-vencido', { vence: regs.map((x) => x.vence).sort().pop() });
  }

  // ---- clima do momento (a origem aparece no texto: previsão nunca vira medição)
  const cl = c.clima;
  if (c.clima !== undefined) {
    if (!cl || !ehNum(cl.vento)) poe('sem-clima');
    else {
      const cfg = db.cfg || {}, fonte = ORIGEM[cl.origem] || '';
      const dt = ehNum(cl.dt) ? +cl.dt : ehNum(cl.temp) && ehNum(cl.ur) ? deltaT(+cl.temp, +cl.ur) : null;
      if (+cl.vento > cfg.ventoMax) poe('vento-alto', { valor: +cl.vento, limite: cfg.ventoMax, fonte });
      else if (+cl.vento < cfg.ventoMin) poe('vento-baixo', { valor: +cl.vento, limite: cfg.ventoMin, fonte });
      if (ehNum(cl.rajada) && +cl.rajada > cfg.ventoMax + limiteDe(db, 'rajadaExtra')) poe('rajada-alta', { valor: +cl.rajada, fonte });
      if (dt != null && dt > cfg.deltaMax) poe('delta-t-alto', { valor: dt, limite: cfg.deltaMax, fonte });
      if (dt != null && dt < cfg.deltaMin) poe('delta-t-baixo', { valor: dt, limite: cfg.deltaMin, fonte });
      if (ehNum(cl.temp) && +cl.temp > cfg.tempMax) poe('temperatura-alta', { valor: +cl.temp, limite: cfg.tempMax, fonte });
      if (ehNum(cl.ur) && +cl.ur < cfg.umidMin) poe('umidade-baixa', { valor: +cl.ur, limite: cfg.umidMin, fonte });
      if (cl.chuva) poe('chuva', { fonte });
    }
  }

  // ---- dose medida contra a receita
  if (c.dose) {
    const tol = limiteDe(db, 'toleranciaDose');
    if (ehNum(c.dose.difCalda) && Math.abs(c.dose.difCalda) > tol) poe('dose-fora', { oque: 'Calda por hectare', dif: +c.dose.difCalda, tol }, 'calda');
    if (ehNum(c.dose.difProd) && Math.abs(c.dose.difProd) > tol) poe('dose-fora', { oque: 'Produto por hectare', dif: +c.dose.difProd, tol }, 'produto');
  }

  // ---- áreas sensíveis na faixa de segurança
  if (t && f) {
    const sz = sensiveisNaFaixa(db, t, f, cl, extras.sensiveis);
    if (sz.semLimite) poe('faixa-sem-limite', { qtd: sz.semLimite });
    const toxico = rec && itensDaReceita(rec).map((x) => acha(db, 'produtos', x.produtoId)).find((p) => p && p.abelhas);
    sz.achadas.forEach((s) => {
      const vento = s.aSotavento ? `soprando para ${rumo(((+s.dirVento || 0) + 180) % 360)}` : '';
      if (s.tipo === 'apiario' && toxico && s.aSotavento) poe('apiario-produto-toxico', { nome: s.nome, produto: toxico.nome, vento }, s.id);
      else poe('sensivel-na-faixa', { nome: s.nome, dist: s.dist, faixa: s.faixa, vento }, s.id);
    });
  }

  // ---- liberações já dadas (pelo id completo da regra)
  const libs = lista(alvo.liberacoes);
  const vale = (x, i) => x && (x.regra === i.id || (x.regra === i.regra && i.chave && [x.droneId, x.pilotoId, x.alvoId].includes(i.chave)));
  itens.forEach((i) => { const l = libs.filter((x) => vale(x, i)).pop(); if (l && i.liberavel) i.liberado = { motivo: l.motivo, por: l.por, em: l.em }; });
  itens.sort((x, y) => (x.nivel === y.nivel ? 0 : x.nivel === 'bloqueia' ? -1 : 1));
  const travas = itens.filter((i) => i.nivel === 'bloqueia' && !i.liberado);
  return { pode: !travas.length, itens, travas, avisos: itens.filter((i) => i.nivel === 'avisa') };
}

// ---------------------------------------------------------------- liberação com justificativa
// Grava { regra, motivo, por, em, nivel, texto } em alvo.liberacoes. A regra 'sem-receita' não se libera (é lei).
// lacre.js (propriosV3) leva regra, motivo, por e em para o retrato lacrado da aplicação.
export function liberar(alvo, item, o) {
  const op = o || {};
  if (!alvo || typeof alvo !== 'object') throw new Error('Nada para liberar.');
  if (!item || !item.id) throw new Error('Escolha a trava que vai liberar.');
  if (item.liberavel === false || (REGRAS[item.regra] && !REGRAS[item.regra].liberavel)) throw new Error('Essa trava não pode ser liberada: resolva o que ela pede.');
  if (alvo.lacre) throw new Error('A aplicação já foi lacrada: não dá para acrescentar liberação.');
  const motivo = String(op.motivo == null ? '' : op.motivo).replace(/\s+/g, ' ').trim();
  if (motivo.length < MOTIVO_MIN) throw new Error(`Escreva a justificativa (pelo menos ${MOTIVO_MIN} letras): ela vai no lacre e no relatório.`);
  const por = String(op.por || '').trim();
  if (!por) throw new Error('Diga quem está liberando (RT ou piloto).');
  const l = { regra: item.id, motivo, por, em: op.em || new Date().toISOString(), nivel: item.nivel, texto: item.texto };
  if (!Array.isArray(alvo.liberacoes)) alvo.liberacoes = [];
  alvo.liberacoes.push(l);
  return l;
}

// ---------------------------------------------------------------- HTML das faixas (sem DOM: devolve texto)
const escH = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
export function htmlItens(itens, o) {
  const op = o || {};
  if (!itens || !itens.length) return `<p class="mp-aviso mp-aviso-certo rg-item">Tudo certo para ir a campo.</p>`;
  return `<ul class="rg-lista">${itens.map((i) => {
    const cls = i.liberado ? 'mp-aviso-certo' : i.nivel === 'bloqueia' ? 'mp-aviso-trava' : 'mp-aviso-atencao';
    const rot = i.liberado ? 'Liberado' : i.nivel === 'bloqueia' ? 'Trava' : 'Aviso';
    return `<li class="mp-aviso ${cls} rg-item" data-regra="${escH(i.id)}"><div class="rg-corpo"><b class="rg-tit"><span class="rg-rot">${rot}:</span> ${escH(i.texto)}</b>
      <span class="rg-pq">Por quê: ${escH(i.porque)}</span><span class="rg-como">Como resolver: ${escH(i.comoResolver)}</span>
      ${i.liberado ? `<span class="rg-lib">Liberado por ${escH(i.liberado.por)}: “${escH(i.liberado.motivo)}”</span>` : ''}
      <span class="rg-acoes">${i.rota ? `<a class="rg-bt" href="#${escH(i.rota)}">${escH(i.botao || 'Abrir')}</a>` : ''}${op.liberar !== false && i.liberavel && !i.liberado && i.nivel === 'bloqueia' ? `<button type="button" class="rg-bt rg-bt-lib" data-liberar="${escH(i.id)}">Liberar com justificativa</button>` : ''}</span></div></li>`;
  }).join('')}</ul>`;
}
