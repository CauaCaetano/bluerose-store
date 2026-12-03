// Hersa · gestão de pulverização com drone: casca, Hoje, Agenda, Aplicações, Relatório da aplicação e modo Piloto.
import * as N from './nucleo.js';
import { $, $$, esc, ic, chip, n0, n1, n2, ha, brl, dataBr, dataCurta, quando, hoje, diaMais, topo, abrir, fechar, cab, confirmar, toast, lerForm, num, numIn, wa, uid, salvar, registrar, mapas } from './nucleo.js';
import { centro, areaHa, deltaT, rumo, lerArquivo } from './geo.js';
import { criarMapa, talhaoNoMapa, sensiveisNoMapa, trajetosNoMapa, falhasNoMapa, enquadrar, distanciasSensiveis, perimetroNoMapa } from './mapa.js';
import { climaAgora, janelas } from './clima.js';
import * as T2 from './telas2.js';

const db = () => N.db;
const conta = () => !!window.veltriaConta;

// ---------------------------------------------------------------- roteiro
const TELAS = {
  hoje: telaHoje, agenda: telaAgenda, aplicacoes: telaAplicacoes, aplicacao: telaRelatorio, piloto: telaPiloto,
  contratos: T2.telaContratos, fazendas: T2.telaFazendas, fazenda: T2.telaFazenda, frota: T2.telaFrota, receitas: T2.telaReceitas,
  mapa: T2.telaMapa, financeiro: T2.telaFinanceiro, orcamentos: T2.telaOrcamentos, config: T2.telaConfig,
};
export function ir(h) { if (location.hash === '#' + h) mostra(); else location.hash = h; }
window.hersaIr = ir;
function mostra() {
  N.limparMapas(); fechar();
  const [nome, id] = (location.hash.slice(1) || 'hoje').split('/');
  const f = TELAS[nome] || telaHoje, tela = $('#tela');
  document.body.dataset.tela = nome in TELAS ? nome : 'hoje';
  $$('.lateral a[data-nav], .baixo a[data-nav]').forEach((a) => a.classList.toggle('ativo', a.dataset.nav === (nome === 'aplicacao' ? 'aplicacoes' : nome === 'fazenda' ? 'fazendas' : nome)));
  try { tela.innerHTML = f(id) || ''; } catch (e) { console.error(e); tela.innerHTML = `<div class="vazio"><h2>Algo deu errado nesta tela</h2><p>${esc(e.message)}</p><a class="bt" href="#hoje">Voltar ao Hoje</a></div>`; }
  if (f.depois) f.depois(id);
  tela.focus({ preventScroll: true }); window.scrollTo(0, 0);
}
telaHoje.depois = () => depoisHoje();
window.addEventListener('hashchange', mostra);
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-letra]')) N.trocarLetra();
  if (e.target.closest('[data-mais]')) { e.preventDefault(); document.body.classList.toggle('menu-aberto'); return; }
  if (document.body.classList.contains('menu-aberto') && (e.target.closest('.lateral a') || !e.target.closest('.lateral'))) document.body.classList.remove('menu-aberto');
});
window.veltriaAoVivo = () => { N.recarregar(); mostra(); };

// ---------------------------------------------------------------- pedaços comuns
// quantos vizinhos atuais da fazenda já foram avisados (cada vizinho conta uma vez)
const avisadosDe = (a, viz) => { const ids = new Set((a.avisos || []).map((x) => x.vizinhoId)); return (viz || []).filter((v) => ids.has(v.id)).length; };
const stAp = (a) => { const s = N.STATUS_AP[a.status] || ['—', 'cinza']; return chip(s[0], s[1]); };
const drones = (a) => [...new Set((a.voos || []).map((v) => v.droneId).concat(a.drones || []))].map((id) => (N.drone(id) || {}).nome).filter(Boolean).join(' e ');
function linhaPrograma(a) {
  const t = N.talhao(a.talhaoId), c = N.contrato(a.contratoId), ar = N.areaAp(a), at = N.areaTalhao(t);
  let sit = stAp(a);
  if (a.status === 'concluida') sit = `${chip(`Concluída ${a.fim || ''}`, 'verde')}${a.aceite ? `<small class="mini-ok">conferida pelo produtor ${esc((a.aceite.em || '').slice(11, 16))}</small>` : ''}`;
  if (a.status === 'andamento') sit = `${chip(`Em aplicação ${n0(at ? Math.min(100, ar / at * 100) : 0)}% (${n1(ar)} ha)`, 'laranja')}${a.semSinalMin ? `<small class="mini-alerta">${ic('sinal')} sem sinal há ${esc(a.semSinalMin)} min</small>` : ''}`;
  const acao = a.status === 'concluida' ? `<a class="bt-icone" href="#aplicacao/${esc(a.id)}" title="Relatório">${ic('receita')}</a>`
    : a.status === 'andamento' ? `<a class="bt bt-verde bt-p" href="#piloto/${esc(a.id)}">${ic('lupa')} Acompanhar</a>` : `<a class="bt bt-p" href="#piloto/${esc(a.id)}">Abrir</a>`;
  return `<tr><td><b>${esc(c ? c.numero : '—')}</b></td><td><b>${esc(N.nomeTalhao(t))}</b></td><td>${esc((t && t.cultura) || '')}</td><td class="num"><b>${n1(at)}</b></td><td>${esc(drones(a) || '—')}</td><td>${sit}</td><td class="num">${a.status === 'concluida' ? brl(N.valorAp(a)) : `${brl(at * N.precoAp(a))}<small>(previsto)</small>`}</td><td>${acao}</td></tr>`;
}
const mesNome = (m) => ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][m];
export function mesMapa() {
  const h = hoje(), dia = +h.slice(8, 10); let ano = +h.slice(0, 4), mes = +h.slice(5, 7) - 1;
  if (dia <= 15) { mes -= 1; if (mes < 0) { mes = 11; ano -= 1; } }
  const prox = new Date(Date.UTC(ano, mes + 1, 15));
  return { ano, mes, chave: `${ano}-${String(mes + 1).padStart(2, '0')}`, nome: mesNome(mes), vence: prox.toISOString().slice(0, 10) };
}

