// Hersa · telas do escritório: Contratos, Fazendas e talhões, Frota e equipe, Receitas, MAPA, Financeiro, Orçamentos e Configurações.
import * as N from './nucleo.js';
import { $, $$, esc, ic, chip, n0, n1, n2, ha, brl, dataBr, hoje, diaMais, topo, abrir, fechar, cab, confirmar, toast, lerForm, num, numIn, wa, uid, salvar, registrar, mapas } from './nucleo.js';
import { areaHa, centro, lerArquivo } from './geo.js';
import { criarMapa, talhaoNoMapa, sensiveisNoMapa, perimetroNoMapa, enquadrar, modoDesenho, distanciasSensiveis, kml, shapefileZip, TIPOS_SENSIVEIS } from './mapa.js';
import { ir, mostra, novaAplicacao, mesMapa } from './app.js';
import { exemplo, vazio } from './dados.js';

const db = () => N.db;
const conta = () => !!window.veltriaConta;
const opt = (lista, sel, rot) => lista.map((x) => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(rot ? rot(x) : x.nome)}</option>`).join('');

// ---------------------------------------------------------------- CONTRATOS
export function telaContratos(sel) {
  const d = db(), filtro = sessionStorage.getItem('faixa-filtro-ct') || '';
  const conta2 = (s) => d.contratos.filter((c) => c.status === s).length;
  const ass = d.contratos.filter((c) => ['assinado', 'andamento', 'concluido', 'encerrado'].includes(c.status)), neg = d.contratos.filter((c) => ['proposta', 'aguardando'].includes(c.status));
  const tot = ass.reduce((o, c) => { const k = N.contaContrato(c); o.valor += k.valor; o.area += c.areaHa; o.feito += k.feito; o.rec += k.recebido; o.arec += k.aReceber; return o; }, { valor: 0, area: 0, feito: 0, rec: 0, arec: 0 });
  const vis = (l) => l.filter((c) => !filtro || c.status === filtro);
  const ct = N.contrato(sel) || vis(ass)[0] || vis(neg)[0];
  const linha = (c) => {
    const k = N.contaContrato(c), cl = N.cliente(c.clienteId), st = N.STATUS_CT[c.status];
    const assinou = ['proposta', 'aguardando'].includes(c.status);
    return `<tr class="${ct && ct.id === c.id ? 'sel' : ''}" data-ct="${esc(c.id)}" tabindex="0" aria-label="Abrir o contrato ${esc(c.numero)}"${ct && ct.id === c.id ? ' aria-current="true"' : ''}><td><b>${esc(c.numero)}</b></td><td><b>${esc(cl ? cl.nome : '—')}</b></td><td>${esc(c.cultura)}</td><td class="num">${n0(c.areaHa)} ha</td>
    <td>${assinou ? '—' : `${n1(k.feito)} ha <small>(${n0(k.pct)}%)</small><div class="barra p"><i style="width:${Math.min(100, k.pct)}%"></i></div>`}</td><td class="num">${n2(c.precoHa)}</td><td class="num">${brl(k.valor)}</td>
    <td>${chip(st[0], st[1])}<small class="sub-st">${c.status === 'aguardando' ? `enviado há ${Math.max(0, -N.diasAte(c.enviado || hoje()))} dias · até ${dataBr(c.limite || '')}` : c.status === 'concluido' ? `a receber ${brl(k.aReceber)}` : c.status === 'encerrado' ? 'pago' : c.status === 'andamento' ? 'aplicação em curso' : c.status === 'proposta' ? 'rascunho' : ''}</small></td></tr>`;
  };
  return `${topo('Contratos', `· safra ${hoje().slice(0, 4)}/${String(+hoje().slice(2, 4) + 1)}`, `<button type="button" class="bt bt-laranja" data-novo-ct>${ic('mais1')} Novo contrato</button>`)}
  <div class="filtros">${Object.entries(N.STATUS_CT).map(([k, v]) => `<button type="button" class="filtro f-${v[1]} ${filtro === k ? 'ativo' : ''}" data-filtro-ct="${k}">${v[0]} <b>${conta2(k)}</b></button>`).join('')}${filtro ? '<button type="button" class="filtro" data-filtro-ct="">Todos</button>' : ''}</div>
  <section class="kpis kpis4">
    <div class="kpi">${ic('contrato', 'kpi-ic')}<div><small>Carteira assinada</small><b>${brl(tot.valor)}</b><span>${n0(tot.area)} ha</span></div></div>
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
    <div class="ct-sec"><h3>${ic('drone')} Execução</h3><p><b>${n1(k.feito)} de ${n0(c.areaHa)} ha feitos (${n0(k.pct)}%)</b></p><div class="barra"><i style="width:${Math.min(100, k.pct)}%"></i></div>
      <p>${ic('ok', 'verde-t')} Recebido <b>${brl(k.recebido)}</b> · a receber ${brl(k.aReceber)}</p>${prox ? `<p>${ic('agenda', 'laranja')} <b>Próxima:</b> ${esc(N.talhao(prox.talhaoId).nome)} em ${dataBr(prox.dia)}</p>` : ''}
      ${['assinado', 'andamento'].includes(c.status) ? `<button type="button" class="bt bt-p" data-agendar-ct="${esc(c.id)}">${ic('mais1')} Agendar aplicação</button>` : ''}${c.status === 'andamento' && k.pct >= 99 ? `<button type="button" class="bt bt-p" data-concluir-ct="${esc(c.id)}">Marcar como concluído</button>` : ''}${c.status === 'concluido' && !k.aReceber ? `<button type="button" class="bt bt-p" data-encerrar-ct="${esc(c.id)}">Encerrar</button>` : ''}</div>
    ${(c.aditivos || []).length ? `<div class="ct-sec"><h3>Aditivos</h3>${c.aditivos.map((x) => `<p>${dataBr(x.em)} · ${esc(x.texto)}</p>`).join('')}</div>` : ''}
    <div class="ct-bts3"><button type="button" class="bt" data-ver-ct="${esc(c.id)}">${ic('baixar')} Ver contrato (PDF)</button><button type="button" class="bt" data-aditivo="${esc(c.id)}">${ic('lapis')} Aditivo</button><a class="bt bt-verde" target="_blank" rel="noopener" href="${wa(cl && cl.tel, `Olá, ${cl ? cl.contato || cl.nome : ''}. Segue o resumo do contrato ${c.numero}: ${n0(c.areaHa)} ha de ${c.cultura} a ${brl(c.precoHa)}/ha. Feito até agora: ${n1(k.feito)} ha (${n0(k.pct)}%). ${db().empresa.nome}`)}">${ic('zap')} Enviar ao produtor</a></div>
  </aside>`;
}
telaContratos.depois = () => {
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
const textoContratoZap = (c) => { const cl = N.cliente(c.clienteId); return `Olá, ${cl ? cl.contato || cl.nome : ''}. Segue o contrato ${c.numero} para assinatura: ${n0(c.areaHa)} ha de ${c.cultura} a ${brl(c.precoHa)}/ha (total ${brl(c.areaHa * c.precoHa)}). Pausa sem custo se o vento passar de ${(c.clausulas || {}).ventoMax || 12} km/h; cobrança pela área aplicada medida pelo trajeto do drone, ${(c.clausulas || {}).pagamentoDias || 15} dias após cada aceite. ${db().empresa.nome}`; };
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
    const encheT = () => { const ts = d.talhoes.filter((t) => t.fazendaId === f.fazendaId.value); $('#ct-tal', j).innerHTML = ts.map((t) => `<label class="ck"><input type="checkbox" name="t_${esc(t.id)}" checked> ${esc(t.nome)} · ${esc(t.cultura)} · ${ha(N.areaTalhao(t))}</label>`).join('') || '<small>Essa fazenda ainda não tem talhões.</small>'; soma(); if (ts[0] && !f.cultura.value) f.cultura.value = ts[0].cultura; };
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
function imprimirContrato(c) {
  const d = db(), cl = N.cliente(c.clienteId), f = N.fazenda(c.fazendaId), cla = c.clausulas || {}, ts = (c.talhaoIds || []).map(N.talhao).filter(Boolean);
  const w = window.open('', '_blank'); if (!w) { toast('Libere as janelas do navegador para ver o contrato.', true); return; }
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(c.numero)}</title><style>body{font:14px/1.55 Georgia,serif;max-width:760px;margin:40px auto;padding:0 24px;color:#1d2a20}h1{font-size:20px}h2{font-size:15px;margin-top:22px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;text-align:left}.ass{display:flex;gap:40px;margin-top:60px}.ass div{flex:1;border-top:1px solid #333;padding-top:6px;text-align:center}</style></head><body>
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
  <p style="margin-top:40px;font-size:11px;color:#777">Modelo gerado pelo Hersa. Revise com o seu advogado antes de usar.</p><script>print()</script></body></html>`);
  w.document.close();
}

