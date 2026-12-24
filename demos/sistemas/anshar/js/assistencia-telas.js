// Anshar · assistência técnica, telas da parte 2 (22-assistencia2.sql): bancada por situação, peças com reserva e produção por técnico no mês.
// Textos e contas sem tela: assistencia-regras.js. A folha da OS continua em assistencia.js.
import { esc, ico, brl, num, qtdBR, hoje, dataBR, dataCurta, janela, toast, acha, plural, baixarCSV, zap } from './util.js';
import { S, por, pode, tem, nomePessoa, avatar, linkOrcamento } from './ponte.js';
import { desenhar } from './app.js';
import { visivel } from './perfil.js';
import { SITUACOES, situacaoDe, QUALIDADES, disponivel, FINS, esperaCliente, diasDesde, haDias, msgLembrete, retrabalhoPct } from './assistencia-regras.js';
import { janelaTermos } from './assistencia-mais.js'; // parte 5: termos e garantias da empresa

const VIVAS = ['orcamento', 'fila', 'fazendo', 'pronto'];
const erro = (e) => toast(e.message, 'erro');
const opPessoas = (sel) => `<option value="">Todos os técnicos</option>${(S.ctx.equipe || []).map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}`;

// ---------------------------------------------------------------- bancada: OS abertas por situação
const B = { d: null, sit: '', quem: '', texto: '' };
const ORDEM = [...SITUACOES, ...FINS].map((s) => s.k);
const lerB = () => S.api.rpc('os_bancada', { p_espaco: S.espaco }).then((d) => { B.d = d || []; if (location.hash.startsWith('#/bancada')) desenhar(true); });
// esperando o cliente: desde o último orçamento enviado; sem envio, desde a entrada (ou a última aprovação, se o valor subiu)
const diasB = (f) => diasDesde(f.orcamento_em || f.espera_desde);
// respondeu pelo link nas últimas 24 horas: sobe para o topo da bancada (parte 6)
const respondeu = (p) => (p.resposta && p.resposta_em && Date.now() - new Date(p.resposta_em).getTime() < 864e5 ? 1 : 0);
const linhasB = () => { const fm = new Map((B.d || []).map((x) => [x.pedido_id, x]));
  return S.D.pedidos.filter((p) => fm.has(p.id) && VIVAS.includes(p.etapa) && (!S.unidade || p.unidade_id === S.unidade)).map((p) => ({ p, f: fm.get(p.id), s: situacaoDe(p, fm.get(p.id)), c: por('clientes', p.cliente_id) })); };