// ---------------------------------------------------------------- HOJE
function telaHoje() {
  const d = db(), h = hoje(), aps = d.aplicacoes.filter((a) => a.dia === h && a.status !== 'cancelada');
  if (!d.talhoes.length && !d.contratos.length) return boasVindas();
  const prog = aps.reduce((s, a) => s + N.areaTalhao(N.talhao(a.talhaoId)), 0), feito = aps.reduce((s, a) => s + N.areaAp(a), 0);
  const emCampo = new Set(aps.filter((a) => a.status === 'andamento' || a.status === 'pausada').flatMap((a) => (a.voos || []).map((v) => v.droneId).concat(a.drones || [])));
  const pessoas = new Set(aps.filter((a) => a.status !== 'concluida').flatMap((a) => (a.voos || []).map((v) => v.pilotoId).concat(a.equipe || [])));
  const semSinal = aps.filter((a) => a.semSinalMin && a.status === 'andamento').length;
  const concl = aps.filter((a) => a.status === 'concluida').reduce((s, a) => s + N.valorAp(a), 0), prev = aps.filter((a) => a.status !== 'concluida').reduce((s, a) => s + N.areaTalhao(N.talhao(a.talhaoId)) * N.precoAp(a), 0);
  const mm = mesMapa(), doMes = d.aplicacoes.filter((a) => a.status === 'concluida' && a.dia.slice(0, 7) === mm.chave), comFalta = doMes.map((a) => [a, N.camposMapa(a).faltam]).filter((x) => x[1].length);
  const reg = N.regularidade();
  const aberto = d.aplicacoes.filter((a) => a.status === 'concluida' && !(a.cobranca && a.cobranca.pago));
  const amanha = d.aplicacoes.filter((a) => a.dia === diaMais(h, 1) && a.status === 'agendada');
  return `${topo('Hoje', `· ${N.diaSemana(h)}, ${dataBr(h)}`, '')}
  <section class="kpis">
    <div class="kpi">${ic('talhao', 'kpi-ic')}<div><b>${ha(prog)}</b><span>programados hoje</span></div></div>
    <div class="kpi">${ic('drone', 'kpi-ic laranja')}<div><b class="laranja">${ha(feito)}</b><span>aplicados (${n0(prog ? feito / prog * 100 : 0)}%)</span></div></div>
    <a class="kpi kpi-link" href="#frota"><div>${ic('equipe', 'kpi-ic')}</div><div><small>Frota em campo:</small><b class="medio">${emCampo.size} de ${d.drones.length} drones · ${pessoas.size} pessoas</b>${semSinal ? `<span class="laranja">${ic('sinal')} ${semSinal} sem sinal</span>` : '<span class="verde-t">todos com sinal</span>'}</div><span class="seta">›</span></a>
  </section>
  <section class="bloco">
    <header class="bloco-cab">${ic('drone')}<h2>Aplicações de hoje</h2><a class="bt bt-p" href="#agenda">${ic('mais1')} Agendar</a></header>
    ${aps.length ? `<div class="tabela-rola"><table class="tabela"><thead><tr><th>Contrato</th><th>Fazenda / Talhão</th><th>Cultura</th><th class="num">Área (ha)</th><th>Drones</th><th>Situação</th><th class="num">Valor</th><th>Ação</th></tr></thead><tbody>${aps.map(linhaPrograma).join('')}</tbody>
    <tfoot><tr><td colspan="3"><b>Total de hoje</b></td><td class="num"><b>${n1(prog)} ha</b></td><td colspan="4" class="num">concluído <b>${brl(concl)}</b> · previsto <b>${brl(prev)}</b></td></tr></tfoot></table></div>`
    : `<p class="vazio-p">Nenhuma aplicação marcada para hoje. ${amanha.length ? `Amanhã tem ${amanha.length}.` : ''} <a href="#agenda">Abrir a agenda</a></p>`}
  </section>
  <section class="cartoes3">
    <article class="cartao">
      <header>${ic('receita')}<div><h3>Relatório MAPA de ${mm.nome}</h3><small>Vence ${dataBr(mm.vence)}</small></div></header>
      <p class="grande">${ic('ok', 'verde-t')} <b>${doMes.length - comFalta.length}</b> aplicações prontas${comFalta.length ? ` · <span class="laranja">${ic('alerta')} <b>${comFalta.length}</b> com dado faltando</span>` : ''}</p>
      ${comFalta.slice(0, 3).map(([a, f]) => `<a class="pendencia" href="#aplicacao/${esc(a.id)}">${esc(N.nomeTalhao(N.talhao(a.talhaoId)))}: falta ${esc(f[0].toLowerCase())} <b>Abrir ›</b></a>`).join('')}
      <a class="bt bt-verde bt-largo" href="#mapa">${comFalta.length ? 'Corrigir' : 'Ver o relatório'}</a>
    </article>
    <article class="cartao">
      <header>${ic('escudo')}<div><h3>Regularização</h3></div></header>
      ${reg.ok && !reg.vencendo.length ? `<p class="tudo-dia">${ic('ok')} <span><b>Tudo em dia</b><small>${esc(reg.itens.map((i) => i.nome.split(' ')[0]).filter((v, i, x) => x.indexOf(v) === i).slice(0, 5).join(', '))} válidos</small></span></p>` : ''}
      ${reg.ruins.map((i) => `<p class="aviso-r">${ic('alerta')} <b>${esc(i.nome)}</b> ${i.estado === 'falta' ? 'sem número' : `venceu em ${dataBr(i.vence)}`}</p>`).join('')}
      ${reg.vencendo.map((i) => `<p class="aviso-a">${ic('alerta')} <span><b>${esc(i.nome)}</b> vence em ${dataBr(i.vence)}${i.obs ? ` — ${esc(i.obs)}` : ''}.</span></p>`).join('')}
      ${!reg.itens.length ? '<p class="vazio-p">Cadastre os registros (MAPA, SIPEAGRO, seguro, CAAR dos pilotos) para o selo aparecer no relatório do produtor.</p>' : ''}
      <a class="bt bt-claro bt-largo" href="#frota">Ver documentos</a>
    </article>
    <div class="col">
      <article class="cartao">
        <header>${ic('dinheiro')}<div><h3>A receber</h3></div></header>
        ${aberto.slice(0, 2).map((a) => `<p class="receber ${a.cobranca ? 'liberado' : 'previsto'}"><b>${brl(N.valorAp(a))}</b><small>${esc(N.nomeTalhao(N.talhao(a.talhaoId)))} · ${a.cobranca ? `${esc(a.cobranca.nf || 'sem nota')} · vence ${dataBr(a.cobranca.vence)}` : 'cobra após o aceite do produtor'}</small></p>`).join('') || '<p class="vazio-p">Nada em aberto.</p>'}
        ${aberto.length ? `<p class="total-aberto">Total em aberto: <b>${brl(aberto.reduce((s, a) => s + N.valorAp(a), 0))}</b> (${aberto.length} aplicações)</p>` : ''}
      </article>
      <article class="cartao">
        <header>${ic('agenda')}<div><h3>Amanhã</h3></div></header>
        ${amanha.slice(0, 2).map((a) => { const t = N.talhao(a.talhaoId); return `<div class="amanha"><b>${esc(N.nomeTalhao(t))}</b><span>${esc(t.cultura)} · ${ha(N.areaTalhao(t))} · ${esc(a.ini)}</span><span class="janela-boa" data-janela="${esc(a.id)}">${ic('ok')} procurando a janela boa…</span><small>Equipe: ${esc((a.equipe || []).map((p) => (N.pessoa(p) || {}).nome).join(' e ') || '—')} · ${esc((a.drones || []).map((x) => (N.drone(x) || {}).nome).join(' e ') || '—')}</small></div>`; }).join('') || '<p class="vazio-p">Nada marcado para amanhã.</p>'}
      </article>
    </div>
  </section>`;
}
function depoisHoje() { $$('[data-janela]').forEach((el) => janelaDe(N.aplicacao(el.dataset.janela), el)); }
// janela boa: na conta vem da previsão real do talhão; na demonstração, um exemplo
async function janelaDe(a, el) {
  if (!a) return;
  const t = N.talhao(a.talhaoId), c = t && centro(t.pol);
  if (!conta() || !c) { el.innerHTML = `${ic('ok')} Janela boa: 06:00 – 09:30 <small>(exemplo)</small>`; return; }
  try {
    const r = await janelas(c[0], c[1], db().cfg), w = r.janelas.filter((x) => x.dia === a.dia);
    el.innerHTML = w.length ? `${ic('ok')} Janela boa: ${w.map((x) => `${x.ini} – ${x.fim}`).join(' e ')}` : `<span class="laranja">${ic('alerta')} Sem janela boa nesse dia: pense em reagendar</span>`;
  } catch (e) { el.textContent = 'Previsão indisponível agora.'; }
}
function boasVindas() {
  return `${topo('Bem-vindo ao Hersa', '')}
  <section class="boas">
    <h2>Comece em três passos</h2>
    <ol class="passos">
      <li><b>Cadastre uma fazenda e os talhões.</b> Arraste o .zip do CAR, o KML do Google Earth ou a borda que o drone já mediu. Também dá para desenhar no mapa ou andar a borda com o celular.<a class="bt bt-laranja" href="#fazendas">${ic('talhao')} Fazendas e talhões</a></li>
      <li><b>Coloque os seus registros e a equipe.</b> MAPA, SIPEAGRO, seguro e o CAAR de cada piloto. Eles formam o selo que o produtor vê no relatório.<a class="bt" href="#frota">${ic('escudo')} Frota e equipe</a></li>
      <li><b>Faça o contrato e agende a aplicação.</b> Com a receita agronômica anexada, o piloto vê tudo no celular e o relatório sai sozinho no fim.<a class="bt" href="#contratos">${ic('contrato')} Contratos</a></li>
    </ol>
    <p class="dica">Já usa outro sistema ou planilha? Em <a href="#config">Configurações › Trazer dados</a> você importa a lista de clientes.</p>
  </section>`;
}

