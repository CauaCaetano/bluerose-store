// Hersa · Contratos (#contratos e #contratos/<id>): carteira, assinatura, cláusulas, execução e contrato para imprimir.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, n0, n1, n2, ha, brl, dataBr, hoje, diaMais, topo, abrir, fechar, cab, toast, lerForm, num, numIn, wa, uid, salvar, registrar } from '../nucleo.js';
import { registrarTela, ir, mostra } from './roteador.js';
import { db, opt } from './_comum.js';
import { novaAplicacao } from './agenda.js';

function telaContratos(sel) {
  const d = db(), filtro = sessionStorage.getItem('faixa-filtro-ct') || '';
  const conta2 = (s) => d.contratos.filter((c) => c.status === s).length;
  const ass = d.contratos.filter((c) => ['assinado', 'andamento', 'concluido', 'encerrado'].includes(c.status)), neg = d.contratos.filter((c) => ['proposta', 'aguardando'].includes(c.status));
  const tot = ass.reduce((o, c) => { const k = N.contaContrato(c); o.valor += k.valor; o.area += c.areaHa; o.feito += k.feito; o.rec += k.recebido; o.arec += k.aReceber; return o; }, { valor: 0, area: 0, feito: 0, rec: 0, arec: 0 });
  const vis = (l) => l.filter((c) => !filtro || c.status === filtro);
  const ct = N.contrato(sel) || vis(ass)[0] || vis(neg)[0];
  const linha = (c) => {
    const k = N.contaContrato(c), cl = N.cliente(c.clienteId), st = N.STATUS_CT[c.status];
    const assinou = ['proposta', 'aguardando'].includes(c.status);
    return `<tr class="${ct && ct.id === c.id ? 'sel' : ''}" data-ct="${esc(c.id)}" tabindex="0" aria-label="Abrir o contrato ${esc(c.numero)}"${ct && ct.id === c.id ? ' aria-current="true"' : ''}><td class="nw"><b>${esc(c.numero)}</b></td><td><b>${esc(cl ? cl.nome : '—')}</b></td><td>${esc(c.cultura)}</td><td class="num">${n1(c.areaHa)} ha</td>
    <td>${assinou ? '—' : `${n1(k.feito)} ha <small>(${n0(k.pct)}%)</small><div class="barra p"><i data-larg="${Math.min(100, k.pct)}"></i></div>`}</td><td class="num">${n2(c.precoHa)}</td><td class="num">${brl(k.valor)}</td>
    <td>${chip(st[0], st[1])}<small class="sub-st">${c.status === 'aguardando' ? `enviado há ${Math.max(0, -N.diasAte(c.enviado || hoje()))} dias · até ${dataBr(c.limite || '')}` : c.status === 'concluido' ? `a receber ${brl(k.aReceber)}` : c.status === 'encerrado' ? 'pago' : c.status === 'andamento' ? 'aplicação em curso' : c.status === 'proposta' ? 'rascunho' : ''}</small></td></tr>`;
  };
  return `${topo('Contratos', `· safra ${hoje().slice(0, 4)}/${String(+hoje().slice(2, 4) + 1)}`, `<button type="button" class="bt bt-laranja" data-novo-ct>${ic('mais1')} Novo contrato</button>`)}
  <div class="filtros">${Object.entries(N.STATUS_CT).map(([k, v]) => `<button type="button" class="filtro f-${v[1]} ${filtro === k ? 'ativo' : ''}" data-filtro-ct="${k}">${v[0]} <b>${conta2(k)}</b></button>`).join('')}${filtro ? '<button type="button" class="filtro" data-filtro-ct="">Todos</button>' : ''}</div>
  <section class="kpis kpis4">
    <div class="kpi">${ic('contrato', 'kpi-ic')}<div><small>Carteira assinada</small><b>${brl(tot.valor)}</b><span>${n1(tot.area)} ha</span></div></div>
    <div class="kpi">${ic('talhao', 'kpi-ic')}<div><small>Cumprido</small><b class="laranja">${ha(tot.feito)}</b><span>(${n0(tot.area ? tot.feito / tot.area * 100 : 0)}%) · falta ${ha(Math.max(0, tot.area - tot.feito))}</span></div></div>
    <div class="kpi">${ic('dinheiro', 'kpi-ic')}<div><small>Recebido</small><b>${brl(tot.rec)}</b></div></div>
    <div class="kpi"><div><small>A receber</small><b>${brl(tot.arec)}</b><span>faturado na safra: ${brl(tot.rec + tot.arec)}</span></div></div>
  </section>
  <div class="ct-grade">
    <section class="bloco"><div class="tabela-rola"><table class="tabela tabela-ct"><thead><tr><th>Nº</th><th>Contratante</th><th>Cultura</th><th class="num">Área</th><th>Cumprido</th><th class="num">R$/ha</th><th class="num">Valor</th><th>Situação</th></tr></thead>
      <tbody><tr class="grupo"><td colspan="8">Assinados (${ass.length})</td></tr>${vis(ass).map(linha).join('')}<tr class="grupo"><td colspan="8">Em negociação (${neg.length}) — não entram na carteira</td></tr>${vis(neg).map(linha).join('')}</tbody></table></div>
      <p class="total-ct"><b>Total assinado (${ass.length}):</b> ${ha(tot.area)} · ${ha(tot.feito)} cumpridos · <b>${brl(tot.valor)}</b></p></section>
    ${ct ? detalheContrato(ct) : ''}
  </div>`;
}
function detalheContrato(c) {
  const k = N.contaContrato(c), cl = N.cliente(c.clienteId), st = N.STATUS_CT[c.status], cla = c.clausulas || {};
  const prox = db().aplicacoes.filter((a) => a.contratoId === c.id && a.status === 'agendada').sort((a, b) => a.dia.localeCompare(b.dia))[0];
  return `<aside class="ct-det"><header><h2>${ic('contrato')} ${esc(c.numero)}</h2>${chip(st[0], st[1])}</header>
    <div class="ct-sec"><h3>${ic('lapis')} Assinatura</h3>${c.assinado ? `<p>${ic('ok', 'verde-t')} <b>Assinado pelo ${esc(c.assinado.via)} em ${dataBr(c.assinado.em)}</b><br>${esc(c.assinado.por)}</p>` : c.status === 'aguardando' ? `<p>Enviado para assinatura em ${dataBr(c.enviado)}; prazo ${dataBr(c.limite)}.</p><div class="ct-bts"><button type="button" class="bt bt-p" data-reenviar="${esc(c.id)}">${ic('zap')} Reenviar</button><button type="button" class="bt bt-p bt-verde" data-assinar="${esc(c.id)}">Marcar como assinado</button></div>` : `<p>Rascunho. Revise e envie para o contratante assinar (gov.br ou impresso).</p><button type="button" class="bt bt-p bt-laranja" data-enviar-ct="${esc(c.id)}">${ic('zap')} Enviar para assinatura</button>`}</div>
    <div class="ct-sec"><h3>${ic('receita')} Cláusulas-chave</h3><p>${ic('ok', 'verde-t')} <b>Clima:</b> pausa sem custo se vento > ${esc(cla.ventoMax || 12)} km/h ou ΔT > ${esc(cla.deltaMax || 8)} °C</p><p>${ic('ok', 'verde-t')} <b>Pagamento:</b> ${brl(c.precoHa)}/ha, ${esc(cla.pagamentoDias || 15)} dias após cada aceite</p><p>${ic('ok', 'verde-t')} <b>Base da cobrança:</b> área aplicada medida pelo trajeto do drone</p><p>${ic('ok', 'verde-t')} <b>Produto e embalagens:</b> ${esc(cla.produto || 'por conta do contratante')}</p></div>
    <div class="ct-sec"><h3>${ic('drone')} Execução</h3><p><b>${n1(k.feito)} de ${n1(c.areaHa)} ha feitos (${n0(k.pct)}%)</b></p><div class="barra"><i data-larg="${Math.min(100, k.pct)}"></i></div>
      <p>${ic('ok', 'verde-t')} Recebido <b>${brl(k.recebido)}</b> · a receber ${brl(k.aReceber)}</p>${prox ? `<p>${ic('agenda', 'laranja')} <b>Próxima:</b> ${esc(N.talhao(prox.talhaoId).nome)} em ${dataBr(prox.dia)}</p>` : ''}
      ${['assinado', 'andamento'].includes(c.status) ? `<button type="button" class="bt bt-p" data-agendar-ct="${esc(c.id)}">${ic('mais1')} Agendar aplicação</button>` : ''}${c.status === 'andamento' && k.pct >= 99 ? `<button type="button" class="bt bt-p" data-concluir-ct="${esc(c.id)}">Marcar como concluído</button>` : ''}${c.status === 'concluido' && !k.aReceber ? `<button type="button" class="bt bt-p" data-encerrar-ct="${esc(c.id)}">Encerrar</button>` : ''}</div>
    ${(c.aditivos || []).length ? `<div class="ct-sec"><h3>Aditivos</h3>${c.aditivos.map((x) => `<p>${dataBr(x.em)} · ${esc(x.texto)}</p>`).join('')}</div>` : ''}
    <div class="ct-bts3"><button type="button" class="bt" data-ver-ct="${esc(c.id)}">${ic('baixar')} Ver contrato (PDF)</button><button type="button" class="bt" data-aditivo="${esc(c.id)}">${ic('lapis')} Aditivo</button><a class="bt bt-verde" target="_blank" rel="noopener" href="${wa(cl && cl.tel, `Olá, ${cl ? cl.contato || cl.nome : ''}. Segue o resumo do contrato ${c.numero}: ${n1(c.areaHa)} ha de ${c.cultura} a ${brl(c.precoHa)}/ha. Feito até agora: ${n1(k.feito)} ha (${n0(k.pct)}%). ${db().empresa.nome}`)}">${ic('zap')} Enviar ao produtor</a></div>
  </aside>`;
}
const depoisContratos = () => {
  $$('[data-filtro-ct]').forEach((b) => b.addEventListener('click', () => { sessionStorage.setItem('faixa-filtro-ct', b.dataset.filtroCt); mostra(); }));
  $$('[data-ct]').forEach((tr) => { const vai = () => ir('contratos/' + tr.dataset.ct); tr.addEventListener('click', vai); tr.addEventListener('keydown', (e) => { if (e.target === tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); vai(); } }); });
  $('[data-novo-ct]') && $('[data-novo-ct]').addEventListener('click', () => novoContrato());
  const um = (sel, f) => $$(sel).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); f(N.contrato(Object.values(b.dataset)[0])); }));
  um('[data-enviar-ct]', (c) => { c.status = 'aguardando'; c.enviado = hoje(); c.limite = diaMais(hoje(), 10); registrar(`enviou ${c.numero} para assinatura`); salvar(); const cl = N.cliente(c.clienteId); window.open(wa(cl && cl.tel, textoContratoZap(c)), '_blank', 'noopener'); mostra(); });
  um('[data-reenviar]', (c) => { const cl = N.cliente(c.clienteId); window.open(wa(cl && cl.tel, textoContratoZap(c)), '_blank', 'noopener'); });
  um('[data-assinar]', (c) => abrir(`${cab('Contrato assinado', c.numero)}<form class="form" id="f-as"><label>Assinado por<input name="por" required value="${esc((N.cliente(c.clienteId) || {}).contato || '')} e ${esc(db().empresa.nome)}"></label><div class="duas"><label>Dia<input type="date" name="em" value="${hoje()}"></label><label>Como<select name="via"><option>gov.br</option><option>assinatura eletrônica</option><option>papel</option></select></label></div><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-verde">Salvar</button></div></form>`,
    (j) => $('#f-as', j).addEventListener('submit', (e) => { e.preventDefault(); c.assinado = lerForm(e.target); c.status = 'assinado'; registrar(`${c.numero} assinado`); salvar(); fechar(); mostra(); })));
  um('[data-agendar-ct]', (c) => novaAplicacao({ contratoId: c.id }));
  um('[data-concluir-ct]', (c) => { c.status = 'concluido'; salvar(); mostra(); });
  um('[data-encerrar-ct]', (c) => { c.status = 'encerrado'; salvar(); mostra(); });
  um('[data-ver-ct]', (c) => imprimirContrato(c));
  um('[data-aditivo]', (c) => abrir(`${cab('Aditivo', c.numero)}<form class="form" id="f-ad"><label>O que muda<textarea name="t" rows="3" required placeholder="ex.: inclui o talhão T11 (151,4 ha) ao mesmo preço"></textarea></label><label>Nova área contratada (ha)<input name="area" inputmode="decimal" value="${numIn(c.areaHa)}"></label><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar aditivo</button></div></form>`,
    (j) => $('#f-ad', j).addEventListener('submit', (e) => { e.preventDefault(); const o = lerForm(e.target); (c.aditivos = c.aditivos || []).push({ em: hoje(), texto: o.t }); c.areaHa = num(o.area) || c.areaHa; registrar(`aditivo em ${c.numero}`); salvar(); fechar(); mostra(); })));
};
const textoContratoZap = (c) => { const cl = N.cliente(c.clienteId); return `Olá, ${cl ? cl.contato || cl.nome : ''}. Segue o contrato ${c.numero} para assinatura: ${n1(c.areaHa)} ha de ${c.cultura} a ${brl(c.precoHa)}/ha (total ${brl(c.areaHa * c.precoHa)}). Pausa sem custo se o vento passar de ${(c.clausulas || {}).ventoMax || 12} km/h; cobrança pela área aplicada medida pelo trajeto do drone, ${(c.clausulas || {}).pagamentoDias || 15} dias após cada aceite. ${db().empresa.nome}`; };
function novoContrato() {
  const d = db();
  if (!d.clientes.length || !d.fazendas.length) { toast('Cadastre primeiro a fazenda do cliente (em Fazendas e talhões).', true); ir('fazendas'); return; }
  abrir(`${cab('Novo contrato')}<form class="form" id="f-ct">
    <label>Contratante<select name="clienteId">${opt(d.clientes)}</select></label><label>Fazenda<select name="fazendaId"></select></label>
    <fieldset><legend>Talhões</legend><div id="ct-tal"></div></fieldset>
    <div class="duas"><label>Cultura<input name="cultura" list="culturas" required></label><label>Área contratada (ha)<input name="area" inputmode="decimal" required></label></div>
    <datalist id="culturas"><option>Soja</option><option>Milho</option><option>Cana</option><option>Café</option><option>Feijão</option><option>Algodão</option><option>Trigo</option><option>Pastagem</option></datalist>
    <div class="duas"><label>Preço por hectare (R$)<input name="preco" inputmode="decimal" required value="${numIn(d.cfg.precoHa)}"></label><label>Pagamento (dias após o aceite)<input name="dias" inputmode="numeric" value="${esc(d.cfg.pagamentoDias)}"></label></div>
    <div class="duas"><label>Pausa sem custo: vento acima de (km/h)<input name="vento" inputmode="decimal" value="${esc(d.cfg.ventoMax)}"></label><label>Produto e embalagens<select name="produto"><option>por conta do contratante</option><option>por conta da aplicadora</option></select></label></div>
    <p class="total-form" id="ct-total"></p>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Criar como proposta</button></div></form>`, (j) => {
    const f = $('#f-ct', j);
    const encheF = () => { const fs = d.fazendas.filter((x) => x.clienteId === f.clienteId.value); f.fazendaId.innerHTML = opt(fs) || '<option value="">— sem fazenda —</option>'; encheT(); };
    const encheT = () => { const ts = d.talhoes.filter((t) => t.fazendaId === f.fazendaId.value); $('#ct-tal', j).innerHTML = ts.map((t) => `<label class="ck"><input type="checkbox" name="t_${esc(t.id)}" checked> ${[esc(t.nome), esc(t.cultura), ha(N.areaTalhao(t))].filter(Boolean).join(" · ")}</label>`).join('') || '<small>Essa fazenda ainda não tem talhões.</small>'; soma(); if (ts[0] && !f.cultura.value) f.cultura.value = ts[0].cultura; };
    const soma = () => { const ts = $$('#ct-tal input:checked', j).map((x) => N.talhao(x.name.slice(2))); const a = ts.reduce((s, t) => s + N.areaTalhao(t), 0); f.area.value = numIn(Math.round(a * 10) / 10); total(); };
    const total = () => { $('#ct-total', j).innerHTML = `Total do contrato: <b>${brl(num(f.area.value) * num(f.preco.value))}</b>`; };
    f.clienteId.addEventListener('change', encheF); f.fazendaId.addEventListener('change', encheT); $('#ct-tal', j).addEventListener('change', soma); f.area.addEventListener('input', total); f.preco.addEventListener('input', total); encheF();
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(f), n = d.seq.ct++;
      const c = { id: uid('ct'), numero: `CT-${hoje().slice(0, 4)}-${String(n).padStart(3, '0')}`, clienteId: o.clienteId, fazendaId: o.fazendaId, talhaoIds: Object.keys(o).filter((k) => k.startsWith('t_')).map((k) => k.slice(2)), cultura: o.cultura, areaHa: num(o.area), precoHa: num(o.preco), status: 'proposta', clausulas: { ventoMax: num(o.vento), deltaMax: d.cfg.deltaMax, pagamentoDias: num(o.dias) || 15, produto: o.produto, paradaSemCusto: true }, recebimentos: [], criado: hoje() };
      d.contratos.push(c); registrar(`criou ${c.numero}`); salvar(); fechar(); ir('contratos/' + c.id);
    });
  });
}
// folha do contrato para imprimir (a mesma de telas/contrato-impresso.css, usada quando o navegador não monta a folha por código)
const FOLHA_CONTRATO = 'body{font:14px/1.55 Georgia,serif;max-width:760px;margin:40px auto;padding:0 24px;color:#1d2a20}h1{font-size:20px}h2{font-size:15px;margin-top:22px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;text-align:left}.ass{display:flex;gap:40px;margin-top:60px}.ass div{flex:1;border-top:1px solid #333;padding-top:6px;text-align:center}.rodape{margin-top:40px;font-size:11px;color:#777}';
function imprimirContrato(c) {
  const d = db(), cl = N.cliente(c.clienteId), f = N.fazenda(c.fazendaId), cla = c.clausulas || {}, ts = (c.talhaoIds || []).map(N.talhao).filter(Boolean);
  const w = window.open('', '_blank'); if (!w) { toast('Libere as janelas do navegador para ver o contrato.', true); return; }
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(c.numero)}</title></head><body>
  <h1>Contrato de prestação de serviço de aplicação aérea por drone · ${esc(c.numero)}</h1>
  <p><b>Contratada:</b> ${esc(d.empresa.nome)}${d.empresa.cnpj ? `, CNPJ ${esc(d.empresa.cnpj)}` : ''}${d.empresa.regMapa ? `, registro MAPA ${esc(d.empresa.regMapa)}` : ''}, ${esc(d.empresa.cidade)}-${esc(d.empresa.uf)}.<br><b>Contratante:</b> ${esc(cl ? cl.nome : '')}${cl && cl.doc ? `, ${esc(cl.doc)}` : ''}${cl && cl.contato ? `, representada por ${esc(cl.contato)}` : ''}.</p>
  <h2>1. Objeto</h2><p>Aplicação de defensivos agrícolas por aeronave remotamente pilotada (drone) na ${esc(f ? f.nome : '')}, ${esc(f ? f.municipio + '-' + f.uf : '')}, cultura de ${esc(c.cultura)}, área de ${n1(c.areaHa)} ha, nos talhões:</p>
  <table><tr><th>Talhão</th><th>Cultura</th><th>Área (ha)</th></tr>${ts.map((t) => `<tr><td>${esc(t.nome)}</td><td>${esc(t.cultura)}</td><td>${n1(N.areaTalhao(t))}</td></tr>`).join('')}</table>
  <h2>2. Preço e pagamento</h2><p>${brl(c.precoHa)} por hectare aplicado. A área de cobrança é a área aplicada medida pelo trajeto registrado pelo drone, que consta do relatório de cada aplicação. Pagamento em ${esc(cla.pagamentoDias || 15)} dias após o aceite do relatório.</p>
  <h2>3. Condições de clima</h2><p>A aplicação é pausada, sem custo para o contratante, quando o vento passar de ${esc(cla.ventoMax || 12)} km/h ou o Delta T sair da faixa de ${esc(d.cfg.deltaMin)} a ${esc(cla.deltaMax || 8)} °C. A série de clima de cada voo faz parte do relatório.</p>
  <h2>4. Receituário e produto</h2><p>Toda aplicação depende de receita agronômica emitida por profissional habilitado. Produto e embalagens: ${esc(cla.produto || 'por conta do contratante')}; as embalagens vazias seguem tríplice lavagem e devolução.</p>
  <h2>5. Áreas sensíveis e vizinhos</h2><p>O contratante informa as áreas sensíveis (casas, escolas, apiários, cursos d'água, lavouras orgânicas) e os vizinhos a serem avisados. A contratada respeita as faixas de segurança e registra os avisos enviados.</p>
  <h2>6. Relatório e aceite</h2><p>Ao fim de cada talhão, a contratada entrega o relatório com trajeto, clima, produto, dose, receita e responsáveis. O contratante pode contestar em até ${esc(d.cfg.contestacaoH)} horas, com laudo; sem contestação, o relatório é considerado aceito.</p>
  <h2>7. Responsabilidades</h2><p>Cada parte responde pelos seus atos na forma da lei. A contratada mantém seguro de responsabilidade civil e os registros exigidos (MAPA, SIPEAGRO, CAAR dos pilotos, SISANT/ANAC).</p>
  <p>${esc(d.empresa.cidade || '')}, ${dataBr(hoje())}.</p><div class="ass"><div>${esc(d.empresa.nome)}</div><div>${esc(cl ? cl.nome : '')}</div></div>
  <p class="rodape">Modelo gerado pelo Hersa. Revise com o seu advogado antes de usar.</p></body></html>`);
  w.document.close();
  // a janela herda a CSP do app (sem script nem estilo embutido): a folha de estilo entra pronta, sem pedido de rede
  // (imprime até sem sinal), e quem manda imprimir é esta página
  try { const folha = new w.CSSStyleSheet(); folha.replaceSync(FOLHA_CONTRATO); w.document.adoptedStyleSheets = [folha]; }
  catch (e) { const l = w.document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('contrato-impresso.css', import.meta.url).href; w.document.head.append(l); }
  setTimeout(() => { if (!w.closed) { w.focus(); w.print(); } }, 150);
}

registrarTela('contratos', telaContratos, { depois: depoisContratos });