export const bancada = {
  entra({ q }) { B.sit = q?.get('sit') || B.sit; B.d = null; lerB().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Bancada</h1><p class="dica">Cada aparelho na situação em que está. Toque numa situação para filtrar.</p></div><div class="cab-dir">${pode('vender') && visivel('receber') ? `<a class="bt bt-pri" href="#/receber">${ico('mais')}Receber aparelho</a>` : ''}${pode('gestao') && S.ctx.grava ? `<button class="bt" data-a="bcTaxa">Taxa de diagnóstico: ${Number(S.cfg.os_taxa_diagnostico) > 0 ? brl(S.cfg.os_taxa_diagnostico) : 'não cobra'}</button><button class="bt" data-a="bcTermos">Termos e garantias</button>` : ''}<button class="bt" data-a="bcCsv">${ico('baixar')}Baixar planilha</button></div></header>`;
    if (!B.d) return `${cab}<p class="nada">Buscando os aparelhos…</p>`;
    const todas = linhasB(), conta = (k) => todas.filter((x) => x.s.k === k).length, espera = todas.filter((x) => esperaCliente(x.p, x.f)).length;
    const L = todas.filter((x) => (!B.sit || (B.sit === 'espera' ? esperaCliente(x.p, x.f) : x.s.k === B.sit)) && (!B.quem || x.p.responsavel === B.quem) && (!B.texto || acha(B.texto, x.p.numero, x.p.objeto, x.c?.nome, x.c?.telefone, x.f.serie)))
      .sort((a, b) => respondeu(b.p) - respondeu(a.p) || (B.sit === 'espera' ? diasB(b.f) - diasB(a.f) : 0) || ORDEM.indexOf(a.s.k) - ORDEM.indexOf(b.s.k) || (a.p.prazo || '9').localeCompare(b.p.prazo || '9'));
    return `${cab}<div class="rc-sits" role="group" aria-label="Filtrar por situação"><button data-a="bcSit" data-v="" aria-pressed="${!B.sit}">Todas <b>${todas.length}</b></button><button data-a="bcSit" data-v="espera" aria-pressed="${B.sit === 'espera'}" class="sit-espera">Esperando o cliente <b>${espera}</b></button>${[...SITUACOES.filter((s) => s.k !== 'entregue'), ...FINS.filter((s) => conta(s.k) || B.sit === s.k)].map((s) => `<button data-a="bcSit" data-v="${s.k}" aria-pressed="${B.sit === s.k}" class="sit-${s.k}">${esc(s.n)} <b>${conta(s.k)}</b></button>`).join('')}</div>
    <div class="filtros"><label class="so-leitor" for="bct">Buscar</label><input id="bct" data-bc="texto" type="search" placeholder="Nº, cliente, telefone, aparelho ou IMEI" value="${esc(B.texto)}">${S.ctx.cargo === 'tecnico' ? '' : `<label class="so-leitor" for="bcq">Técnico</label><select id="bcq" data-bc="quem">${opPessoas(B.quem)}</select>`}</div>
    <div class="rola"><table class="tab rc-bancada"><thead><tr><th>Nº</th><th>Aparelho e cliente</th><th>Situação</th><th>Técnico</th><th>Entregar até</th><th class="d">Total</th></tr></thead><tbody>${L.map(({ p, f, s, c }) => `<tr>
      <td>${p.numero}</td><td><a href="#/pedido/${p.id}">${esc(p.objeto || p.titulo)}</a>${p.prioridade ? ' <span class="urgente">Urgente</span>' : ''}${respondeu(p) ? ` <span class="etq ${p.resposta === 'aceito' ? 'sit-pronto' : 'sit-peca'}">${p.resposta === 'aceito' ? 'Aprovou pelo link' : 'Recusou pelo link'}</span>` : ''}<small>${esc(c?.nome || 'Sem cliente')}${f.serie ? ` · ${esc(f.serie)}` : ''}</small></td>
      <td data-l="Situação"><span class="etq sit-${s.k}">${esc(s.n)}</span>${s.k === 'pronto' || f.fim ? `<small>${f.avisado_em ? `avisado ${dataCurta(f.avisado_em)}` : 'cliente ainda não avisado'}</small>` : ''}${esperaCliente(p, f) ? `<small class="${diasB(f) >= 3 ? 'deve' : ''}">esperando o cliente ${haDias(diasB(f))}${f.lembrado_em ? ` · lembrado ${dataCurta(f.lembrado_em)}` : ''}</small>${pode('vender') && S.ctx.grava && c?.telefone ? `<button class="link" data-a="bcLembra" data-id="${p.id}">Lembrar o cliente</button>` : ''}` : ''}</td>
      <td data-l="Técnico">${p.responsavel ? `<span class="com-av">${avatar(p.responsavel, 'mini')}${esc(nomePessoa(p.responsavel).split(' ')[0])}</span>` : '<span class="dica">Ninguém</span>'}</td>
      <td data-l="Entregar até" class="${p.prazo && p.prazo < hoje() ? 'deve' : ''}">${p.prazo ? dataBR(p.prazo) : ''}</td><td class="d" data-l="Total">${brl(p.total)}</td></tr>`).join('') || `<tr><td colspan="6" class="nada">${todas.length ? 'Nenhum aparelho com esse filtro.' : 'Nenhum aparelho na bancada agora.'}</td></tr>`}</tbody></table></div>`;
  },
  acoes: {
    bcSit(b) { B.sit = b.dataset.v; desenhar(true); },
    bcTermos: () => janelaTermos(),
    // lembrar quem está com o orçamento na mão: WhatsApp com o texto e o link de aprovar; na volta, pergunta se enviou e anota na OS
    bcLembra(b) { const x = linhasB().find((y) => y.p.id === b.dataset.id); if (!x?.c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
      zap(x.c.telefone, msgLembrete(x.p, x.c, S.cfg.nome, S.demo ? '' : linkOrcamento(x.p), diasB(x.f)));
      setTimeout(() => janela({ titulo: 'Conseguiu enviar o lembrete?', botao: 'Sim, enviei', corpo: `<p>Abrimos o WhatsApp com o lembrete para ${esc(x.c.nome)}. Só fica marcado na OS ${x.p.numero} se você enviou.</p>`,
        async envia() { await S.api.rpc('os_avisou', { p_pedido: x.p.id, p_tipo: 'lembrete' }); await lerB(); toast('Lembrete marcado na OS'); } }), 1200); },
    // taxa cobrada quando o aparelho volta sem conserto (só se o atendente marcar na hora)
    bcTaxa() { janela({ titulo: 'Taxa de diagnóstico', botao: 'Salvar', corpo: `<p>Quando o aparelho volta sem conserto (sem conserto, orçamento recusado ou devolvido), o atendente pode cobrar esta taxa. Deixe 0 para não cobrar.</p>
      <label>Valor da taxa (R$)<input name="v" inputmode="decimal" value="${esc(String(Number(S.cfg.os_taxa_diagnostico) || 0).replace('.', ','))}"></label>`,
    async envia(d) { const v = String(d.v || '').trim() ? num(d.v) : 0; if (!Number.isFinite(v) || v < 0) throw new Error('Confira o valor da taxa.');
      await S.api.rpc('os_taxa', { p_espaco: S.espaco, p_valor: v }); S.cfg = { ...S.cfg, os_taxa_diagnostico: v }; desenhar(true); toast(v > 0 ? `Taxa de diagnóstico: ${brl(v)}` : 'Sem taxa de diagnóstico'); } }); },
    bcCsv() { if (!baixarCSV('bancada.csv', linhasB().map(({ p, f, s, c }) => ({ os: p.numero, aparelho: p.objeto, serie: f.serie, cliente: c?.nome, telefone: c?.telefone, situacao: s.n, tecnico: p.responsavel ? nomePessoa(p.responsavel) : '', entregar_ate: dataBR(p.prazo), total: Number(p.total) })))) toast('Nenhum aparelho na bancada.', 'erro'); },
  },
  digita(t) { if (t.dataset.bc === 'texto') { B.texto = t.value; const pos = t.selectionStart; desenhar(true); const n = document.getElementById('bct'); n?.focus(); try { n?.setSelectionRange(pos, pos); } catch { /* sem cursor */ } } },
  muda(t) { if (t.dataset.bc === 'quem') { B.quem = t.value; desenhar(true); } },
};

// ---------------------------------------------------------------- peças: físico, reservado nas OS abertas e disponível; modelo compatível, qualidade e garantia
const PC = { d: null, texto: '', so: '' };
const lerPC = () => S.api.rpc('os_reservas', { p_espaco: S.espaco, p_unidade: S.unidade }).then((d) => { PC.d = d || []; if (location.hash.startsWith('#/os-pecas')) desenhar(true); });
const qual = (k) => QUALIDADES.find(([x]) => x === k)?.[1] || '';
export const pecas = {
  entra() { PC.d = null; lerPC().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Peças e reservas</h1><p class="dica">Peça posta numa OS aberta fica reservada para ela. Sai do estoque na entrega do aparelho; se a OS for cancelada, a reserva some.</p></div><div class="cab-dir">${pode('estoque') ? `<a class="bt" href="#/itens">${ico('itens')}Cadastrar peça</a>` : ''}</div></header>`;
    if (!PC.d) return `${cab}<p class="nada">Buscando as peças…</p>`;
    const L = PC.d.filter((r) => (!PC.texto || acha(PC.texto, r.nome, r.codigo, r.compativel, r.categoria)) && (!PC.so || (PC.so === 'reservadas' ? Number(r.reservado) > 0 : disponivel(r) <= 0)));
    return `${cab}${tem('estoque') ? '' : '<p class="aviso-p">O seu plano não controla estoque: a reserva aparece, mas o físico fica em zero.</p>'}
    <div class="filtros"><label class="so-leitor" for="pct">Buscar</label><input id="pct" data-pc="texto" type="search" placeholder="Peça, código ou modelo (ex.: A54)" value="${esc(PC.texto)}"><label class="so-leitor" for="pcs">Mostrar</label><select id="pcs" data-pc="so"><option value="">Todas as peças</option><option value="reservadas" ${PC.so === 'reservadas' ? 'selected' : ''}>Só as reservadas</option><option value="faltando" ${PC.so === 'faltando' ? 'selected' : ''}>Sem nenhuma livre</option></select></div>
    <div class="rola"><table class="tab rc-pecas"><thead><tr><th>Peça</th><th>Qualidade</th><th>Garantia</th><th class="d">No estoque</th><th class="d">Reservada</th><th class="d">Livre</th><th></th></tr></thead><tbody>${L.map((r) => { const d = disponivel(r); return `<tr>
      <td><b>${esc(r.nome)}</b>${r.compativel ? `<small>Serve em: ${esc(r.compativel)}</small>` : ''}</td><td data-l="Qualidade">${esc(qual(r.qualidade)) || '<span class="dica">Não anotada</span>'}</td><td data-l="Garantia">${r.garantia_dias != null ? plural(r.garantia_dias, 'dia', 'dias') : ''}</td>
      <td class="d" data-l="No estoque">${qtdBR(r.fisico)}</td><td class="d" data-l="Reservada">${Number(r.reservado) > 0 ? `${qtdBR(r.reservado)}<small>OS ${r.pedidos.map((n) => esc(n)).join(', ')}</small>` : '0'}</td>
      <td class="d ${d <= 0 ? 'deve' : ''}" data-l="Livre"><b>${qtdBR(d)}</b></td><td>${S.ctx.grava && (pode('estoque') || pode('vender')) ? `<button class="link" data-a="pcEdita" data-id="${r.item_id}">Dados da peça</button>` : ''}</td></tr>`; }).join('') || `<tr><td colspan="7" class="nada">${PC.d.length ? 'Nenhuma peça com esse filtro.' : 'Nenhuma peça cadastrada. Cadastre em Itens, como produto.'}</td></tr>`}</tbody></table></div>`;
  },
  acoes: {
    pcEdita(b) { const r = PC.d.find((x) => x.item_id === b.dataset.id); if (!r) return;
      janela({ titulo: r.nome, botao: 'Salvar', corpo: `<label>Modelos em que serve<input name="compativel" maxlength="200" value="${esc(r.compativel)}" placeholder="Ex.: Galaxy A54, A55"></label>
        <label>Qualidade<select name="qualidade"><option value="">Não sei</option>${QUALIDADES.map(([k, n]) => `<option value="${k}" ${r.qualidade === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Garantia da peça (dias)<input name="garantia_dias" type="number" min="0" max="3650" inputmode="numeric" value="${esc(r.garantia_dias ?? '')}" placeholder="Ex.: 90"></label>`,
      async envia(d) { await S.api.rpc('salvar_peca', { p_item: r.item_id, p: { compativel: d.compativel, qualidade: d.qualidade || null, garantia_dias: d.garantia_dias === '' ? null : Number(d.garantia_dias) } }); await lerPC(); toast('Peça salva'); } }); },
  },
  digita(t) { if (t.dataset.pc === 'texto') { PC.texto = t.value; const pos = t.selectionStart; desenhar(true); const n = document.getElementById('pct'); n?.focus(); try { n?.setSelectionRange(pos, pos); } catch { /* sem cursor */ } } },
  muda(t) { if (t.dataset.pc === 'so') { PC.so = t.value; desenhar(true); } },
};

// ---------------------------------------------------------------- produção por técnico no mês (a comissão de cada um fica em Comissões)
const PR = { mes: hoje().slice(0, 7), d: null };
// parte 5: diagnóstico, reparo e retrabalho (os_producao_tipos) e a comissão do mês (Comissões), se a empresa usa e a pessoa vê o financeiro
const lerPR = () => Promise.all([S.api.rpc('os_producao', { p_espaco: S.espaco, p_mes: PR.mes + '-01' }), S.api.rpc('os_producao_tipos', { p_espaco: S.espaco, p_mes: PR.mes + '-01' }).catch(() => null),
  pode('financeiro') && tem('comissao') && visivel('comissao') ? S.api.rpc('comissoes_mes', { p_espaco: S.espaco, p_mes: PR.mes + '-01' }).catch(() => null) : null]).then(([d, t, c]) => {
  const tp = new Map((t?.pessoas || []).map((x) => [x.usuario, x])), cm = new Map((c?.pessoas || []).map((x) => [x.usuario, x]));
  PR.d = { ...d, pessoas: (d?.pessoas || []).map((x) => ({ ...x, ...(tp.get(x.usuario) || { reparos: 0, diagnosticos: 0, retrabalho: 0, voltaram: x.retornos }), comissao: cm.get(x.usuario)?.comissao })), comissoes: !!c?.pessoas?.some((x) => Number(x.comissao) > 0) };
  if (location.hash.startsWith('#/os-producao')) desenhar(true); });
export const producao = {
  entra() { PR.d = null; lerPR().catch(erro); },
  render() {
    const vCom = pode('financeiro') && visivel('comissao'), L = PR.d?.pessoas || [];
    const cab = `<header class="cab"><div><h1>Produção por técnico</h1><p class="dica">Aparelhos entregues no mês por quem fez. Reparo é o que saiu consertado; diagnóstico, o que voltou sem conserto; retrabalho, o retorno na garantia refeito. “Voltaram” conta para o técnico da OS original.</p></div><div class="cab-dir"><label class="lado-a">Mês<input type="month" data-pr="mes" value="${PR.mes}" max="${hoje().slice(0, 7)}"></label>${vCom ? `<a class="bt" href="#/comissao">${ico('clientes')}Ver a comissão de cada um</a>` : ''}${L.length ? `<button class="bt" data-a="prCsv">${ico('baixar')}Baixar planilha</button>` : ''}</div></header>`;
    if (!PR.d) return `${cab}<p class="nada">Somando…</p>`;
    const s = (k) => L.reduce((a, x) => a + Number(x[k] || 0), 0);
    return `${cab}${PR.d.todos ? '' : '<p class="dica">Você vê só a sua produção. A equipe inteira aparece para o dono e o gerente.</p>'}
    <div class="tres-n"><div><b>${s('entregues')}</b><span>aparelhos entregues</span></div><div><b>${brl(s('servicos'))}</b><span>em serviço (mão de obra)</span></div><div><b>${brl(s('pecas'))}</b><span>em peças e acessórios</span></div></div>
    <div class="rola"><table class="tab"><thead><tr><th>Técnico</th><th class="d">Reparos</th><th class="d">Diagnósticos</th><th class="d">Retrabalho</th><th class="d">Serviço</th><th class="d">Peças</th><th class="d">Total</th><th class="d">Voltaram na garantia</th><th class="d">Na bancada agora</th>${PR.d.comissoes ? '<th class="d">Comissão</th>' : ''}</tr></thead><tbody>${L.map((x) => `<tr>
      <td>${x.usuario ? `<span class="com-av">${avatar(x.usuario, 'mini')}<b>${esc(nomePessoa(x.usuario))}</b></span>` : '<span class="dica">Sem técnico na OS</span>'}</td><td class="d" data-l="Reparos">${x.reparos}</td><td class="d" data-l="Diagnósticos">${x.diagnosticos}</td>
      <td class="d ${Number(x.retrabalho) > 0 ? 'deve' : ''}" data-l="Retrabalho">${x.retrabalho}${Number(x.retrabalho) > 0 ? `<small>${retrabalhoPct(x)}%</small>` : ''}</td><td class="d" data-l="Serviço">${brl(x.servicos)}</td><td class="d" data-l="Peças">${brl(x.pecas)}</td><td class="d" data-l="Total">${brl(x.total)}</td>
      <td class="d ${Number(x.retornos) > 0 ? 'deve' : ''}" data-l="Voltaram">${x.retornos}</td><td class="d" data-l="Na bancada">${x.na_bancada}</td>${PR.d.comissoes ? `<td class="d" data-l="Comissão">${x.comissao != null ? brl(x.comissao) : '—'}</td>` : ''}</tr>`).join('') || '<tr><td colspan="10" class="nada">Nenhum aparelho entregue neste mês.</td></tr>'}</tbody></table></div>
    ${vCom ? '<p class="dica">A comissão de cada técnico é calculada pelas regras de Comissões e só fica liberada na parte que o cliente já pagou.</p>' : ''}`;
  },
  acoes: { prCsv() { baixarCSV(`producao-${PR.mes}.csv`, (PR.d?.pessoas || []).map((x) => ({ tecnico: x.usuario ? nomePessoa(x.usuario) : 'Sem técnico', entregues: x.entregues, reparos: Number(x.reparos), diagnosticos: Number(x.diagnosticos), retrabalho: Number(x.retrabalho), comissao: x.comissao != null ? Number(x.comissao) : '', servico: Number(x.servicos), pecas: Number(x.pecas), total: Number(x.total), voltaram_garantia: x.retornos, na_bancada: x.na_bancada }))); } },
  muda(t) { if (t.dataset.pr === 'mes' && t.value) { PR.mes = t.value; PR.d = null; desenhar(true); lerPR().catch(erro); } },
};

export const rotas = { bancada: ['Bancada', 'tarefas', bancada], 'os-pecas': ['Peças e reservas', 'itens', pecas], 'os-producao': ['Produção por técnico', 'resultado', producao] };
export const menu = [['bancada', 'Bancada', 'tarefas'], ['os-pecas', 'Peças e reservas', 'itens'], ['os-producao', 'Produção por técnico', 'resultado']];