// ---------------------------------------------------------------- AGENDA
function telaAgenda() {
  const d = db(), h = hoje();
  const prox = d.aplicacoes.filter((a) => a.dia >= h && (a.status === 'agendada' || a.status === 'andamento' || a.status === 'pausada')).sort((a, b) => (a.dia + a.ini).localeCompare(b.dia + b.ini));
  const dias = [...new Set(prox.map((a) => a.dia))];
  return `${topo('Agenda', '· próximas aplicações', `<button type="button" class="bt bt-laranja" data-nova-ap>${ic('mais1')} Agendar aplicação</button>`)}
  ${dias.length ? dias.map((dia) => `<section class="bloco"><header class="bloco-cab">${ic('agenda')}<h2>${esc(quando(dia))}</h2><small>${dataBr(dia)}</small></header>
    <div class="ag-lista">${prox.filter((a) => a.dia === dia).map(cartaoAgenda).join('')}</div></section>`).join('')
    : '<section class="bloco"><p class="vazio-p">Nenhuma aplicação marcada. Use “Agendar aplicação”.</p></section>'}`;
}
telaAgenda.depois = () => {
  $('[data-nova-ap]') && $('[data-nova-ap]').addEventListener('click', () => novaAplicacao());
  $$('[data-janela]').forEach((el) => janelaDe(N.aplicacao(el.dataset.janela), el));
  $$('[data-reagendar]').forEach((b) => b.addEventListener('click', () => reagendar(N.aplicacao(b.dataset.reagendar))));
  $$('[data-avisar]').forEach((b) => b.addEventListener('click', () => avisarVizinhos(N.aplicacao(b.dataset.avisar))));
};
function cartaoAgenda(a) {
  const t = N.talhao(a.talhaoId), c = N.contrato(a.contratoId), r = N.receita(a.receitaId), f = t && N.fazenda(t.fazendaId), p = r && N.produto(r.produtoId);
  const viz = (f && f.vizinhos) || [], avisados = avisadosDe(a, viz);
  return `<article class="ag-item">
    <div class="ag-hora">${esc(a.ini || '—')}</div>
    <div class="ag-corpo"><b>${esc(N.nomeTalhao(t))}</b> ${stAp(a)}<span>${esc(t ? t.cultura : '')} · ${ha(N.areaTalhao(t))} · ${esc(c ? c.numero : 'sem contrato')} · ${r ? `receita nº ${esc(r.numero)} (${esc(p ? p.nome : '')})` : '<b class="verm">sem receita: OS travada</b>'}</span>
    <span class="janela-boa" data-janela="${esc(a.id)}">…</span>
    ${p && p.abelhas && viz.some((v) => v.tipo === 'apiario') ? `<span class="aviso-a">${ic('abelha')} Produto tóxico para abelhas e apiário vizinho: aplicar no fim da tarde e avisar o apicultor.</span>` : ''}
    <small>Equipe: ${esc((a.equipe || []).map((x) => (N.pessoa(x) || {}).nome).join(', ') || '—')} · Drones: ${esc((a.drones || []).map((x) => (N.drone(x) || {}).nome).join(', ') || '—')}</small></div>
    <div class="ag-acoes"><a class="bt bt-p" href="#piloto/${esc(a.id)}">Abrir</a><button type="button" class="bt bt-p" data-reagendar="${esc(a.id)}">Reagendar</button>
    ${viz.length ? `<button type="button" class="bt bt-p ${avisados >= viz.length ? 'bt-ok' : ''}" data-avisar="${esc(a.id)}">${ic('zap')} ${avisados >= viz.length ? 'Vizinhos avisados' : `Avisar vizinhos (${viz.length})`}</button>` : ''}</div>
  </article>`;
}
export function novaAplicacao(pre) {
  const d = db(), cts = d.contratos.filter((c) => ['assinado', 'andamento'].includes(c.status));
  if (!cts.length) { toast('Primeiro faça e assine um contrato (em Contratos).', true); return; }
  pre = pre || {};
  abrir(`${cab('Agendar aplicação', 'Sem receita agronômica a ordem de serviço fica travada.')}
  <form class="form" id="f-ap">
    <label>Contrato<select name="contratoId" required>${cts.map((c) => `<option value="${esc(c.id)}" ${pre.contratoId === c.id ? 'selected' : ''}>${esc(c.numero)} · ${esc((N.cliente(c.clienteId) || {}).nome)}</option>`).join('')}</select></label>
    <label>Talhão<select name="talhaoId" required></select></label>
    <label>Receita agronômica<select name="receitaId"></select></label>
    <p class="aviso-a" id="sem-rec" hidden>${ic('alerta')} Esse talhão não tem receita. Cadastre em <a href="#receitas">Receitas</a> antes de liberar o voo.</p>
    <div class="duas"><label>Dia<input type="date" name="dia" required value="${diaMais(hoje(), 1)}"></label><label>Hora<input type="time" name="ini" value="06:00"></label></div>
    <fieldset><legend>Pilotos</legend>${d.pessoas.filter((p) => p.funcao === 'piloto').map((p) => `<label class="ck"><input type="checkbox" name="eq_${esc(p.id)}"> ${esc(p.nome)}</label>`).join('') || '<small>Cadastre os pilotos em Frota e equipe.</small>'}</fieldset>
    <fieldset><legend>Drones</legend>${d.drones.map((x) => `<label class="ck"><input type="checkbox" name="dr_${esc(x.id)}"> ${esc(x.nome)} <small>${esc(x.modelo)}</small></label>`).join('') || '<small>Cadastre os drones em Frota e equipe.</small>'}</fieldset>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Agendar</button></div>
  </form>`, (j) => {
    const f = $('#f-ap', j);
    const enche = () => {
      const c = N.contrato(f.contratoId.value), ts = (c.talhaoIds || []).map(N.talhao).filter(Boolean);
      f.talhaoId.innerHTML = ts.map((t) => `<option value="${esc(t.id)}" ${pre.talhaoId === t.id ? 'selected' : ''}>${esc(t.nome)} · ${ha(N.areaTalhao(t))}</option>`).join('');
      encheRec();
    };
    const encheRec = () => {
      const c = N.contrato(f.contratoId.value), rs = d.receitas.filter((r) => r.clienteId === c.clienteId && (!r.talhaoIds || !r.talhaoIds.length || r.talhaoIds.includes(f.talhaoId.value)));
      f.receitaId.innerHTML = rs.map((r) => `<option value="${esc(r.id)}">nº ${esc(r.numero)} · ${esc((N.produto(r.produtoId) || {}).nome)} · ${dataBr(r.emitida)}</option>`).join('') || '<option value="">— sem receita —</option>';
      $('#sem-rec', j).hidden = !!rs.length;
    };
    f.contratoId.addEventListener('change', enche); f.talhaoId.addEventListener('change', encheRec); enche();
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(f);
      const a = { id: uid('a'), contratoId: o.contratoId, talhaoId: o.talhaoId, receitaId: o.receitaId || '', dia: o.dia, ini: o.ini, fim: '', status: 'agendada', voos: [], clima: [], pausas: [], avisos: [], correcoes: [],
        equipe: Object.keys(o).filter((k) => k.startsWith('eq_')).map((k) => k.slice(3)), drones: Object.keys(o).filter((k) => k.startsWith('dr_')).map((k) => k.slice(3)) };
      d.aplicacoes.push(a); const c = N.contrato(o.contratoId); if (c.status === 'assinado') c.status = 'andamento';
      registrar(`agendou ${N.nomeTalhao(N.talhao(a.talhaoId))} para ${dataBr(a.dia)}`); salvar(); fechar(); toast(a.receitaId ? 'Aplicação agendada.' : 'Agendada, mas travada até ter a receita.'); ir('agenda');
    });
  });
}
function reagendar(a) {
  abrir(`${cab('Reagendar', N.nomeTalhao(N.talhao(a.talhaoId)))}<form class="form" id="f-re"><div class="duas"><label>Novo dia<input type="date" name="dia" required value="${esc(a.dia)}"></label><label>Hora<input type="time" name="ini" value="${esc(a.ini)}"></label></div>
    <label>Motivo<select name="motivo"><option>previsão de chuva</option><option>vento acima do limite</option><option>pedido do produtor</option><option>drone em manutenção</option><option>outro</option></select></label>
    <label class="ck"><input type="checkbox" name="avisar" checked> Avisar o produtor pelo WhatsApp</label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Reagendar</button></div></form>`, (j) => {
    $('#f-re', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target), antes = a.dia; a.dia = o.dia; a.ini = o.ini; (a.reagendamentos = a.reagendamentos || []).push({ de: antes, para: o.dia, motivo: o.motivo, em: new Date().toISOString() });
      registrar(`reagendou ${N.nomeTalhao(N.talhao(a.talhaoId))} (${o.motivo})`); salvar(); fechar();
      const c = N.contrato(a.contratoId), cl = c && N.cliente(c.clienteId);
      if (o.avisar && cl && cl.tel) window.open(wa(cl.tel, `Olá, ${cl.contato || cl.nome}. A aplicação no ${N.nomeTalhao(N.talhao(a.talhaoId))} passou de ${dataBr(antes)} para ${dataBr(o.dia)} às ${o.ini} (motivo: ${o.motivo}). ${db().empresa.nome}`), '_blank', 'noopener');
      toast('Reagendada.'); mostra();
    });
  });
}
const temTel = (v) => String((v && v.tel) || '').replace(/\D/g, '').length >= 8;
// aviso aos vizinhos: WhatsApp um por um, guardando quando foi enviado (prova do aviso)
export function avisarVizinhos(a) {
  const t = N.talhao(a.talhaoId), f = t && N.fazenda(t.fazendaId), r = N.receita(a.receitaId), p = r && N.produto(r.produtoId), viz = (f && f.vizinhos) || [];
  const txt = (v) => `Olá, ${v.nome.split(' (')[0]}. Aqui é da ${db().empresa.nome}. Aviso de aplicação com drone na ${f.nome} (talhão ${t.nome}, ${t.cultura}) em ${dataBr(a.dia)} a partir das ${a.ini}. Produto: ${p ? `${p.nome} (${p.tipo})` : 'conforme receita agronômica'}. Respeitamos a faixa de segurança e paramos se o vento passar de ${db().cfg.ventoMax} km/h.${p && p.abelhas && v.tipo === 'apiario' ? ' O produto é tóxico para abelhas: se puder, mantenha as caixas fechadas no horário.' : ''} Qualquer dúvida, responda esta mensagem.`;
  abrir(`${cab('Avisar os vizinhos', 'Cada envio fica guardado com data e hora: é a prova do aviso.')}
    <ul class="lista-viz">${viz.map((v) => { const ja = (a.avisos || []).find((x) => x.vizinhoId === v.id); return `<li><div><b>${esc(v.nome)}</b><small>${esc(v.tel || 'sem telefone')} ${v.obs ? `· ${esc(v.obs)}` : ''}</small></div>${ja ? chip(`avisado ${dataCurta(ja.em)} ${String(ja.em || '').slice(11, 16)}`, 'verde') : ''}${temTel(v) ? `<a class="bt bt-p bt-verde" target="_blank" rel="noopener" href="${esc(wa(v.tel, txt(v)))}" data-viz="${esc(v.id)}">${ic('zap')} ${ja ? 'Reenviar' : 'Enviar'}</a>` : '<button type="button" class="bt bt-p" disabled title="Cadastre o WhatsApp do vizinho na fazenda">Sem telefone</button>'}</li>`; }).join('')}</ul>
    ${viz.some((v) => !temTel(v)) ? '<p class="dica">Vizinho sem telefone não dá para avisar por aqui: cadastre o WhatsApp dele em Fazendas e talhões.</p>' : ''}
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Fechar</button></div>`, (j) => {
    $$('[data-viz]', j).forEach((b) => b.addEventListener('click', () => {
      const v = viz.find((x) => x.id === b.dataset.viz); if (!v || !temTel(v)) return; // sem telefone não há aviso para guardar
      (a.avisos = a.avisos || []).push({ vizinhoId: b.dataset.viz, em: new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16), via: 'WhatsApp' });
      registrar(`avisou vizinho da aplicação ${N.nomeTalhao(t)}`); salvar(); setTimeout(() => avisarVizinhos(a), 300);
    }));
  });
}

// ---------------------------------------------------------------- APLICAÇÕES
function telaAplicacoes() {
  const d = db(), filtro = sessionStorage.getItem('faixa-filtro-ap') || 'todas';
  const lista = d.aplicacoes.filter((a) => filtro === 'todas' || a.status === filtro).sort((a, b) => (b.dia + b.ini).localeCompare(a.dia + a.ini));
  const conta = (s) => d.aplicacoes.filter((a) => s === 'todas' || a.status === s).length;
  return `${topo('Aplicações', '· registro de cada talhão aplicado', `<button type="button" class="bt bt-laranja" data-nova-ap>${ic('mais1')} Agendar</button>`)}
  <div class="filtros">${[['todas', 'Todas'], ['andamento', 'Em aplicação'], ['agendada', 'Agendadas'], ['concluida', 'Concluídas']].map(([k, t]) => `<button type="button" class="filtro ${filtro === k ? 'ativo' : ''}" data-filtro="${k}">${t} <b>${conta(k)}</b></button>`).join('')}</div>
  <section class="bloco"><div class="tabela-rola"><table class="tabela"><thead><tr><th>Dia</th><th>Fazenda / Talhão</th><th>Contrato</th><th class="num">Área aplicada</th><th class="num">Calda</th><th>Dose</th><th>Registro</th><th>Produtor</th><th></th></tr></thead><tbody>
  ${lista.map((a) => { const t = N.talhao(a.talhaoId), c = N.contrato(a.contratoId), cd = N.conferenciaDose(a); return `<tr><td>${dataBr(a.dia)} <small>${esc(a.ini)}</small></td><td><b>${esc(N.nomeTalhao(t))}</b> ${stAp(a)}</td><td>${esc(c ? c.numero : '')}</td><td class="num">${N.areaAp(a) ? ha(N.areaAp(a)) : '—'}</td><td class="num">${N.caldaAp(a) ? `${n0(N.caldaAp(a))} L` : '—'}</td>
    <td>${cd ? chip(cd.ok ? (cd.estimado ? 'calda certa · produto estimado' : 'dose certa') : `dose ${cd.difCalda > 0 ? '+' : ''}${n0(cd.difCalda)}%`, cd.ok ? 'verde' : 'ambar') : '—'}</td><td>${a.lacre ? chip('lacrado', 'escuro') : a.status === 'concluida' ? (a.lacrar ? chip('lacrando…', 'cinza') : chip('sem lacre', 'ambar')) : '—'}</td><td>${a.aceite ? chip('aceito', 'verde') : a.status === 'concluida' ? chip('aguardando', 'ambar') : '—'}</td>
    <td><a class="bt bt-p" href="#${a.status === 'concluida' ? 'aplicacao' : 'piloto'}/${esc(a.id)}">Abrir</a></td></tr>`; }).join('') || '<tr><td colspan="9" class="vazio-p">Nenhuma aplicação aqui.</td></tr>'}
  </tbody></table></div></section>`;
}
telaAplicacoes.depois = () => {
  $$('[data-filtro]').forEach((b) => b.addEventListener('click', () => { sessionStorage.setItem('faixa-filtro-ap', b.dataset.filtro); mostra(); }));
  $('[data-nova-ap]') && $('[data-nova-ap]').addEventListener('click', () => novaAplicacao());
};