// ---------------------------------------------------------------- FAZENDAS E TALHÕES
export function telaFazendas() {
  const d = db();
  return `${topo('Fazendas e talhões', `· ${d.fazendas.length} fazendas · ${d.talhoes.length} talhões`, `<button type="button" class="bt bt-laranja" data-nova-faz>${ic('mais1')} Nova fazenda</button>`)}
  <section class="portas"><h2>Cinco jeitos de trazer a área</h2><div class="portas-g">
    <div>${ic('receita')}<b>Pelo CAR</b><span>Baixe o .zip do imóvel na consulta pública do CAR e arraste aqui: entram o contorno, a APP e os rios.</span></div>
    <div>${ic('camada')}<b>Arquivo do cliente</b><span>KML ou KMZ do Google Earth, shapefile, GeoJSON. Cada área vira um talhão, você escolhe quais.</span></div>
    <div>${ic('drone')}<b>Borda do drone</b><span>O contorno que o drone ou o SmartFarm já mediram, exportado em KML ou shapefile.</span></div>
    <div>${ic('lapis')}<b>Desenhar no satélite</b><span>Clique nos cantos do talhão em cima da imagem.</span></div>
    <div>${ic('piloto')}<b>Andar com o celular</b><span>Dê a volta no talhão a pé, de moto ou de carro: o GPS desenha.</span></div>
  </div></section>
  <section class="faz-lista">${d.fazendas.map((f) => { const ts = d.talhoes.filter((t) => t.fazendaId === f.id), cl = N.cliente(f.clienteId); return `<a class="faz" href="#fazenda/${esc(f.id)}"><div><b>${esc(f.nome)}</b><span>${esc(cl ? cl.nome : '')} · ${esc(f.municipio)}-${esc(f.uf)}</span></div><div class="faz-n"><b>${ts.length}</b><small>talhões</small></div><div class="faz-n"><b>${n1(ts.reduce((s, t) => s + N.areaTalhao(t), 0))}</b><small>ha</small></div>${f.car ? chip('CAR', 'verde') : ''}${(f.vizinhos || []).length ? chip(`${f.vizinhos.length} vizinhos`, 'claro') : ''}<span class="seta">›</span></a>`; }).join('') || '<p class="vazio-p">Nenhuma fazenda ainda. Use “Nova fazenda”.</p>'}</section>`;
}
telaFazendas.depois = () => { $('[data-nova-faz]') && $('[data-nova-faz]').addEventListener('click', novaFazenda); };
function novaFazenda() {
  const d = db();
  abrir(`${cab('Nova fazenda', 'Depois você traz o contorno e os talhões pelo mapa.')}<form class="form" id="f-fz">
    <label>Cliente (contratante)<select name="clienteId"><option value="novo">+ cliente novo</option>${opt(d.clientes)}</select></label>
    <div id="cl-novo"><div class="duas"><label>Nome do cliente<input name="clNome"></label><label>CPF ou CNPJ<input name="clDoc"></label></div><div class="duas"><label>Quem responde<input name="clContato" placeholder="ex.: gerente"></label><label>WhatsApp<input name="clTel" inputmode="tel"></label></div></div>
    <label>Nome da fazenda<input name="nome" required></label><div class="duas"><label>Município<input name="municipio" required></label><label>UF<input name="uf" maxlength="2" required value="${esc(d.empresa.uf || '')}"></label></div>
    <label>Número do CAR <small>(opcional)</small><input name="car" placeholder="UF-0000000-XXXX…"></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Criar e abrir o mapa</button></div></form>`, (j) => {
    const f = $('#f-fz', j), mostraNovo = () => { $('#cl-novo', j).hidden = f.clienteId.value !== 'novo'; f.clNome.required = f.clienteId.value === 'novo'; };
    if (d.clientes.length) f.clienteId.value = d.clientes[0].id; f.clienteId.addEventListener('change', mostraNovo); mostraNovo();
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(f); let cid = o.clienteId;
      if (cid === 'novo') { cid = uid('c'); d.clientes.push({ id: cid, nome: o.clNome, doc: o.clDoc, contato: o.clContato, tel: o.clTel }); }
      const fz = { id: uid('f'), clienteId: cid, nome: o.nome, municipio: o.municipio, uf: o.uf.toUpperCase(), car: o.car, perimetro: [], sensiveis: [], vizinhos: [] };
      d.fazendas.push(fz); registrar(`cadastrou ${fz.nome}`); salvar(); fechar(); ir('fazenda/' + fz.id);
    });
  });
}
let desenho = null, gps = null;
export function telaFazenda(id) {
  const f = N.fazenda(id); if (!f) return '<div class="vazio"><h2>Fazenda não encontrada</h2><a class="bt" href="#fazendas">Voltar</a></div>';
  const d = db(), ts = d.talhoes.filter((t) => t.fazendaId === f.id), cl = N.cliente(f.clienteId);
  return `${topo(esc(f.nome), `· ${esc(cl ? cl.nome : '')} · ${esc(f.municipio)}-${esc(f.uf)}`, `<a class="bt bt-p" href="#fazendas">‹ Fazendas</a>`)}
  <div class="faz-grade">
    <section class="faz-mapa"><div class="mapa mapa-g" id="mapa-faz"></div><div class="barra-desenho" id="barra-desenho" hidden><span id="bd-txt">Clique nos cantos do talhão.</span><button type="button" class="bt bt-p" data-bd="desfazer">Desfazer</button><button type="button" class="bt bt-p" data-bd="cancelar">Cancelar</button><button type="button" class="bt bt-p bt-laranja" data-bd="salvar">Salvar talhão</button></div></section>
    <aside class="faz-lado">
      <div class="faz-bts"><label class="bt bt-laranja">${ic('baixar')} Importar arquivo<input type="file" id="imp" accept=".zip,.kml,.kmz,.geojson,.json" hidden></label><button type="button" class="bt" data-desenhar>${ic('lapis')} Desenhar</button><button type="button" class="bt" data-gps>${ic('piloto')} Andar com o celular</button></div>
      <p class="dica">${f.car ? `CAR ${esc(f.car)} · ` : ''}O .zip do CAR (consulta pública) já traz o contorno, a APP e os rios.${f.car ? '' : ' <button type="button" class="link" data-car>Informar o número do CAR</button>'}</p>
      <h3>Talhões (${ts.length}) · ${ha(ts.reduce((s, t) => s + N.areaTalhao(t), 0))}</h3>
      <ul class="lista-t">${ts.map((t) => `<li><button type="button" class="link" data-foco="${esc(t.id)}"><b>${esc(t.nome)}</b></button><span>${esc(t.cultura || '—')} · ${ha(N.areaTalhao(t))}${t.areaMedida ? ' <small>(medida no voo)</small>' : ''}</span><small>${esc({ kml: 'arquivo', car: 'CAR', voo: 'borda do drone', desenho: 'desenhado', gps: 'GPS do celular' }[t.origem] || t.origem || '')}</small><button type="button" class="bt-icone" data-edita-t="${esc(t.id)}" aria-label="Editar ${esc(t.nome)}">${ic('lapis')}</button></li>`).join('') || '<li class="vazio-p">Nenhum talhão. Importe, desenhe ou ande com o celular.</li>'}</ul>
      ${ts.length ? `<div class="faz-bts"><button type="button" class="bt bt-p" data-exp="shp">${ic('drone')} Borda para o drone (.zip)</button><button type="button" class="bt bt-p" data-exp="kml">${ic('baixar')} KML</button></div><p class="dica">O .zip é shapefile: copie para o cartão do controle do drone (opção Shapefile) e o piloto não precisa andar a borda.</p>` : ''}
      <h3>Áreas sensíveis <button type="button" class="link" data-sens>+ marcar no mapa</button></h3>
      <ul class="lista-s">${(f.sensiveis || []).map((s) => { const pior = ts.map((t) => distanciasSensiveis(t, [s])[0]).filter(Boolean).sort((a, b) => a.d - b.d)[0]; return `<li class="${pior && pior.perto ? 'perto' : ''}"><b>${esc(s.nome)}</b><span>${esc((TIPOS_SENSIVEIS[s.tipo] || ['Outro'])[0])}${pior ? ` · ${pior.d < 1000 ? n0(pior.d) + ' m' : n1(pior.d / 1000) + ' km'} do talhão mais perto${pior.perto ? ` (faixa ${n0(pior.faixa)} m)` : ''}` : ''}</span><button type="button" class="bt-icone" data-tira-s="${esc(s.id)}" aria-label="Tirar">${ic('lixo')}</button></li>`; }).join('') || '<li class="vazio-p">Nenhuma. Marque casas, apiários, rios e lavouras orgânicas.</li>'}</ul>
      <h3>Vizinhos para avisar <button type="button" class="link" data-viz>+ vizinho</button></h3>
      <ul class="lista-s">${(f.vizinhos || []).map((v) => `<li><b>${esc(v.nome)}</b><span>${esc(v.tel || '')} ${v.obs ? '· ' + esc(v.obs) : ''}</span><button type="button" class="bt-icone" data-tira-v="${esc(v.id)}" aria-label="Tirar">${ic('lixo')}</button></li>`).join('') || '<li class="vazio-p">Nenhum. Antes de cada aplicação o sistema prepara a mensagem de aviso.</li>'}</ul>
    </aside>
  </div>`;
}
telaFazenda.depois = (id) => {
  const f = N.fazenda(id); if (!f) return;
  const d = db(), ts = d.talhoes.filter((t) => t.fazendaId === f.id), m = criarMapa($('#mapa-faz')); mapas.push(m);
  const camadas = {};
  perimetroNoMapa(m, f.perimetro); sensiveisNoMapa(m, f.sensiveis, true);
  ts.forEach((t) => { camadas[t.id] = talhaoNoMapa(m, t, { fixo: true, clique: (x) => editarTalhao(x) }); });
  const tudo = ts.map((t) => t.pol).concat([f.perimetro]).filter((p) => p && p.length);
  if (tudo.length) enquadrar(m, tudo); else { m.setView([-16.5, -49], 6); if (navigator.geolocation) navigator.geolocation.getCurrentPosition((p) => m.setView([p.coords.latitude, p.coords.longitude], 14), () => {}, { timeout: 5000 }); }
  $$('[data-foco]').forEach((b) => b.addEventListener('click', () => enquadrar(m, [N.talhao(b.dataset.foco).pol], 40)));
  $$('[data-edita-t]').forEach((b) => b.addEventListener('click', () => editarTalhao(N.talhao(b.dataset.editaT))));
  $('#imp').addEventListener('change', async (e) => { const arq = e.target.files[0]; e.target.value = ''; if (!arq) return; try { importar(f, await lerArquivo(arq), arq.name); } catch (x) { toast(x.message, true); } });
  // arrastar o arquivo em cima do mapa também importa
  const zona = $('#mapa-faz');
  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('soltar'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('soltar'));
  zona.addEventListener('drop', async (e) => { e.preventDefault(); zona.classList.remove('soltar'); const arq = e.dataTransfer.files[0]; if (!arq) return; try { importar(f, await lerArquivo(arq), arq.name); } catch (x) { toast(x.message, true); } });
  const barra = $('#barra-desenho'), txt = $('#bd-txt');
  const fim = () => { if (desenho) { try { desenho.parar(); } catch (e) { /* mapa já removido */ } } desenho = null; if (gps != null) navigator.geolocation.clearWatch(gps); gps = null; barra.hidden = true; };
  N.aoSair(fim); // trocar de tela para o GPS e o desenho
  const comecar = (origem) => {
    fim(); barra.hidden = false; barra.dataset.origem = origem;
    desenho = modoDesenho(m, (pts) => { txt.textContent = pts.length < 3 ? (origem === 'gps' ? `Andando… ${pts.length} pontos` : `Clique nos cantos do talhão (${pts.length} de pelo menos 3).`) : `${pts.length} pontos · ${ha(areaHa(pts))}`; });
  };
  $('[data-desenhar]').addEventListener('click', () => comecar('desenho'));
  $('[data-gps]').addEventListener('click', () => {
    if (!navigator.geolocation) { toast('Este aparelho não tem GPS disponível.', true); return; }
    comecar('gps'); txt.textContent = 'Procurando o GPS… comece a andar pela borda.';
    let ult = null;
    gps = navigator.geolocation.watchPosition((p) => {
      const pt = [+p.coords.latitude.toFixed(7), +p.coords.longitude.toFixed(7)];
      if (p.coords.accuracy > 25) { txt.textContent = `GPS impreciso (${n0(p.coords.accuracy)} m). Vá para um lugar aberto.`; return; }
      if (ult && N.comprimentoLinha([ult, pt]) < 5) return; ult = pt;
      desenho.usar(desenho.pontos().concat([pt])); m.panTo(pt);
    }, () => toast('Não consegui o GPS. Autorize a localização para este site.', true), { enableHighAccuracy: true, maximumAge: 2000 });
  });
  $$('[data-bd]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.bd === 'desfazer' && desenho) desenho.desfazer();
    if (b.dataset.bd === 'cancelar') fim();
    if (b.dataset.bd === 'salvar' && desenho) {
      const pts = desenho.pontos(); if (pts.length < 3) { toast('Precisa de pelo menos 3 pontos.', true); return; }
      const origem = barra.dataset.origem; fim();
      const t = { id: uid('t'), fazendaId: f.id, nome: `T${String(ts.length + 1).padStart(2, '0')}`, cultura: '', pol: pts, origem };
      d.talhoes.push(t); registrar(`desenhou ${t.nome} em ${f.nome}`); salvar(); mostra(); setTimeout(() => editarTalhao(t), 200);
    }
  }));
  $$('[data-exp]').forEach((b) => b.addEventListener('click', () => {
    const nome = f.nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_');
    if (b.dataset.exp === 'kml') N.baixar(`${nome}.kml`, kml(ts, f.nome), 'application/vnd.google-earth.kml+xml');
    else N.baixar(`${nome}_talhoes.zip`, shapefileZip(ts, `${nome}_talhoes`));
  }));
  $('[data-car]') && $('[data-car]').addEventListener('click', () => abrir(`${cab('Número do CAR')}<form class="form" id="f-car"><label>Número<input name="car" required></label><p class="dica">Com o número, baixe o .zip na consulta pública do CAR (consultapublica.car.gov.br) e importe aqui.</p><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => $('#f-car', j).addEventListener('submit', (e) => { e.preventDefault(); f.car = lerForm(e.target).car; salvar(); fechar(); mostra(); })));
  $('[data-sens]').addEventListener('click', () => { toast('Clique no mapa onde fica o ponto sensível.'); m.getContainer().classList.add('desenhando'); m.once('click', (e) => { m.getContainer().classList.remove('desenhando'); novoSensivel(f, [+e.latlng.lat.toFixed(7), +e.latlng.lng.toFixed(7)]); }); });
  $$('[data-tira-s]').forEach((b) => b.addEventListener('click', () => { f.sensiveis = f.sensiveis.filter((s) => s.id !== b.dataset.tiraS); salvar(); mostra(); }));
  $$('[data-tira-v]').forEach((b) => b.addEventListener('click', () => { f.vizinhos = f.vizinhos.filter((s) => s.id !== b.dataset.tiraV); salvar(); mostra(); }));
  $('[data-viz]').addEventListener('click', () => abrir(`${cab('Vizinho para avisar')}<form class="form" id="f-vz"><label>Nome<input name="nome" required></label><label>WhatsApp<input name="tel" inputmode="tel"></label><label>Tipo<select name="tipo"><option value="lavoura">lavoura vizinha</option><option value="apiario">apiário</option><option value="organico">lavoura orgânica</option><option value="casa">moradores</option><option value="outro">outro</option></select></label><label>Observação<input name="obs"></label><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`,
    (j) => $('#f-vz', j).addEventListener('submit', (e) => { e.preventDefault(); (f.vizinhos = f.vizinhos || []).push(Object.assign({ id: uid('v') }, lerForm(e.target))); salvar(); fechar(); mostra(); })));
};
function novoSensivel(f, ponto) {
  abrir(`${cab('Ponto sensível')}<form class="form" id="f-se"><label>Tipo<select name="tipo">${Object.entries(TIPOS_SENSIVEIS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></label><label>Nome<input name="nome" required placeholder="ex.: Escola Municipal, apiário do Sr. Ademir"></label>
    <label>Faixa de segurança (m)<input name="faixa" inputmode="numeric" value="${TIPOS_SENSIVEIS.casa[1]}"></label><p class="dica">Sugestão inicial; confira a regra do seu estado e o que diz a receita.</p>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    const fo = $('#f-se', j); fo.tipo.addEventListener('change', () => { fo.faixa.value = TIPOS_SENSIVEIS[fo.tipo.value][1]; });
    fo.addEventListener('submit', (e) => { e.preventDefault(); const o = lerForm(fo); (f.sensiveis = f.sensiveis || []).push({ id: uid('s'), tipo: o.tipo, nome: o.nome, ponto, faixa: num(o.faixa) }); salvar(); fechar(); mostra(); });
  });
}
function editarTalhao(t) {
  if (!t) return;
  abrir(`${cab(`Talhão ${t.nome}`, `${ha(areaHa(t.pol))} pelo desenho${t.areaMedida ? ` · ${ha(t.areaMedida)} medidos no voo` : ''}`)}<form class="form" id="f-tl"><div class="duas"><label>Nome<input name="nome" required value="${esc(t.nome)}"></label><label>Cultura<input name="cultura" list="cult2" value="${esc(t.cultura || '')}"></label></div>
    <datalist id="cult2"><option>Soja</option><option>Milho</option><option>Cana</option><option>Café</option><option>Feijão</option><option>Algodão</option><option>Trigo</option></datalist>
    <div class="j-acoes"><button type="button" class="bt bt-verm" id="tira-t">${ic('lixo')} Apagar</button><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    $('#f-tl', j).addEventListener('submit', (e) => { e.preventDefault(); Object.assign(t, lerForm(e.target)); salvar(); fechar(); mostra(); });
    $('#tira-t', j).addEventListener('click', () => {
      if (db().aplicacoes.some((a) => a.talhaoId === t.id)) { toast('Esse talhão tem aplicações registradas: não dá para apagar.', true); return; }
      confirmar('Apagar o talhão?', `${t.nome} sai da fazenda.`, 'Apagar', () => { const d = db(); d.talhoes = d.talhoes.filter((x) => x.id !== t.id); salvar(); mostra(); });
    });
  });
}
// importação: escolhe o que é talhão, contorno da fazenda (CAR) e área sensível
function importar(f, r, nomeArq) {
  if (!r.areas.length) { toast('O arquivo só tem trajetos (linhas). Para registrar um voo, use o modo piloto.', true); return; }
  const papel = (a) => { const c = (a.camada || '').toUpperCase(); if (/AREA_IMOVEL|IMOVEL/.test(c)) return 'perimetro'; if (/APP|RESERVA|VEGETACAO|NASCENTE|HIDRO|RIO|LAGO|VEREDA|AREA_POUSIO|USO_RESTRITO/.test(c)) return /HIDRO|RIO|LAGO|NASCENTE/.test(c) ? 'agua' : 'mata'; return 'talhao'; };
  const doDrone = /smartfarm|dji|xag|borda|field/i.test(nomeArq);
  const itens = r.areas.slice(0, 200).map((a, i) => ({ i, a, papel: papel(a) }));
  abrir(`${cab('O que veio no arquivo', `${esc(nomeArq)} · ${itens.length} áreas`)}<form class="form" id="f-imp">
    <div class="imp-lista">${itens.map((x) => `<div class="imp-item"><input type="checkbox" name="u${x.i}" ${x.papel === 'talhao' && areaHa(x.a.pol) > 0.3 || x.papel !== 'talhao' ? 'checked' : ''} aria-label="Usar"><input name="n${x.i}" value="${esc(x.a.nome)}" aria-label="Nome"><span>${ha(areaHa(x.a.pol))}${x.a.camada ? ` <small>${esc(x.a.camada)}</small>` : ''}</span>
      <select name="p${x.i}" aria-label="O que é"><option value="talhao" ${x.papel === 'talhao' ? 'selected' : ''}>talhão</option><option value="perimetro" ${x.papel === 'perimetro' ? 'selected' : ''}>contorno da fazenda</option><option value="mata" ${x.papel === 'mata' ? 'selected' : ''}>mata ou APP</option><option value="agua" ${x.papel === 'agua' ? 'selected' : ''}>água</option></select></div>`).join('')}</div>
    <label class="ck"><input type="checkbox" name="drone" ${doDrone ? 'checked' : ''}> Essa borda foi medida pelo drone (vira a área de referência do talhão)</label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Trazer para a fazenda</button></div></form>`, (j) => $('#f-imp', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target), d = db(); let nt = 0;
    itens.forEach((x) => {
      if (!o['u' + x.i]) return; const nome = o['n' + x.i] || x.a.nome, p = o['p' + x.i];
      if (p === 'perimetro') f.perimetro = x.a.pol;
      else if (p === 'talhao') { d.talhoes.push({ id: uid('t'), fazendaId: f.id, nome, cultura: '', pol: x.a.pol, origem: o.drone ? 'voo' : /\.zip$/i.test(nomeArq) && x.a.camada ? 'car' : 'kml' }); nt++; }
      else (f.sensiveis = f.sensiveis || []).push({ id: uid('s'), tipo: p, nome, pol: x.a.pol, faixa: TIPOS_SENSIVEIS[p][1] });
    });
    registrar(`importou ${nomeArq} em ${f.nome}`); salvar(); fechar(); toast(`${nt} talhão(ões) importado(s).`); mostra();
  }));
}

// ---------------------------------------------------------------- FROTA E EQUIPE (e o selo)
export function telaFrota() {
  const d = db(), reg = N.regularidade();
  const venc = (v) => { if (!v) return ''; const n = N.diasAte(v); return n < 0 ? chip(`venceu ${dataBr(v)}`, 'verm') : n <= 60 ? chip(`vence ${dataBr(v)}`, 'ambar') : chip(`até ${dataBr(v)}`, 'verde'); };
  return `${topo('Frota e equipe', `· ${d.drones.length} drones · ${d.pessoas.length} pessoas`, '')}
  <section class="selo-g ${reg.ok ? 'selo-ok' : 'selo-falta'}">${ic('escudo')}<div><b>${reg.ok ? 'Selo de regularidade ativo' : 'Selo incompleto'}</b><span>${reg.ok ? 'O produtor vê no relatório que a empresa e os pilotos estão regulares.' : `Falta: ${esc(reg.ruins.map((x) => x.nome).join(', ') || 'cadastrar os registros')}`}</span></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('escudo')}<h2>Registros da empresa</h2><button type="button" class="bt bt-p" data-novo="doc">${ic('mais1')} Registro</button></header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Registro</th><th>Número</th><th>Validade</th><th></th></tr></thead><tbody>${d.docs.map((x) => `<tr><td><b>${esc(x.tipo)}</b></td><td>${esc(x.numero)}</td><td>${venc(x.vence)}</td><td><button type="button" class="bt-icone" data-edita="doc:${esc(x.id)}" aria-label="Editar">${ic('lapis')}</button></td></tr>`).join('') || '<tr><td colspan="4" class="vazio-p">Cadastre: registro MAPA, SIPEAGRO, seguro RC, ART do agrônomo, registro estadual.</td></tr>'}</tbody></table></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('drone')}<h2>Drones</h2><button type="button" class="bt bt-p" data-novo="drone">${ic('mais1')} Drone</button></header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Drone</th><th>Modelo</th><th>SISANT / ANAC</th><th class="num">Tanque</th><th class="num">Baterias</th><th class="num">Ciclos</th><th></th></tr></thead><tbody>${d.drones.map((x) => `<tr><td><b>${esc(x.nome)}</b></td><td>${esc(x.modelo)}</td><td>${esc(x.sisant || '—')}</td><td class="num">${esc(x.tanque)} L</td><td class="num">${esc(x.baterias)}</td><td class="num">${n0(x.ciclos)}</td><td><button type="button" class="bt-icone" data-edita="drone:${esc(x.id)}" aria-label="Editar">${ic('lapis')}</button></td></tr>`).join('') || '<tr><td colspan="7" class="vazio-p">Nenhum drone.</td></tr>'}</tbody></table></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('equipe')}<h2>Equipe</h2><button type="button" class="bt bt-p" data-novo="pessoa">${ic('mais1')} Pessoa</button>${conta() && window.veltriaAbrir ? `<button type="button" class="bt bt-p" data-convidar>${ic('zap')} Convidar para a conta</button>` : ''}</header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Nome</th><th>Função</th><th>CAAR / registro</th><th>Validade</th><th>WhatsApp</th><th></th></tr></thead><tbody>${d.pessoas.map((x) => `<tr><td><b>${esc(x.nome)}</b></td><td>${esc({ piloto: 'Piloto', agronomo: 'Agrônomo (RT)', escritorio: 'Escritório' }[x.funcao] || x.funcao)}</td><td>${esc(x.caar || '—')}</td><td>${venc(x.vence)} ${x.obs ? `<small>${esc(x.obs)}</small>` : ''}</td><td>${esc(x.tel || '')}</td><td><button type="button" class="bt-icone" data-edita="pessoa:${esc(x.id)}" aria-label="Editar">${ic('lapis')}</button></td></tr>`).join('') || '<tr><td colspan="6" class="vazio-p">Ninguém ainda.</td></tr>'}</tbody></table></div></section>`;
}
const FORM = {
  doc: { lista: 'docs', tit: 'Registro', campos: [['tipo', 'Registro', 'text', 'ex.: Registro no MAPA, SIPEAGRO, Seguro RC'], ['numero', 'Número', 'text'], ['vence', 'Validade', 'date']] },
  drone: { lista: 'drones', tit: 'Drone', campos: [['nome', 'Nome (como a equipe chama)', 'text', 'ex.: T50-03'], ['modelo', 'Modelo', 'text', 'ex.: DJI Agras T50'], ['sisant', 'Registro SISANT/ANAC', 'text'], ['tanque', 'Tanque (L)', 'num'], ['baterias', 'Baterias', 'num'], ['ciclos', 'Ciclos de bateria', 'num']] },
  pessoa: { lista: 'pessoas', tit: 'Pessoa', campos: [['nome', 'Nome', 'text'], ['funcao', 'Função', 'sel', [['piloto', 'Piloto'], ['agronomo', 'Agrônomo (RT)'], ['escritorio', 'Escritório']]], ['caar', 'CAAR ou registro (CREA)', 'text'], ['vence', 'Validade do CAAR', 'date'], ['tel', 'WhatsApp', 'text'], ['obs', 'Observação', 'text']] },
};
function formItem(tipo, item) {
  const F = FORM[tipo], x = item || {};
  abrir(`${cab(`${item ? 'Editar' : 'Novo'}: ${F.tit}`)}<form class="form" id="f-it">${F.campos.map(([k, rot, t, ph]) => t === 'sel' ? `<label>${rot}<select name="${k}">${ph.map(([v, r]) => `<option value="${v}" ${x[k] === v ? 'selected' : ''}>${r}</option>`).join('')}</select></label>` : `<label>${rot}<input name="${k}" ${t === 'date' ? 'type="date"' : t === 'num' ? 'inputmode="decimal"' : ''} value="${esc(t === 'num' ? numIn(x[k]) : x[k] || '')}" ${ph && t !== 'sel' ? `placeholder="${esc(ph)}"` : ''} ${k === 'nome' || k === 'tipo' ? 'required' : ''}></label>`).join('')}
    <div class="j-acoes">${item ? `<button type="button" class="bt bt-verm" id="tira-it">${ic('lixo')} Tirar</button>` : ''}<button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    $('#f-it', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target); F.campos.forEach(([k, , t]) => { if (t === 'num') o[k] = num(o[k]); });
      if (item) Object.assign(item, o); else db()[F.lista].push(Object.assign({ id: uid(tipo[0]) }, o));
      registrar(`${item ? 'editou' : 'cadastrou'} ${F.tit.toLowerCase()} ${o.nome || o.tipo}`); salvar(); fechar(); mostra();
    });
    $('#tira-it', j) && $('#tira-it', j).addEventListener('click', () => confirmar('Tirar da lista?', 'O histórico das aplicações continua com o nome.', 'Tirar', () => { const d = db(); d[F.lista] = d[F.lista].filter((y) => y.id !== item.id); salvar(); mostra(); }));
  });
}
telaFrota.depois = () => {
  $$('[data-novo]').forEach((b) => b.addEventListener('click', () => formItem(b.dataset.novo)));
  $$('[data-edita]').forEach((b) => b.addEventListener('click', () => { const [t, id] = b.dataset.edita.split(':'); formItem(t, db()[FORM[t].lista].find((x) => x.id === id)); }));
  $('[data-convidar]') && $('[data-convidar]').addEventListener('click', () => window.veltriaAbrir.convidar());
};

