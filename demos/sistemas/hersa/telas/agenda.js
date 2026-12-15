// Hersa · Agenda (#agenda): próximas aplicações, agendar, reagendar e avisar os vizinhos.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, ha, dataBr, dataCurta, quando, hoje, diaMais, topo, abrir, fechar, cab, toast, lerForm, wa, uid, salvar, registrar } from '../nucleo.js';
import { registrarTela, ir, mostra } from './roteador.js';
import { db, avisadosDe, stAp, janelaDe } from './_comum.js';

function telaAgenda() {
  const d = db(), h = hoje();
  const prox = d.aplicacoes.filter((a) => a.dia >= h && (a.status === 'agendada' || a.status === 'andamento' || a.status === 'pausada')).sort((a, b) => (a.dia + a.ini).localeCompare(b.dia + b.ini));
  const dias = [...new Set(prox.map((a) => a.dia))];
  return `${topo('Agenda', '· próximas aplicações', `<button type="button" class="bt bt-laranja" data-nova-ap>${ic('mais1')} Agendar aplicação</button>`)}
  ${dias.length ? dias.map((dia) => `<section class="bloco"><header class="bloco-cab">${ic('agenda')}<h2>${esc(quando(dia))}</h2><small>${dataBr(dia)}</small></header>
    <div class="ag-lista">${prox.filter((a) => a.dia === dia).map(cartaoAgenda).join('')}</div></section>`).join('')
    : '<section class="bloco"><p class="vazio-p">Nenhuma aplicação marcada. Use “Agendar aplicação”.</p></section>'}`;
}
const depoisAgenda = () => {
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
      (a.avisos = a.avisos || []).push({ vizinhoId: b.dataset.viz, em: N.agoraLocal(N.fusoAp(a)), emUTC: N.agoraUTC(), via: 'WhatsApp' });
      registrar(`avisou vizinho da aplicação ${N.nomeTalhao(t)}`); salvar(); setTimeout(() => avisarVizinhos(a), 300);
    }));
  });
}

registrarTela('agenda', telaAgenda, { depois: depoisAgenda });