// ---------------------------------------------------------------- RELATÓRIO DA APLICAÇÃO (a prova)
function grafico(a) {
  const s = a.clima || []; if (s.length < 2) return '<p class="vazio-p">Sem série de clima registrada.</p>';
  const W = 760, Hh = 184, x0 = 46, x1 = W - 54, y0 = 30, y1 = Hh - 30, ini = N.horaMin(s[0].h), fim = N.horaMin(s[s.length - 1].h) || ini + 1;
  const vMax = Math.max(16, Math.ceil(Math.max(...s.map((x) => x.vento)) + 2)), dMax = 10;
  const X = (h) => x0 + (N.horaMin(h) - ini) / (fim - ini) * (x1 - x0), Yv = (v) => y1 - v / vMax * (y1 - y0), Yd = (v) => y1 - v / dMax * (y1 - y0);
  const lim = db().cfg.ventoMax, cont = (lista, Y, k) => lista.map((p, i) => `${i ? 'L' : 'M'}${X(p.h).toFixed(1)},${Y(p[k]).toFixed(1)}`).join(' ');
  const marcas = []; for (let m = Math.ceil(ini / 30) * 30; m <= fim; m += 30) marcas.push(m);
  return `<svg class="grafico" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Vento e Delta T durante a aplicação">
    <rect x="${x0}" y="${Yv(lim)}" width="${x1 - x0}" height="${y1 - Yv(lim)}" fill="#E8F1D6"/>
    ${(a.pausas || []).map((p) => `<rect x="${X(p.ini)}" y="${y0}" width="${Math.max(2, X(p.fim) - X(p.ini))}" height="${y1 - y0}" fill="#FBD9B4" opacity=".85"/>`).join('')}
    <line x1="${x0}" x2="${x1}" y1="${Yv(lim)}" y2="${Yv(lim)}" stroke="#1E4A2C" stroke-dasharray="6 4"/><text x="${x0 + 6}" y="${Yv(lim) - 5}" class="g-txt">${esc(lim)} km/h (limite de voo)</text>
    ${[0, 4, 8, 12, 16].filter((v) => v <= vMax).map((v) => `<text x="${x0 - 8}" y="${Yv(v) + 4}" class="g-eixo" text-anchor="end">${v}</text>`).join('')}
    ${[0, 2, 4, 6, 8, 10].map((v) => `<text x="${x1 + 8}" y="${Yd(v) + 4}" class="g-eixo laranja-f">${v}</text>`).join('')}
    ${marcas.map((m) => `<text x="${x0 + (m - ini) / (fim - ini) * (x1 - x0)}" y="${Hh - 10}" class="g-eixo" text-anchor="middle">${N.minHora(m)}</text>`).join('')}
    <path d="${cont(s, Yd, 'dt')}" fill="none" stroke="#F07A1B" stroke-width="2.2"/><path d="${cont(s, Yv, 'vento')}" fill="none" stroke="#1E4A2C" stroke-width="2.6"/>
    <text x="8" y="13" class="g-eixo">km/h</text><text x="${W - 44}" y="13" class="g-eixo laranja-f">ΔT °C</text>
  </svg><p class="legenda"><i class="lg-verde"></i>Vento (km/h) <i class="lg-laranja"></i>Delta T (°C) <i class="lg-faixa"></i>Faixa segura (vento ≤ ${esc(lim)} km/h) ${(a.pausas || []).length ? `<i class="lg-pausa"></i>Pausa (${esc(a.pausas.map((p) => `${p.ini}–${p.fim}`).join(', '))})` : ''}</p>`;
}
function telaRelatorio(id) {
  const a = N.aplicacao(id); if (!a) return '<div class="vazio"><h2>Aplicação não encontrada</h2><a class="bt" href="#aplicacoes">Voltar</a></div>';
  const d = db(), t = N.talhao(a.talhaoId), f = t && N.fazenda(t.fazendaId), c = N.contrato(a.contratoId), cl = c && N.cliente(c.clienteId), r = N.receita(a.receitaId), p = r && N.produto(r.produtoId), ag = r && N.pessoa(r.agronomoId);
  const ar = N.areaAp(a), at = N.areaTalhao(t), cob = N.coberturaAp(a), rc = N.resumoClima(a), cd = N.conferenciaDose(a), reg = N.regularidade(), ds = distanciasSensiveis(t, f ? f.sensiveis : []);
  const minutos = N.minutosAp(a), parado = (a.pausas || []).reduce((s, x) => s + N.horaMin(x.fim) - N.horaMin(x.ini), 0);
  const voosPor = {}; (a.voos || []).forEach((v) => { const k = v.droneId; voosPor[k] = voosPor[k] || { min: 0, area: 0, calda: 0, piloto: v.pilotoId }; voosPor[k].min += +v.minutos || 0; voosPor[k].calda += +v.caldaL || 0; voosPor[k].area += v.areaHa || 0; });
  // área por drone, quando há trajeto: proporcional ao comprimento das passadas
  if (cob) { const tot = (a.voos || []).reduce((s, v) => s + (v.linha || []).length, 0) || 1; (a.voos || []).forEach((v) => { voosPor[v.droneId].area = ar * (v.linha || []).length / tot; }); }
  const lacrada = !!a.lacre;
  return `<div class="rel">
  ${topo('Relatório da aplicação', `· ${esc(f ? f.nome : '')} · ${dataBr(a.dia)}`, `<a class="bt bt-p" href="#aplicacoes">‹ Aplicações</a>`)}
  <section class="rel-cab">
    <div class="rel-faz">${ic('talhao', 'rel-ic')}<div><h2>${esc(f ? f.nome : '')}</h2><span>Talhão ${esc(t ? t.nome : '')} · ${esc(t ? t.cultura : '')} · ${esc(f ? `${f.municipio}-${f.uf}` : '')}</span></div></div>
    <div class="rel-area"><b>${ha(ar)}</b><span>aplicados (${n0(at ? Math.min(100, ar / at * 100) : 0)}% do talhão)</span></div>
  </section>
  ${a.status !== 'concluida' ? `<p class="aviso-a">${ic('alerta')} Aplicação ${a.status === 'agendada' ? 'ainda não começou' : 'em andamento'}. O relatório fica completo e é lacrado quando o piloto encerra o talhão. <a href="#piloto/${esc(a.id)}">Abrir no modo piloto</a></p>` : ''}
  <section class="rel-mapa">
    <div class="mapa" id="mapa-rel" aria-label="Mapa do talhão com o trajeto dos drones"></div>
    <aside class="rel-lado">
      ${rc ? `<p class="caixa">${ic('ok', 'verde-t')} <span>Vento predominante <b>de ${rumo(rc.dir)} – ${n0((rc.vento[0] + rc.vento[1]) / 2)} km/h</b></span></p>` : ''}
      <div class="caixa"><b>Áreas sensíveis</b> (distância até o talhão)${ds.length ? ds.map((x) => `<p class="sens ${x.perto ? 'perto' : ''}">${ic(x.s.tipo === 'agua' ? 'agua' : x.s.tipo === 'mata' ? 'arvore' : x.s.tipo === 'apiario' ? 'abelha' : 'casa')} ${esc(x.s.nome)}: <b>${x.d < 1000 ? `${n0(x.d)} m` : `${n1(x.d / 1000)} km`}</b>${x.perto ? ` <small>(faixa ${n0(x.faixa)} m)</small>` : ''}</p>`).join('') : '<p class="vazio-p">Nenhuma cadastrada na fazenda.</p>'}</div>
      ${cob ? `<div class="caixa cob ${cob.pct >= 99.5 ? 'cob-ok' : 'cob-falha'}">${ic(cob.pct >= 99.5 ? 'ok' : 'alerta')}<span><b>${cob.pct >= 99.5 ? '100% coberto' : `${n1(cob.falta)} ha sem passada`}</b><small>pelas passadas do trajeto (${n1(cob.pct)}% do talhão)</small></span></div>` : ''}
    </aside>
  </section>
  <p class="rel-trajeto">${ic('receita')} Trajeto do log ${(a.voos || []).length ? `dos drones ${esc(drones(a))}` : '—'} · Centro do talhão ${t ? centro(t.pol).map((x) => x.toFixed(5)).join(', ') : ''} ${(a.voos || []).some((v) => v.linha && v.linha.length) ? '· <button type="button" class="link" data-kml-trajeto>trajeto em KML</button>' : ''}</p>
  <section class="bloco"><header class="bloco-cab verde">${ic('dinheiro')}<h2>Linha do tempo da aplicação</h2><span class="cab-info">${ic('relogio')} ${esc(a.ini)} → ${esc(a.fim || '…')} · ${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')} voando${parado ? ` · ${parado} min parado por vento` : ''}</span></header>${grafico(a)}</section>
  ${rc ? `<section class="rel-clima"><div class="rc-tit">${ic('vento')} Resumo do clima</div><p>Vento <b>${n0(rc.vento[0])}–${n0(rc.vento[1])} km/h</b> de ${rumo(rc.dir)} em voo · rajada máx. <b>${n0(rc.rajada)} km/h</b>${(a.pausas || []).length ? ' (aplicação pausada)' : ''} · Umidade <b>${n0(rc.ur[0])}–${n0(rc.ur[1])}%</b> · Temp. <b>${n0(rc.temp[0])}–${n0(rc.temp[1])} °C</b> · Delta T <b>${n1(rc.dt[0])}–${n1(rc.dt[1])} °C</b> (faixa ${esc(d.cfg.deltaMin)}–${esc(d.cfg.deltaMax)} °C)</p></section>` : ''}
  <section class="rel-duas">
    <article class="bloco"><header class="bloco-cab verde">${ic('drone')}<h2>Drones e área aplicada</h2></header>
      ${Object.keys(voosPor).map((k) => `<p class="linha-dr"><b>${esc((N.drone(k) || {}).nome)}</b> · <b>${ha(voosPor[k].area)}</b> · ${voosPor[k].min} min de voo · ${n0(voosPor[k].calda)} L de calda <small>${esc((N.pessoa(voosPor[k].piloto) || {}).nome || '')}</small></p>`).join('') || '<p class="vazio-p">Nenhum voo registrado.</p>'}
      <p class="total-ap">Total aplicado <b>${ha(ar)}</b> · <b>${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')}</b> de voo</p>
      <div class="tres-areas"><div><small>Área contratada</small><b>${ha(at)}</b></div><div><small>Área voada (log)</small><b>${ha(ar)}</b></div><div><small>Calda gasta</small><b>${n0(N.caldaAp(a))} L</b></div></div>
    </article>
    <article class="bloco"><header class="bloco-cab verde">${ic('gota')}<h2>Produto aplicado</h2></header>
      ${r ? `<div class="prod"><div><b>${esc(p ? p.nome : '')}</b> <span>(${esc(p ? p.ingrediente : '')})</span><div class="prod-doses"><div><small>Dose</small><b>${n2(r.dose)} L/ha</b></div><div><small>Calda</small><b>${n0(r.calda)} L/ha</b></div></div></div>
      <div class="prod-tot"><small>Total de produto</small><b>${a.produtoL ? `${n1(a.produtoL)} L${a.produtoEstimado ? ' <small>(estimado)</small>' : ''}` : '—'}</b><small>Total de calda</small><b>${n0(N.caldaAp(a))} L</b></div></div>
      ${cd ? `<p class="${cd.ok ? 'conf-ok' : 'conf-alerta'}">${ic(cd.ok ? 'ok' : 'alerta')} Dose real: <b>${n1(cd.caldaHa)} L/ha</b> de calda${cd.prodHa != null ? ` e <b>${n2(cd.prodHa)} L/ha</b> de produto` : ''} — ${cd.ok ? (cd.estimado ? 'calda dentro da receita (±10%)' : 'dentro da receita (±10%)') : `fora da receita (${cd.difCalda > 0 ? '+' : ''}${n0(cd.difCalda)}% na calda)`}</p>${cd.estimado ? `<p class="aviso-a">${ic('alerta')} Total de produto <b>estimado</b> pela receita (área × dose): o piloto não anotou o total gasto, então a dose de produto não foi conferida. Use “Corrigir um dado” com o valor medido.</p>` : ''}` : ''}` : '<p class="aviso-r">Sem receita agronômica vinculada.</p>'}
    </article>
  </section>
  <section class="rel-duas">
    <article class="bloco"><header class="bloco-cab verde">${ic('equipe')}<h2>Responsáveis</h2></header><dl class="dl">
      <dt>Responsável técnico</dt><dd>${esc(ag ? ag.nome : '—')}</dd><dt>Registro profissional</dt><dd>${esc(ag ? ag.caar : '—')}</dd>
      <dt>Empresa aplicadora</dt><dd>${esc(d.empresa.nome)}${d.empresa.cnpj ? ` · CNPJ ${esc(d.empresa.cnpj)}` : ''}</dd><dt>Registro MAPA</dt><dd>${esc(d.empresa.regMapa || '—')}</dd>
      <dt>Pilotos</dt><dd>${[...new Set((a.voos || []).map((v) => v.pilotoId))].map((pid) => { const pp = N.pessoa(pid) || {}; return `${esc(pp.nome)} (${esc((a.voos.find((v) => v.pilotoId === pid) && (N.drone(a.voos.find((v) => v.pilotoId === pid).droneId) || {}).nome) || '')}, ${esc(pp.caar || 'sem CAAR')})`; }).join('<br>') || '—'}</dd>
      ${d.docs.filter((x) => /seguro/i.test(x.tipo)).map((x) => `<dt>Seguro</dt><dd>${esc(x.numero)}</dd>`).join('')}</dl>
      <p class="selo ${reg.ok ? 'selo-ok' : 'selo-falta'}">${ic('escudo')} ${reg.ok ? '<b>Empresa regular</b>: registros e CAAR dos pilotos dentro da validade' : `<b>Atenção</b>: ${esc(reg.ruins.map((x) => x.nome).join(', ') || 'documentos não cadastrados')}`}</p></article>
    <article class="bloco"><header class="bloco-cab verde">${ic('receita')}<h2>Receituário agronômico</h2></header>${r ? `<dl class="dl">
      <dt>Receita</dt><dd>nº ${esc(r.numero)} · emitida ${dataBr(r.emitida)}</dd><dt>Emitente</dt><dd>${esc(ag ? ag.nome : '')}</dd><dt>Alvo</dt><dd>${esc(r.alvo)}</dd><dt>Cultura / estádio</dt><dd>${esc(r.cultura)} · ${esc(r.estadio)}</dd>
      <dt>Modalidade</dt><dd>${esc(r.modalidade || 'aplicação aérea por drone')}</dd><dt>Gota / faixa</dt><dd>${esc(r.gota)} · faixa ${n0(((a.voos || [])[0] || {}).largura || d.cfg.largura)} m</dd>
      <dt>Reentrada / carência</dt><dd>${esc(r.reentradaH)} h · ${esc(r.carenciaD)} dias</dd><dt>Embalagens</dt><dd>tríplice lavagem · devolução</dd></dl>` : '<p class="vazio-p">—</p>'}</article>
  </section>
  ${c ? `<section class="rel-contrato">${ic('contrato')}<p><b>Contratante ${esc(cl ? cl.nome : '')}</b> · ${esc(c.numero)} · ${ha(ar)} × ${brl(c.precoHa)} = <b>${brl(N.valorAp(a))}</b><br><small>${a.cobranca ? `${esc(a.cobranca.nf || 'nota a emitir')} · vence ${dataBr(a.cobranca.vence)} · ${a.cobranca.pago ? 'pago' : 'aguardando pagamento'}` : 'cobrança sai depois do aceite'}</small></p></section>` : ''}
  <section class="rel-aceite">${a.aceite ? `<span class="aceito">${ic('ok')} ACEITO</span><p><b>${esc(a.aceite.nome)}</b><br>${dataBr(a.aceite.em)} às ${esc((a.aceite.em || '').slice(11, 16))} · ${esc(a.aceite.via || '')}${a.lacre ? `<br>código do documento <b class="verde-t">${N.codigoCurto(a.lacre.hash)}</b>` : ''}</p>`
    : a.status === 'concluida' ? `<span class="aguarda">${ic('relogio')} AGUARDANDO O ACEITE</span><p>O produtor confere o relatório e aceita pelo link. Contestação: até ${esc(d.cfg.contestacaoH)} h, com laudo.</p><button type="button" class="bt bt-verde" data-pedir-aceite>${ic('zap')} Pedir o aceite</button>${conta() ? '' : '<button type="button" class="bt" data-aceitar>Simular o aceite</button>'}` : '<p>O aceite do produtor aparece aqui depois que o talhão for encerrado.</p>'}
    <small class="contesta">Contestação: até ${esc(d.cfg.contestacaoH)} h, com laudo.</small></section>
  <details class="rel-det"><summary>Detalhes técnicos (registro lacrado, avisos aos vizinhos, correções, conferência MAPA)</summary>
    <div class="det-grade">
      <div><h3>${ic('lacre')} Registro lacrado</h3>${lacrada ? `<p>Lacrado em ${dataBr(a.lacre.em)} às ${new Date(a.lacre.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} por ${esc(a.lacre.por)}.<br>Impressão digital (SHA-256):<code>${esc(a.lacre.hash)}</code></p><p id="conf-lacre">Conferindo…</p>${a.lacre.servidor ? `<p class="mini-ok">Também guardado no servidor em ${esc(a.lacre.servidor)}.</p>` : ''}` : a.status === 'concluida' ? `<p class="aviso-a">${ic('alerta')} <b>Sem lacre.</b> A aplicação está encerrada, mas o registro lacrado não está neste aparelho: os dados não podem ser conferidos.</p>` : '<p>Ainda não lacrado: o lacre é feito quando o piloto encerra o talhão.</p>'}</div>
      <div><h3>${ic('zap')} Avisos aos vizinhos</h3>${(a.avisos || []).length ? `<ul>${a.avisos.map((x) => { const v = ((f && f.vizinhos) || []).find((y) => y.id === x.vizinhoId) || {}; return `<li>${esc(v.nome || 'vizinho')} · ${dataBr(x.em)} ${esc(x.em.slice(11, 16))} · ${esc(x.via)}</li>`; }).join('')}</ul>` : '<p>Nenhum aviso registrado.</p>'}</div>
      <div><h3>${ic('lapis')} Correções depois do lacre</h3>${(a.correcoes || []).length ? `<ul>${a.correcoes.map((x) => `<li>${dataBr(x.em)} · ${esc(x.quem)}: ${esc(x.campo)} de “${esc(x.de)}” para “${esc(x.para)}” — ${esc(x.motivo)}</li>`).join('')}</ul>` : '<p>Nenhuma. Qualquer correção fica listada aqui, com quem fez e o motivo.</p>'}${lacrada ? '<button type="button" class="bt bt-p" data-corrigir>Corrigir um dado (com motivo)</button>' : ''}</div>
      <div><h3>${ic('receita')} Conferência MAPA</h3>${(() => { const m = N.camposMapa(a); return m.faltam.length ? `<p class="aviso-a">Falta: ${esc(m.faltam.join(', '))}</p><button type="button" class="bt bt-p" data-completar>Completar</button>` : '<p class="mini-ok">Todos os campos do registro conferidos.</p>'; })()}</div>
    </div>
  </details>
  <div class="rel-botoes"><button type="button" class="bt bt-laranja bt-g" data-pdf>${ic('baixar')} Baixar PDF</button><button type="button" class="bt bt-verde bt-g" data-zap>${ic('zap')} Enviar no WhatsApp</button></div>
  </div>`;
}
telaRelatorio.depois = (id) => {
  const a = N.aplicacao(id); if (!a) return;
  const t = N.talhao(a.talhaoId), f = t && N.fazenda(t.fazendaId), el = $('#mapa-rel');
  if (el && t) {
    const m = criarMapa(el, { rolar: false }); mapas.push(m);
    if (f) { perimetroNoMapa(m, f.perimetro); sensiveisNoMapa(m, f.sensiveis, false); }
    talhaoNoMapa(m, t, { opacidade: 0.18, rotulo: false });
    trajetosNoMapa(m, a.voos);
    const cob = N.coberturaAp(a); if (cob && cob.pct < 99.5 && a.status === 'concluida') falhasNoMapa(m, cob.falhas, cob.lado);
    enquadrar(m, [t.pol], 18);
  }
  if (a.lacre && $('#conf-lacre')) N.conferirLacre(a).then((r) => {
    const el2 = $('#conf-lacre'); if (!el2 || !r) return;
    el2.innerHTML = r.igual ? `<span class="mini-ok">${ic('ok')} Conferido agora: os dados batem com o lacre.</span>`
      : !r.retratoIntacto ? `<span class="aviso-r">${ic('alerta')} O próprio lacre foi mexido: o registro não confere.</span>`
      : `<span class="aviso-a">${ic('alerta')} Dados diferentes do lacre${r.correcoes ? ` (${r.correcoes} correção registrada abaixo)` : ' e sem correção registrada'}.</span>`;
  }).catch(() => { const el2 = $('#conf-lacre'); if (el2) el2.textContent = 'Não deu para conferir o lacre neste navegador.'; });
  const c = N.contrato(a.contratoId), cl = c && N.cliente(c.clienteId);
  const resumo = () => `Relatório da aplicação · ${db().empresa.nome}\n${f ? f.nome : ''} · talhão ${t ? t.nome : ''} · ${dataBr(a.dia)} ${a.ini}–${a.fim}\nÁrea aplicada: ${ha(N.areaAp(a))} · calda ${n0(N.caldaAp(a))} L\nProduto: ${(N.produto((N.receita(a.receitaId) || {}).produtoId) || {}).nome || '—'} · receita nº ${(N.receita(a.receitaId) || {}).numero || '—'}\n${(a.pausas || []).length ? `Pausas por clima: ${a.pausas.map((p) => `${p.ini}–${p.fim}`).join(', ')}\n` : ''}${a.lacre ? `Código do documento: ${N.codigoCurto(a.lacre.hash)}\n` : ''}O PDF completo segue em anexo.`;
  $('[data-pdf]') && $('[data-pdf]').addEventListener('click', () => { document.title = `Relatório ${t ? t.nome : ''} ${dataBr(a.dia)}`; window.print(); });
  $('[data-zap]') && $('[data-zap]').addEventListener('click', () => window.open(wa(cl && cl.tel, resumo()), '_blank', 'noopener'));
  $('[data-pedir-aceite]') && $('[data-pedir-aceite]').addEventListener('click', () => window.open(wa(cl && cl.tel, `${resumo()}\n\nPara aceitar, responda ACEITO. Contestação em até ${db().cfg.contestacaoH} h, com laudo.`), '_blank', 'noopener'));
  $('[data-aceitar]') && $('[data-aceitar]').addEventListener('click', () => registrarAceite(a));
  $('[data-kml-trajeto]') && $('[data-kml-trajeto]').addEventListener('click', () => {
    const pm = (a.voos || []).filter((v) => v.linha && v.linha.length).map((v) => `<Placemark><name>${esc((N.drone(v.droneId) || {}).nome)}</name><LineString><coordinates>${v.linha.map((p) => `${p[1]},${p[0]},0`).join(' ')}</coordinates></LineString></Placemark>`).join('');
    N.baixar(`trajeto-${t.nome}-${a.dia}.kml`, `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${pm}</Document></kml>`, 'application/vnd.google-earth.kml+xml');
  });
  $('[data-corrigir]') && $('[data-corrigir]').addEventListener('click', () => corrigir(a));
  $('[data-completar]') && $('[data-completar]').addEventListener('click', () => completarMapa(a));
};
function registrarAceite(a) {
  const c = N.contrato(a.contratoId), cl = c && N.cliente(c.clienteId);
  abrir(`${cab('Registrar o aceite do produtor')}<form class="form" id="f-ac"><label>Quem aceitou<input name="nome" required value="${esc(cl ? cl.contato || cl.nome : '')}"></label>
    <label>Como<select name="via"><option>respondeu ACEITO no WhatsApp</option><option>assinou o relatório impresso</option><option>aceitou pelo link</option></select></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-verde">Registrar</button></div></form>`, (j) => $('#f-ac', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target);
    a.aceite = { nome: o.nome, via: o.via, em: new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16) };
    if (!a.cobranca) a.cobranca = { valor: 0, nf: '', vence: diaMais(hoje(), (c && c.clausulas && c.clausulas.pagamentoDias) || db().cfg.pagamentoDias), pago: false };
    registrar(`registrou o aceite de ${N.nomeTalhao(N.talhao(a.talhaoId))}`); salvar(); fechar(); toast('Aceite registrado. A cobrança foi liberada.'); mostra();
  }));
}
function corrigir(a) {
  const campos = (a.voos || []).map((v, i) => [`calda_${i}`, `Calda do ${(N.drone(v.droneId) || {}).nome} (L)`, v.caldaL]).concat([['produtoL', a.produtoEstimado ? 'Total de produto (L, hoje estimado)' : 'Total de produto (L)', a.produtoL || '']]);
  abrir(`${cab('Corrigir um dado', 'O registro original continua lacrado. A correção fica listada no relatório, com o motivo.')}<form class="form" id="f-co">
    <label>Dado<select name="campo">${campos.map((x) => `<option value="${x[0]}">${esc(x[1])} · hoje ${esc(x[2])}</option>`).join('')}</select></label>
    <label>Valor certo<input name="valor" inputmode="decimal" required></label><label>Motivo<input name="motivo" required placeholder="ex.: conferido no medidor do tanque"></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Corrigir</button></div></form>`, (j) => $('#f-co', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target), x = campos.find((c) => c[0] === o.campo), novo = num(o.valor);
    if (o.campo.startsWith('calda_')) a.voos[+o.campo.slice(6)].caldaL = novo; else { a.produtoL = novo; a.produtoEstimado = false; }
    (a.correcoes = a.correcoes || []).push({ em: new Date().toISOString(), quem: N.quem(), campo: x[1], de: String(x[2]), para: String(novo), motivo: o.motivo });
    registrar(`corrigiu ${x[1]} em ${N.nomeTalhao(N.talhao(a.talhaoId))}`); salvar(); fechar(); toast('Correção registrada.'); mostra();
  }));
}
function completarMapa(a) {
  const m = N.camposMapa(a);
  abrir(`${cab('Completar o registro', 'Os campos que faltam para o relatório do MAPA.')}<form class="form" id="f-cm">${m.faltam.map((x, i) => `<label>${esc(x)}<input name="c${i}" required></label>`).join('')}
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-verde">Salvar</button></div></form>`, (j) => $('#f-cm', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target);
    a.complementos = Object.assign(a.complementos || {}, Object.fromEntries(m.faltam.map((x, i) => [x, o['c' + i]])));
    a.faltando = (a.faltando || []).filter((x) => !m.faltam.map((y) => y.toLowerCase()).includes(x.toLowerCase()));
    registrar(`completou o registro MAPA de ${N.nomeTalhao(N.talhao(a.talhaoId))}`); salvar(); fechar(); toast('Registro completo.'); mostra();
  }));
}