// ---------------------------------------------------------------- RECEITAS E PRODUTOS
export function telaReceitas() {
  const d = db();
  return `${topo('Receitas', '· receituário agronômico e produtos', `<button type="button" class="bt bt-laranja" data-nova-rec>${ic('mais1')} Receita</button>`)}
  <p class="dica faixa-dica">${ic('lacre')} Sem receita a ordem de serviço fica travada: o piloto não consegue registrar voo.</p>
  <section class="bloco"><div class="tabela-rola"><table class="tabela"><thead><tr><th>Nº</th><th>Emitida</th><th>Contratante</th><th>Produto</th><th>Dose</th><th>Calda</th><th>Alvo</th><th>Cultura</th><th>Agrônomo</th></tr></thead><tbody>
  ${d.receitas.slice().reverse().map((r) => { const p = N.produto(r.produtoId); return `<tr><td><b>${esc(r.numero)}</b></td><td>${dataBr(r.emitida)}</td><td>${esc((N.cliente(r.clienteId) || {}).nome)}</td><td>${esc(p ? p.nome : '')} ${p && p.abelhas ? `<span title="tóxico para abelhas">${ic('abelha', 'laranja')}</span>` : ''}</td><td>${n2(r.dose)} L/ha</td><td>${n0(r.calda)} L/ha</td><td>${esc(r.alvo)}</td><td>${esc(r.cultura)} · ${esc(r.estadio)}</td><td>${esc((N.pessoa(r.agronomoId) || {}).nome)}</td></tr>`; }).join('') || '<tr><td colspan="9" class="vazio-p">Nenhuma receita.</td></tr>'}</tbody></table></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('gota')}<h2>Produtos</h2><button type="button" class="bt bt-p" data-novo-prod>${ic('mais1')} Produto</button></header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Produto</th><th>Ingrediente ativo</th><th>Tipo</th><th>Registro</th><th>Abelhas</th></tr></thead><tbody>${d.produtos.map((p) => `<tr><td><b>${esc(p.nome)}</b></td><td>${esc(p.ingrediente)}</td><td>${esc(p.tipo)}</td><td>${esc(p.registro || '')}</td><td>${p.abelhas ? chip('tóxico para abelhas', 'ambar') : '—'}</td></tr>`).join('') || '<tr><td colspan="5" class="vazio-p">Nenhum produto.</td></tr>'}</tbody></table></div></section>`;
}
telaReceitas.depois = () => {
  const d = db();
  $('[data-novo-prod]').addEventListener('click', () => abrir(`${cab('Produto')}<form class="form" id="f-pr"><label>Nome comercial<input name="nome" required></label><label>Ingrediente ativo<input name="ingrediente" required></label><div class="duas"><label>Tipo<select name="tipo"><option>herbicida</option><option>fungicida</option><option>inseticida</option><option>acaricida</option><option>biológico</option><option>adjuvante</option><option>fertilizante foliar</option></select></label><label>Registro MAPA<input name="registro"></label></div><label class="ck"><input type="checkbox" name="abelhas"> Tóxico para abelhas (aparece o alerta do apiário)</label><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`,
    (j) => $('#f-pr', j).addEventListener('submit', (e) => { e.preventDefault(); const o = lerForm(e.target); d.produtos.push({ id: uid('pr'), nome: o.nome, ingrediente: o.ingrediente, tipo: o.tipo, registro: o.registro, abelhas: !!o.abelhas }); salvar(); fechar(); mostra(); })));
  $('[data-nova-rec]').addEventListener('click', () => {
    if (!d.produtos.length) { toast('Cadastre o produto primeiro.', true); return; }
    if (!d.pessoas.some((p) => p.funcao === 'agronomo')) { toast('Cadastre o agrônomo responsável em Frota e equipe.', true); return; }
    abrir(`${cab('Receita agronômica')}<form class="form" id="f-rc"><div class="duas"><label>Número<input name="numero" required value="${esc(String(d.seq.rec).padStart(4, '0'))}"></label><label>Emitida em<input type="date" name="emitida" value="${hoje()}"></label></div>
      <label>Agrônomo<select name="agronomoId">${opt(d.pessoas.filter((p) => p.funcao === 'agronomo'))}</select></label><label>Contratante<select name="clienteId">${opt(d.clientes)}</select></label>
      <label>Produto<select name="produtoId">${opt(d.produtos)}</select></label><div class="duas"><label>Dose (L/ha)<input name="dose" inputmode="decimal" required></label><label>Calda (L/ha)<input name="calda" inputmode="decimal" required value="10"></label></div>
      <label>Alvo<input name="alvo" required placeholder="ex.: ferrugem-asiática"></label><div class="duas"><label>Cultura<input name="cultura" required></label><label>Estádio<input name="estadio" placeholder="ex.: R1, V8"></label></div>
      <div class="duas"><label>Gota<input name="gota" value="média 200 µm"></label><label>Reentrada (h)<input name="reentradaH" inputmode="numeric" value="24"></label></div><label>Carência (dias)<input name="carenciaD" inputmode="numeric" value="30"></label>
      <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => $('#f-rc', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target); d.seq.rec = Math.max(d.seq.rec, +o.numero + 1 || d.seq.rec + 1);
      d.receitas.push(Object.assign({ id: uid('r'), talhaoIds: [], modalidade: 'aplicação aérea por drone' }, o, { dose: num(o.dose), calda: num(o.calda), reentradaH: num(o.reentradaH), carenciaD: num(o.carenciaD) }));
      registrar(`cadastrou a receita ${o.numero}`); salvar(); fechar(); mostra();
    }));
  });
};

// ---------------------------------------------------------------- RELATÓRIO MAPA
export function telaMapa() {
  const d = db(), mm = mesMapa(), sel = sessionStorage.getItem('faixa-mes') || mm.chave;
  const meses = [...new Set(d.aplicacoes.filter((a) => a.status === 'concluida').map((a) => a.dia.slice(0, 7)).concat([mm.chave]))].sort().reverse();
  const aps = d.aplicacoes.filter((a) => a.status === 'concluida' && a.dia.slice(0, 7) === sel).sort((a, b) => a.dia.localeCompare(b.dia));
  const areaT = aps.reduce((s, a) => s + N.areaAp(a), 0), falta = aps.filter((a) => N.camposMapa(a).faltam.length);
  const [ano, mes] = sel.split('-');
  return `${topo('Relatório MAPA', `· Portaria 298: registro de cada aplicação e o relatório do mês até o dia 15`, `<button type="button" class="bt" data-csv>${ic('baixar')} Planilha (CSV)</button><button type="button" class="bt" data-imp>Imprimir</button>`)}
  <div class="filtros">${meses.map((k) => `<button type="button" class="filtro ${k === sel ? 'ativo' : ''}" data-mes="${esc(k)}">${esc(k.split('-').reverse().join('/'))}</button>`).join('')}</div>
  <section class="kpis kpis4"><div class="kpi"><div><small>Aplicações</small><b>${aps.length}</b></div></div><div class="kpi"><div><small>Área tratada</small><b>${ha(areaT)}</b></div></div><div class="kpi"><div><small>Prontas</small><b class="verde-t">${aps.length - falta.length}</b></div></div><div class="kpi"><div><small>Com dado faltando</small><b class="${falta.length ? 'laranja' : ''}">${falta.length}</b><span>entrega até ${dataBr(new Date(Date.UTC(+ano, +mes, 15)).toISOString().slice(0, 10))}</span></div></div></section>
  <section class="bloco"><div class="tabela-rola"><table class="tabela tabela-mapa"><thead><tr><th>Data</th><th>Contratante</th><th>Propriedade</th><th>Cultura</th><th class="num">Área (ha)</th><th>Produto e dose</th><th class="num">Calda</th><th>Clima</th><th>Receita</th><th>Piloto · drone</th><th></th></tr></thead><tbody>
  ${aps.map((a) => { const c = Object.fromEntries(N.camposMapa(a).campos), f = N.camposMapa(a).faltam; return `<tr class="${f.length ? 'falta' : ''}"><td>${esc(c['Data e horário'])}</td><td>${esc(c.Contratante)}</td><td>${esc(c['Propriedade e município'])}</td><td>${esc(c.Cultura)}</td><td class="num">${esc(c['Área tratada (ha)'])}</td><td>${esc(c['Produto e dose'])}</td><td class="num">${esc(c['Volume de calda'])}</td><td><small>${esc(c['Clima (vento, temp., umidade)'])}</small></td><td>${esc(c['Receituário agronômico'])}</td><td>${esc(c['Piloto e drone'])}</td><td>${f.length ? `<a class="bt bt-p bt-laranja" href="#aplicacao/${esc(a.id)}">Falta ${esc(f[0].toLowerCase())}</a>` : chip('ok', 'verde')}</td></tr>`; }).join('') || '<tr><td colspan="11" class="vazio-p">Nenhuma aplicação concluída nesse mês. O relatório é obrigatório mesmo sem voo: entregue informando zero.</td></tr>'}
  </tbody></table></div></section>
  <p class="dica">Confira os campos com a portaria vigente e com o seu responsável técnico: o MAPA está revendo as regras de aplicação por drone.</p>`;
}
telaMapa.depois = () => {
  $$('[data-mes]').forEach((b) => b.addEventListener('click', () => { sessionStorage.setItem('faixa-mes', b.dataset.mes); mostra(); }));
  $('[data-imp]').addEventListener('click', () => window.print());
  $('[data-csv]').addEventListener('click', () => {
    const sel = sessionStorage.getItem('faixa-mes') || mesMapa().chave, aps = db().aplicacoes.filter((a) => a.status === 'concluida' && a.dia.slice(0, 7) === sel);
    const cab0 = N.camposMapa(aps[0] || { voos: [] }).campos.slice(0, 11).map((x) => x[0]);
    const linhas = [cab0].concat(aps.map((a) => { const c = Object.fromEntries(N.camposMapa(a).campos); return cab0.map((k) => c[k] || ''); }));
    N.baixar(`MAPA-${sel}.csv`, '﻿' + linhas.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n'), 'text/csv;charset=utf-8');
  });
};

// ---------------------------------------------------------------- FINANCEIRO
export function telaFinanceiro() {
  const d = db(), con = d.aplicacoes.filter((a) => a.status === 'concluida');
  const aberto = con.filter((a) => !(a.cobranca && a.cobranca.pago)).sort((a, b) => ((a.cobranca || {}).vence || '9').localeCompare((b.cobranca || {}).vence || '9'));
  const pagos = con.filter((a) => a.cobranca && a.cobranca.pago).sort((a, b) => (b.cobranca.pagoEm || '').localeCompare(a.cobranca.pagoEm || ''));
  const soma = (l) => l.reduce((s, a) => s + N.valorAp(a), 0), atras = aberto.filter((a) => a.cobranca && a.cobranca.vence < hoje());
  const linha = (a, pago) => { const c = N.contrato(a.contratoId), cl = c && N.cliente(c.clienteId); return `<tr><td>${dataBr(a.dia)}</td><td><b>${esc(cl ? cl.nome : '')}</b><small>${esc(N.nomeTalhao(N.talhao(a.talhaoId)))} · ${esc(c ? c.numero : '')}</small></td><td class="num">${ha(N.areaAp(a))}</td><td class="num"><b>${brl(N.valorAp(a))}</b></td><td>${a.cobranca ? esc(a.cobranca.nf || 'sem nota') : chip('aguardando aceite', 'ambar')}</td><td>${pago ? `pago ${dataBr(a.cobranca.pagoEm)}` : a.cobranca ? (a.cobranca.vence < hoje() ? chip(`venceu ${dataBr(a.cobranca.vence)}`, 'verm') : `vence ${dataBr(a.cobranca.vence)}`) : '—'}</td><td>${pago ? '' : a.cobranca ? `<button type="button" class="bt bt-p bt-verde" data-pago="${esc(a.id)}">Recebido</button> <a class="bt bt-p" target="_blank" rel="noopener" href="${wa(cl && cl.tel, `Olá, ${cl ? cl.contato || cl.nome : ''}. Lembrete: ${brl(N.valorAp(a))} da aplicação no ${N.nomeTalhao(N.talhao(a.talhaoId))} (${dataBr(a.dia)}), vencimento ${dataBr(a.cobranca.vence)}. ${d.empresa.nome}`)}">${ic('zap')} Lembrar</a>` : `<a class="bt bt-p" href="#aplicacao/${esc(a.id)}">Pedir aceite</a>`}</td></tr>`; };
  return `${topo('Financeiro', '· cobrança por hectare aplicado', '')}
  <section class="kpis kpis4"><div class="kpi"><div><small>A receber</small><b>${brl(soma(aberto))}</b><span>${aberto.length} aplicações</span></div></div><div class="kpi"><div><small>Atrasado</small><b class="${atras.length ? 'verm' : ''}">${brl(soma(atras))}</b></div></div><div class="kpi"><div><small>Recebido (30 dias)</small><b class="verde-t">${brl(soma(pagos.filter((a) => (a.cobranca.pagoEm || '') >= diaMais(hoje(), -30))))}</b></div></div><div class="kpi"><div><small>Hectares cobrados</small><b>${ha(con.reduce((s, a) => s + N.areaAp(a), 0))}</b></div></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('dinheiro')}<h2>A receber</h2></header><div class="tabela-rola"><table class="tabela"><thead><tr><th>Aplicação</th><th>Contratante</th><th class="num">Área</th><th class="num">Valor</th><th>Nota</th><th>Vencimento</th><th></th></tr></thead><tbody>${aberto.map((a) => linha(a)).join('') || '<tr><td colspan="7" class="vazio-p">Nada em aberto.</td></tr>'}</tbody></table></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('ok')}<h2>Recebidos</h2></header><div class="tabela-rola"><table class="tabela"><thead><tr><th>Aplicação</th><th>Contratante</th><th class="num">Área</th><th class="num">Valor</th><th>Nota</th><th>Pagamento</th><th></th></tr></thead><tbody>${pagos.slice(0, 30).map((a) => linha(a, true)).join('') || '<tr><td colspan="7" class="vazio-p">Nenhum ainda.</td></tr>'}</tbody></table></div></section>`;
}
telaFinanceiro.depois = () => $$('[data-pago]').forEach((b) => b.addEventListener('click', () => { const a = N.aplicacao(b.dataset.pago); a.cobranca.pago = true; a.cobranca.pagoEm = hoje(); registrar(`recebeu ${brl(N.valorAp(a))}`); salvar(); toast('Recebimento registrado.'); mostra(); }));

// ---------------------------------------------------------------- ORÇAMENTOS (2 minutos pelo WhatsApp)
export function telaOrcamentos() {
  const d = db();
  return `${topo('Orçamentos', '· do arquivo do produtor ao preço em 2 minutos', '')}
  <div class="orc-grade"><section class="bloco"><header class="bloco-cab">${ic('orc')}<h2>Novo orçamento</h2></header><form class="form" id="f-orc">
    <div class="duas"><label>Produtor<input name="cliente" required></label><label>WhatsApp<input name="tel" inputmode="tel"></label></div>
    <label class="soltar-arq">${ic('baixar')} <span><b>Arraste o .zip do CAR ou o KML</b> que o produtor mandou: a área sai sozinha.</span><input type="file" id="orc-arq" accept=".zip,.kml,.kmz,.geojson,.json"></label>
    <div class="duas"><label>Área (ha)<input name="area" inputmode="decimal" required></label><label>Preço por hectare (R$)<input name="preco" inputmode="decimal" required value="${numIn(d.cfg.precoHa)}"></label></div>
    <div class="duas"><label>Deslocamento (km, ida)<input name="km" inputmode="decimal" value="0"></label><label>R$ por km rodado<input name="kmPreco" inputmode="decimal" value="${numIn(d.cfg.kmPreco)}"></label></div>
    <p class="total-form" id="orc-total"></p>
    <div class="j-acoes"><button class="bt bt-verde">${ic('zap')} Enviar no WhatsApp</button></div></form></section>
    <section class="bloco"><header class="bloco-cab">${ic('receita')}<h2>Enviados</h2></header><ul class="lista-orc">${d.orcamentos.slice().reverse().map((o) => `<li><div><b>${esc(o.numero)} · ${esc(o.cliente)}</b><small>${ha(o.areaHa)} × ${brl(o.precoHa)} + ${n0(o.km)} km · ${dataBr(o.criado)}</small></div><b>${brl(o.areaHa * o.precoHa + o.km * 2 * (o.kmPreco || d.cfg.kmPreco))}</b><button type="button" class="bt bt-p" data-virar="${esc(o.id)}">Virar contrato</button></li>`).join('') || '<li class="vazio-p">Nenhum orçamento ainda.</li>'}</ul></section></div>`;
}
telaOrcamentos.depois = () => {
  const d = db(), f = $('#f-orc');
  const total = () => { const t = num(f.area.value) * num(f.preco.value) + num(f.km.value) * 2 * num(f.kmPreco.value); $('#orc-total').innerHTML = `Total: <b>${brl(t)}</b> <small>(${ha(num(f.area.value))} × ${brl(num(f.preco.value))} + ${n0(num(f.km.value) * 2)} km rodados)</small>`; return t; };
  ['area', 'preco', 'km', 'kmPreco'].forEach((k) => f[k].addEventListener('input', total)); total();
  $('#orc-arq').addEventListener('change', async (e) => { const arq = e.target.files[0]; if (!arq) return; try { const r = await lerArquivo(arq); const ps = r.areas.filter((a) => !/APP|RESERVA|VEGETACAO|HIDRO|NASCENTE/i.test(a.camada || '')); const im = ps.find((a) => /IMOVEL/i.test(a.camada || '')); const area = im ? areaHa(im.pol) : ps.reduce((s, a) => s + areaHa(a.pol), 0); f.area.value = numIn(Math.round(area * 10) / 10); total(); toast(`Área lida do arquivo: ${ha(area)}.`); } catch (x) { toast(x.message, true); } });
  f.addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(f), t = total(), n = d.seq.orc++;
    const orc = { id: uid('o'), numero: `ORC-${String(n).padStart(4, '0')}`, cliente: o.cliente, tel: o.tel, areaHa: num(o.area), precoHa: num(o.preco), km: num(o.km), kmPreco: num(o.kmPreco), criado: hoje(), status: 'enviado' };
    d.orcamentos.push(orc); registrar(`orçamento ${orc.numero}`); salvar();
    window.open(wa(o.tel, `Olá, ${o.cliente}! Orçamento ${orc.numero} da ${d.empresa.nome} para aplicação com drone:\n• Área: ${ha(orc.areaHa)} × ${brl(orc.precoHa)}/ha\n• Deslocamento: ${n0(orc.km * 2)} km\nTotal: ${brl(t)}\nInclui: relatório de cada talhão com o trajeto do drone, o clima de cada voo e a dose conferida; pausa sem custo se o vento passar de ${d.cfg.ventoMax} km/h; cobrança pela área aplicada de verdade. Validade: 10 dias.`), '_blank', 'noopener');
    mostra();
  });
  $$('[data-virar]').forEach((b) => b.addEventListener('click', () => { toast('Cadastre a fazenda do produtor e faça o contrato com a área do orçamento.'); ir('fazendas'); }));
};

// ---------------------------------------------------------------- CONFIGURAÇÕES
export function telaConfig() {
  const d = db(), e = d.empresa, c = d.cfg;
  return `${topo('Configurações', '', '')}
  <div class="cfg-grade">
  <section class="bloco"><header class="bloco-cab">${ic('casa')}<h2>Empresa (aparece no relatório e no contrato)</h2></header><form class="form" id="f-emp">
    <label>Nome<input name="nome" required value="${esc(e.nome)}"></label><div class="duas"><label>CNPJ<input name="cnpj" value="${esc(e.cnpj)}"></label><label>WhatsApp<input name="tel" value="${esc(e.tel)}"></label></div>
    <div class="duas"><label>Cidade<input name="cidade" value="${esc(e.cidade)}"></label><label>UF<input name="uf" maxlength="2" value="${esc(e.uf)}"></label></div>
    <div class="duas"><label>Registro MAPA<input name="regMapa" value="${esc(e.regMapa)}"></label><label>SIPEAGRO<input name="sipeagro" value="${esc(e.sipeagro)}"></label></div>
    <div class="j-acoes"><button class="bt bt-laranja">Salvar</button></div></form></section>
  <section class="bloco"><header class="bloco-cab">${ic('vento')}<h2>Regras de clima (liberam ou travam o voo)</h2></header><form class="form" id="f-cl">
    <div class="duas"><label>Vento máximo (km/h)<input name="ventoMax" inputmode="decimal" value="${numIn(c.ventoMax)}"></label><label>Vento mínimo (km/h)<input name="ventoMin" inputmode="decimal" value="${numIn(c.ventoMin)}"></label></div>
    <div class="duas"><label>Delta T mínimo (°C)<input name="deltaMin" inputmode="decimal" value="${numIn(c.deltaMin)}"></label><label>Delta T máximo (°C)<input name="deltaMax" inputmode="decimal" value="${numIn(c.deltaMax)}"></label></div>
    <div class="duas"><label>Temperatura máxima (°C)<input name="tempMax" inputmode="decimal" value="${numIn(c.tempMax)}"></label><label>Umidade mínima (%)<input name="umidMin" inputmode="decimal" value="${numIn(c.umidMin)}"></label></div>
    <div class="duas"><label>Largura da faixa (m)<input name="largura" inputmode="decimal" value="${numIn(c.largura)}"></label><label>Contestação do produtor (h)<input name="contestacaoH" inputmode="numeric" value="${esc(c.contestacaoH)}"></label></div>
    <div class="duas"><label>Preço padrão por ha (R$)<input name="precoHa" inputmode="decimal" value="${numIn(c.precoHa)}"></label><label>Pagamento padrão (dias após o aceite)<input name="pagamentoDias" inputmode="numeric" value="${esc(c.pagamentoDias)}"></label></div>
    <div class="j-acoes"><button class="bt bt-laranja">Salvar regras</button></div></form></section>
  <section class="bloco"><header class="bloco-cab">${ic('equipe')}<h2>Minha conta</h2></header>
    ${conta() ? `<div class="cfg-bts"><button type="button" class="bt" data-conta="perfil">Meu perfil</button><button type="button" class="bt" data-conta="equipe">Equipe e convites</button><button type="button" class="bt" data-conta="assinatura">Minha assinatura</button><button type="button" class="bt" data-conta="configuracoes">Conta e segurança</button><button type="button" class="bt bt-verm" data-conta="sair">Sair</button></div>`
    : '<p>Esta é a demonstração: os dados ficam só neste aparelho. Para usar de verdade, assine o Hersa e entre com o seu e-mail; a conta começa em branco e a equipe entra por convite.</p><a class="bt bt-laranja" target="_top" href="../../../app/hersa/">Assinar o Hersa</a>'}
    <p><button type="button" class="bt" data-letra>Aa · tamanho da letra</button></p></section>
  <section class="bloco"><header class="bloco-cab">${ic('baixar')}<h2>Cópia e trazer dados</h2></header>
    <p class="dica">Guarde uma cópia de tudo num arquivo. Na conta, os dados já ficam na nuvem; a cópia é uma garantia a mais.</p>
    <div class="cfg-bts"><button type="button" class="bt" data-copia>${ic('baixar')} Baixar cópia</button><label class="bt">Restaurar cópia<input type="file" id="restaura" accept=".json" hidden></label><label class="bt">Trazer clientes (CSV)<input type="file" id="cli-csv" accept=".csv,.txt" hidden></label></div>
    ${conta() ? '' : '<p><button type="button" class="bt" data-recomecar>Recomeçar a demonstração</button> <button type="button" class="bt" data-branco>Ver a conta em branco</button></p>'}</section>
  <section class="bloco"><header class="bloco-cab">${ic('receita')}<h2>Histórico de alterações</h2></header><ul class="log">${d.log.slice(0, 30).map((l) => `<li><small>${dataBr(l.em)} ${esc(String(l.em || '').slice(11, 16))} · ${esc(l.quem)}</small> ${esc(l.acao)}</li>`).join('') || '<li class="vazio-p">Nada ainda.</li>'}</ul></section>
  </div>`;
}
telaConfig.depois = () => {
  const d = db();
  $('#f-emp').addEventListener('submit', (e) => { e.preventDefault(); Object.assign(d.empresa, lerForm(e.target)); d.empresa.uf = (d.empresa.uf || '').toUpperCase(); registrar('alterou os dados da empresa'); salvar(); toast('Empresa salva.'); });
  $('#f-cl').addEventListener('submit', (e) => { e.preventDefault(); const o = lerForm(e.target); Object.keys(o).forEach((k) => { d.cfg[k] = num(o[k]); }); registrar('alterou as regras de clima'); salvar(); toast('Regras salvas.'); });
  $$('[data-conta]').forEach((b) => b.addEventListener('click', () => { const f = window.veltriaAbrir && window.veltriaAbrir[b.dataset.conta]; if (f) f(); }));
  $('[data-copia]').addEventListener('click', () => N.baixar(`hersa-copia-${hoje()}.json`, JSON.stringify(d), 'application/json'));
  $('#restaura').addEventListener('change', async (e) => { const arq = e.target.files[0]; if (!arq) return; try { const x = JSON.parse(await arq.text()); if (!Array.isArray(x.talhoes)) throw new Error(); confirmar('Restaurar a cópia?', 'Os dados atuais são trocados pelos da cópia.', 'Restaurar', () => { N.trocarDados(x); toast('Cópia restaurada.'); mostra(); }); } catch (x2) { toast('Esse arquivo não é uma cópia do Hersa.', true); } });
  $('#cli-csv').addEventListener('change', async (e) => {
    const arq = e.target.files[0]; if (!arq) return; const ls = (await arq.text()).split(/\r?\n/).filter((l) => l.trim()); const sep = ls[0].includes(';') ? ';' : ',';
    const cab0 = ls[0].split(sep).map((x) => x.trim().toLowerCase()), i = (re) => cab0.findIndex((x) => re.test(x));
    const iN = i(/nome|cliente|produtor/), iT = i(/tel|whats|cel/), iD = i(/cpf|cnpj|doc/); if (iN < 0) { toast('Não achei a coluna “nome” no arquivo.', true); return; }
    let n = 0; ls.slice(1).forEach((l) => { const c = l.split(sep); const nome = (c[iN] || '').trim(); if (!nome || d.clientes.some((x) => x.nome.toLowerCase() === nome.toLowerCase())) return; d.clientes.push({ id: uid('c'), nome, tel: iT >= 0 ? c[iT] : '', doc: iD >= 0 ? c[iD] : '', contato: '' }); n++; });
    registrar(`trouxe ${n} clientes de planilha`); salvar(); toast(`${n} clientes trazidos.`);
  });
  $('[data-recomecar]') && $('[data-recomecar]').addEventListener('click', () => { const r = $('#recomecar'); if (r) r.click(); });
  $('[data-branco]') && $('[data-branco]').addEventListener('click', () => confirmar('Ver a conta em branco?', 'É como a conta começa depois de assinar. Para voltar ao exemplo, use “Recomeçar a demonstração”.', 'Ver em branco', () => { N.trocarDados(vazio('Minha empresa de aplicação')); mostra(); }));
};
export { exemplo };