// ---------------------------------------------------------------- MODO PILOTO (celular, no campo)
function telaPiloto(id) {
  const d = db(), h = hoje();
  let a = id && N.aplicacao(id);
  if (!a) a = d.aplicacoes.find((x) => x.dia === h && (x.status === 'andamento' || x.status === 'pausada')) || d.aplicacoes.filter((x) => x.dia >= h && x.status === 'agendada').sort((x, y) => (x.dia + x.ini).localeCompare(y.dia + y.ini))[0];
  if (!a) return `${topo('Modo piloto', '')}<section class="bloco"><p class="vazio-p">Nenhuma aplicação de hoje para voar. <a href="#agenda">Abrir a agenda</a></p></section>`;
  const t = N.talhao(a.talhaoId), f = t && N.fazenda(t.fazendaId), r = N.receita(a.receitaId), p = r && N.produto(r.produtoId), at = N.areaTalhao(t), ar = N.areaAp(a), cal = N.caldaAp(a);
  const reg = N.regularidade(), pil = (a.equipe || []).concat((a.voos || []).map((v) => v.pilotoId)).map(N.pessoa).filter(Boolean);
  const caarRuim = pil.filter((x) => x.vence && N.diasAte(x.vence) < 0), viz = (f && f.vizinhos) || [], nAvisados = avisadosDe(a, viz), avisosOk = !viz.length || nAvisados >= viz.length;
  const trava = !r ? 'Sem receita agronômica: a OS está travada.' : caarRuim.length ? `CAAR vencido: ${caarRuim.map((x) => x.nome).join(', ')}.` : '';
  const drs = [...new Set((a.drones || []).concat((a.voos || []).map((v) => v.droneId)))].map(N.drone).filter(Boolean);
  const outras = d.aplicacoes.filter((x) => x.dia === h && x.id !== a.id && x.status !== 'concluida');
  return `<div class="piloto">
  <header class="pl-topo"><a href="#hoje" class="pl-voltar" aria-label="Voltar">‹</a><div><b>${esc(N.nomeTalhao(t))}</b><small>${esc(t.cultura)} · ${esc(p ? p.nome : 'sem produto')}${r ? ` · ${n2(r.dose)} L/ha · calda ${n0(r.calda)} L/ha · receita ${esc(r.numero)}` : ''}</small></div><button type="button" class="bt-aa" data-letra aria-label="Tamanho da letra">Aa</button></header>
  ${navigator.onLine ? '' : `<p class="aviso-a">${ic('sinal')} Sem internet: o que você registrar fica guardado no aparelho e sobe quando o sinal voltar.</p>`}
  ${trava ? `<p class="trava">${ic('lacre')} ${esc(trava)}</p>` : ''}
  <section class="pl-prog"><div class="mapa mapa-pl" id="mapa-pl"></div><div><small>Progresso da aplicação</small><b class="pl-pct">${n0(at ? Math.min(100, ar / at * 100) : 0)}%</b><span><b>${n1(ar)}</b> de ${ha(at)}</span><small>calda ${n0(cal)} L</small><div class="barra"><i style="width:${Math.min(100, at ? ar / at * 100 : 0)}%"></i></div></div></section>
  <section class="pl-clima" id="pl-clima"><div class="pl-cl-tit">${ic('vento')} <b>CLIMA</b> <small id="pl-fonte">carregando…</small></div><div class="pl-cl-grade" id="pl-cl-grade"></div><p class="pl-faixa">${ic('arvore')} ${f && f.sensiveis && f.sensiveis.length ? esc(distanciasSensiveis(t, f.sensiveis).slice(0, 2).map((x) => `${x.s.nome} a ${x.d < 1000 ? n0(x.d) + ' m' : n1(x.d / 1000) + ' km'}`).join(' · ')) : 'Sem áreas sensíveis cadastradas'}</p></section>
  <div class="pl-sinal" id="pl-sinal">…</div>
  <section class="pl-check"><h3>Antes de voar</h3>
    <p class="${r ? 'ok' : 'nao'}">${ic(r ? 'ok' : 'alerta')} Receita agronômica ${r ? `nº ${esc(r.numero)}` : 'faltando'}</p>
    <p class="${reg.ok ? 'ok' : 'nao'}">${ic(reg.ok ? 'ok' : 'alerta')} Registros e CAAR ${reg.ok ? 'em dia' : 'com pendência'}</p>
    ${viz.length ? `<p class="${avisosOk ? 'ok' : 'nao'}">${ic(avisosOk ? 'ok' : 'alerta')} Vizinhos avisados (${nAvisados} de ${viz.length}) ${avisosOk ? '' : '<button type="button" class="link" data-avisar-pl>avisar agora</button>'}</p>` : ''}
    ${p && p.abelhas ? `<p class="nao">${ic('abelha')} Produto tóxico para abelhas: confira os apiários vizinhos e prefira o fim da tarde.</p>` : ''}
  </section>
  ${a.status === 'concluida' ? (a.lacre ? `<p class="mini-ok pl-ok">${ic('ok')} Talhão encerrado às ${esc(a.fim)} e lacrado. <a href="#aplicacao/${esc(a.id)}">Ver o relatório</a></p>` : `<p class="aviso-a pl-ok">${ic('alerta')} Talhão encerrado às ${esc(a.fim)}, mas sem lacre neste aparelho. <a href="#aplicacao/${esc(a.id)}">Ver o relatório</a></p>`) : `
  <section class="pl-drones">${(drs.length ? drs : d.drones.slice(0, 1)).map((x) => { const vs = (a.voos || []).filter((v) => v.droneId === x.id), cl = vs.reduce((s, v) => s + (+v.caldaL || 0), 0); return `<article class="pl-dr"><header><b>${esc(x.nome)}</b> <span>${esc((N.pessoa((vs[0] || {}).pilotoId || (a.equipe || [])[0]) || {}).nome || '')}</span>${vs.length ? chip('voando', 'verde') : chip('pronto para decolar', 'claro')}</header>
    <p>${ic('bateria')} ${esc(x.baterias)} baterias · tanque ${esc(x.tanque)} L · ${vs.length} voo(s) · ${n0(cl)} L de calda</p>
    <div class="pl-bts"><button type="button" class="bt bt-verde bt-g" data-voo="${esc(x.id)}" ${trava ? 'disabled' : ''}>${ic('mais1')} Registrar voo</button><button type="button" class="bt bt-laranja bt-g" data-arquivo="${esc(x.id)}" ${trava ? 'disabled' : ''}>${ic('baixar')} Trajeto do drone</button></div></article>`; }).join('')}</section>
  <div class="pl-fim"><button type="button" class="bt bt-laranja bt-g" data-pausa>${ic('pausa')} ${a.status === 'pausada' ? 'Retomar' : 'Pausar por clima'}</button><button type="button" class="bt bt-claro bt-g" data-encerrar ${trava || !(a.voos || []).length ? 'disabled' : ''}>${ic('lacre')} Encerrar talhão</button></div>
  <input type="file" id="pl-file" accept=".kml,.kmz,.csv,.geojson,.json,.zip" hidden>`}
  ${outras.length ? `<p class="pl-outras">Outras frentes hoje: ${outras.map((x) => `<a href="#piloto/${esc(x.id)}">${esc(N.nomeTalhao(N.talhao(x.talhaoId)))}</a>`).join(' · ')}</p>` : ''}
  </div>`;
}
telaPiloto.depois = (id) => {
  const d = db(); let a = id && N.aplicacao(id);
  if (!a) { const h = hoje(); a = d.aplicacoes.find((x) => x.dia === h && (x.status === 'andamento' || x.status === 'pausada')) || d.aplicacoes.filter((x) => x.dia >= h && x.status === 'agendada').sort((x, y) => (x.dia + x.ini).localeCompare(y.dia + y.ini))[0]; }
  if (!a) return;
  const t = N.talhao(a.talhaoId), el = $('#mapa-pl');
  if (el && t) { const m = criarMapa(el, { rolar: false }); mapas.push(m); talhaoNoMapa(m, t, { opacidade: 0.15, rotulo: false }); trajetosNoMapa(m, a.voos); enquadrar(m, [t.pol], 8); }
  climaPiloto(a);
  $('[data-avisar-pl]') && $('[data-avisar-pl]').addEventListener('click', () => avisarVizinhos(a));
  $$('[data-voo]').forEach((b) => b.addEventListener('click', () => registrarVoo(a, b.dataset.voo)));
  $$('[data-arquivo]').forEach((b) => b.addEventListener('click', () => { const fi = $('#pl-file'); fi.dataset.drone = b.dataset.arquivo; fi.click(); }));
  $('#pl-file') && $('#pl-file').addEventListener('change', async (e) => {
    const fi = e.target, arq = fi.files[0]; if (!arq) return;
    try { const r = await lerArquivo(arq); const l = r.linhas.sort((x, y) => y.linha.length - x.linha.length)[0]; if (!l) throw new Error('Esse arquivo não tem trajeto (linha). Exporte o registro do voo em KML.'); registrarVoo(a, fi.dataset.drone, { linha: l.linha, arquivo: arq.name }); } catch (x) { toast(x.message, true); }
    fi.value = '';
  });
  $('[data-pausa]') && $('[data-pausa]').addEventListener('click', () => {
    const agora = N.agoraHM();
    if (a.status === 'pausada') { const p = (a.pausas || []).find((x) => !x.fim); if (p) p.fim = agora; a.status = 'andamento'; registrar(`retomou ${N.nomeTalhao(t)}`); salvar(); toast('Retomada.'); mostra(); return; }
    abrir(`${cab('Pausar por clima')}<form class="form" id="f-pa"><label>Motivo<select name="m"><option>vento acima do limite</option><option>rajada</option><option>Delta T fora da faixa</option><option>chuva</option><option>outro</option></select></label><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Pausar</button></div></form>`,
      (j) => $('#f-pa', j).addEventListener('submit', (ev) => { ev.preventDefault(); (a.pausas = a.pausas || []).push({ ini: agora, fim: '', motivo: lerForm(ev.target).m }); a.status = 'pausada'; registrar(`pausou ${N.nomeTalhao(t)} por clima`); salvar(); fechar(); toast('Pausa registrada com a hora.'); mostra(); }));
  });
  $('[data-encerrar]') && $('[data-encerrar]').addEventListener('click', () => confirmar('Encerrar o talhão?', 'O registro é lacrado agora: depois disso, qualquer correção fica listada no relatório com o motivo.', 'Encerrar e lacrar', async () => {
    a.fim = N.agoraHM(); a.status = 'concluida'; (a.pausas || []).forEach((p) => { if (!p.fim) p.fim = a.fim; });
    // sem o total de produto anotado, fica a estimativa pela receita, marcada como estimada (não confere a dose)
    const r = N.receita(a.receitaId); if (r && !a.produtoL) { a.produtoL = Math.round(N.areaAp(a) * r.dose * 10) / 10; a.produtoEstimado = true; }
    await N.lacrar(a); registrar(`encerrou e lacrou ${N.nomeTalhao(t)}`); salvar(); toast('Talhão encerrado e lacrado.'); ir('aplicacao/' + a.id);
  }));
};
async function climaPiloto(a) {
  const t = N.talhao(a.talhaoId), c = t && centro(t.pol), grade = $('#pl-cl-grade'), sinal = $('#pl-sinal'), fonte = $('#pl-fonte');
  let cl;
  if (conta() && c) { try { cl = await climaAgora(c[0], c[1]); fonte.textContent = `previsão para o ponto do talhão · ${cl.h}`; } catch (e) { cl = null; } }
  if (!cl) { const ult = (a.clima || []).slice(-1)[0] || { vento: 9, rajada: 11, dir: 45, temp: 27, ur: 61 }; cl = Object.assign({}, ult, { dt: deltaT(ult.temp, ult.ur) }); fonte.textContent = conta() ? 'sem conexão: último registro' : 'exemplo da demonstração'; }
  const f = db().cfg, cx = (rot, val, sub, ok) => `<div class="pl-cx ${ok ? '' : 'ruim'}"><small>${rot}</small><b>${val}</b><span>${sub}</span></div>`;
  grade.innerHTML = cx('Vento', `${n0(cl.vento)} km/h`, `de ${rumo(cl.dir || 0)} · faixa ${esc(f.ventoMin)}–${esc(f.ventoMax)}`, cl.vento <= f.ventoMax && cl.vento >= f.ventoMin) + cx('Umidade', `${n0(cl.ur)}%`, `mín. ${esc(f.umidMin)}%`, cl.ur >= f.umidMin)
    + cx('Temp.', `${n0(cl.temp)} °C`, `máx. ${esc(f.tempMax)} °C`, cl.temp <= f.tempMax) + cx('Delta T', `${n1(cl.dt)} °C`, `ideal ${esc(f.deltaMin)}–${esc(f.deltaMax)} °C`, cl.dt >= f.deltaMin && cl.dt <= f.deltaMax);
  const rg = N.regraClima(cl);
  sinal.className = 'pl-sinal ' + (rg.pode ? 'pode' : 'nao');
  sinal.innerHTML = rg.pode ? `${ic('ok')} PODE VOAR` : `${ic('pausa')} NÃO VOE AGORA <small>${esc(rg.motivos.join(' · '))}</small>`;
  // guarda a leitura na série da aplicação (no máximo uma a cada 5 minutos)
  if (a.status === 'andamento' && conta()) { const ult = (a.clima || []).slice(-1)[0]; if (!ult || N.horaMin(N.agoraHM()) - N.horaMin(ult.h) >= 5) { (a.clima = a.clima || []).push({ h: N.agoraHM(), vento: cl.vento, rajada: cl.rajada, dir: cl.dir, temp: cl.temp, ur: cl.ur, dt: cl.dt, fonte: 'Open-Meteo' }); salvar(); } }
}
function registrarVoo(a, droneId, pre) {
  pre = pre || {}; const d = db(), r = N.receita(a.receitaId), t = N.talhao(a.talhaoId);
  const pils = d.pessoas.filter((p) => p.funcao === 'piloto');
  const areaLinha = pre.linha ? Math.round(N.comprimentoLinha(pre.linha) * (d.cfg.largura) / 10000 * 10) / 10 : '';
  abrir(`${cab('Registrar voo', `${(N.drone(droneId) || {}).nome || ''} · ${N.nomeTalhao(t)}`)}<form class="form" id="f-voo">
    ${pre.linha ? `<p class="mini-ok">${ic('ok')} Trajeto lido de ${esc(pre.arquivo)}: ${pre.linha.length} pontos (~${n1(areaLinha)} ha de passada).</p>` : '<p class="dica">Tem o arquivo do voo (KML do SmartFarm ou do controle)? Use “Trajeto do drone”: a área sai sozinha e a cobertura aparece no mapa.</p>'}
    <label>Piloto<select name="piloto">${pils.map((p) => `<option value="${esc(p.id)}" ${(a.equipe || [])[0] === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
    <div class="duas"><label>Início<input type="time" name="ini" value="${esc(a.voos && a.voos.length ? N.agoraHM() : a.ini || N.agoraHM())}"></label><label>Fim<input type="time" name="fim" value="${N.agoraHM()}"></label></div>
    <div class="duas"><label>Calda usada (L)<input name="calda" inputmode="decimal" required placeholder="ex.: 380"></label><label>Área (ha) ${pre.linha ? '<small>(pelo trajeto)</small>' : ''}<input name="area" inputmode="decimal" ${pre.linha ? 'disabled' : 'required'} value="${numIn(areaLinha)}"></label></div>
    <div class="duas"><label>Largura da faixa (m)<input name="largura" inputmode="decimal" value="${numIn(d.cfg.largura)}"></label><label>Altura de voo (m)<input name="altura" inputmode="decimal" value="3,5"></label></div>
    ${r ? `<p class="dica">Pela receita: ${n0(r.calda)} L/ha de calda.</p>` : ''}
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-verde">Salvar voo</button></div></form>`, (j) => $('#f-voo', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target);
    const v = { id: uid('v'), droneId, pilotoId: o.piloto, ini: o.ini, fim: o.fim, minutos: Math.max(1, N.horaMin(o.fim) - N.horaMin(o.ini)), caldaL: num(o.calda), largura: num(o.largura) || d.cfg.largura, altura: num(o.altura), linha: pre.linha || [], areaHa: pre.linha ? null : num(o.area), origem: pre.linha ? 'arquivo' : 'manual', arquivo: pre.arquivo || '' };
    (a.voos = a.voos || []).push(v); if (a.status === 'agendada') { a.status = 'andamento'; if (!a.ini) a.ini = o.ini; }
    const r2 = N.receita(a.receitaId); const cd = N.conferenciaDose(a);
    registrar(`registrou voo do ${(N.drone(droneId) || {}).nome} em ${N.nomeTalhao(t)}`); salvar(); fechar();
    toast(cd && !cd.ok && r2 ? `Atenção: ${n1(cd.caldaHa)} L/ha de calda contra ${n0(r2.calda)} L/ha da receita.` : 'Voo registrado.', cd && !cd.ok); mostra();
  }));
}

// ---------------------------------------------------------------- início
async function iniciar() {
  N.aplicarLetra();
  if (window.veltriaConta) document.body.classList.add('na-conta');
  const r = $('#recomecar'); if (r) r.addEventListener('click', () => confirmar('Recomeçar a demonstração?', 'Os dados de exemplo voltam ao começo neste aparelho.', 'Recomeçar', () => { localStorage.removeItem(N.CHAVE); location.replace(location.pathname + '?novo=1#hoje'); }));
  // exemplo: lacra as aplicações concluídas na primeira abertura (o lacre precisa do SHA-256 do navegador)
  let mudou = false;
  try {
    const pend = db().aplicacoes.filter((a) => a.lacrar && !a.lacre);
    for (const a of pend) { await N.lacrar(a); delete a.lacrar; mudou = true; }
    // lacres das versões antigas passam para o retrato compacto (sem guardar o trajeto duas vezes)
    for (const a of db().aplicacoes.filter((x) => x.lacre && x.lacre.v !== 2)) if (await N.migrarLacre(a)) mudou = true;
  } catch (e) { console.error(e); }
  if (mudou) salvar();
  if (!location.hash) history.replaceState(null, '', '#hoje');
  mostra();
  window.addEventListener('online', () => { if (document.body.dataset.tela === 'piloto') mostra(); });
  window.addEventListener('offline', () => { if (document.body.dataset.tela === 'piloto') mostra(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
// ---------------------------------------------------------------- instalar o app (ícone na tela, abre sem a barra do navegador)
let pedidoInst = null;
const instalado = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const marcaInstalar = () => $$('[data-instalar]').forEach((b) => { b.hidden = instalado(); });
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedidoInst = e; });
addEventListener('appinstalled', () => { pedidoInst = null; toast('Hersa instalado. Abra pelo ícone na tela.'); marcaInstalar(); });
function instalar() {
  if (instalado()) { toast('O Hersa já está instalado neste aparelho.'); return; }
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), android = /Android/i.test(ua);
  const passos = ios ? [['Abra no Safari', 'O iPhone só instala pelo Safari.'], ['Toque em Compartilhar', 'O quadrado com a seta para cima, na barra de baixo.'], ['Adicionar à Tela de Início', 'Role a lista, toque nessa opção e depois em Adicionar.']]
    : android ? [['Abra no Chrome', 'Use o Chrome do celular.'], ['Toque nos três pontinhos', 'No canto de cima, à direita.'], ['Instalar app', 'Ou “Adicionar à tela inicial”. Confirme em Instalar.']]
    : [['Abra no Chrome ou no Edge', 'No computador do escritório.'], ['Clique no ícone de instalar', 'No fim da barra de endereço (um monitor com uma seta).'], ['Instalar', 'O Hersa abre na própria janela, com ícone na área de trabalho.']];
  abrir(`${cab('Instalar o Hersa', 'Vira um aplicativo com ícone e abre sem a barra do navegador. No campo, o piloto abre mesmo com o sinal fraco.')}
    ${pedidoInst ? '<button type="button" class="bt bt-verde" data-inst-ja style="width:100%;margin-bottom:10px">Instalar agora</button><p class="dica">Ou pelo passo a passo:</p>' : ''}
    <ol class="inst-passos">${passos.map(([t, d]) => `<li><b>${esc(t)}</b><br><span>${esc(d)}</span></li>`).join('')}</ol>
    <p class="dica">Instale no computador do escritório e no celular de cada piloto. Na conta, todos veem os mesmos dados.</p><div class="j-acoes"><button type="button" class="bt" data-fechar>Fechar</button></div>`, (j) => {
    const b = $('[data-inst-ja]', j); if (b) b.addEventListener('click', async () => { const p = pedidoInst; pedidoInst = null; fechar(); if (p) { p.prompt(); try { await p.userChoice; } catch (e) { /* ignora */ } } marcaInstalar(); });
  });
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-instalar]')) { e.preventDefault(); instalar(); } });
marcaInstalar();
if (/[?&]instalar\b/.test(location.search)) setTimeout(instalar, 600);

iniciar();
export { mostra };
