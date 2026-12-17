// Hersa · Financeiro (#financeiro): atrasados, a receber por safra, limite de crédito, caixa de 12 meses,
// despesas recorrentes, nota fiscal (gancho) e recebidos. A conta está em financeiro.js (sem DOM).
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, brl, dataBr, topo, toast, wa, salvar, registrar, abrir, fechar, cab, lerForm, num, numIn } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db } from './_comum.js';
import * as F from '../financeiro.js';
import * as OS from '../os.js';

const opcoes = () => ({ por: N.quem(), valorAp: (a) => N.valorAp(a) });
const R = (v) => esc(brl(v));
const D = (d) => esc(dataBr(d));
const ORD = (id) => OS.ordem(db(), id);

// ---------------------------------------------------------------- pedaços
function linhaData(x) {
  if (x.naColheita) return x.semData ? `<span class="verm">colheita sem data estimada</span>` : `colheita estimada em ${D(x.data)} <small>(estimativa)</small>`;
  return x.data ? `vence ${D(x.data)}` : 'sem vencimento';
}
function item(x) {
  const atr = x.atrasado ? chip(`${x.dias} ${x.dias === 1 ? 'dia' : 'dias'} de atraso${x.estimada ? ' · pela colheita estimada' : ''}`, 'verm') : '';
  const sit = x.situacao === 'previsto' ? chip('ainda não faturada', 'cinza') : x.situacao === 'disputa' ? chip('OS contestada', 'ambar') : '';
  const o = x.ordemId ? ORD(x.ordemId) : null, cl = N.cliente(x.clienteId);
  const ch = x.valor == null ? `<span class="verm">valor a definir</span>` : `<b class="fin-v">${R(x.valor)}</b>`;
  const chave = `data-ordem="${esc(x.ordemId || '')}" data-ap="${esc(x.apId || '')}" data-i="${x.i}"`;
  let msg;
  if (o) msg = F.mensagemCobranca(db(), o, x.i);
  else msg = `Olá, ${cl ? cl.contato || cl.nome : ''}. Lembrete: ${brl(x.valor || 0)}${x.data ? `, vencimento ${dataBr(x.data)}` : ''}. ${db().empresa.nome}`;
  const pode = x.valor != null && x.situacao !== 'disputa';
  return `<li class="fin-item${x.atrasado ? ' fin-atr' : ''}"><div class="fin-topo"><div><b>${esc(x.cliente || 'Sem cliente')}</b><small>${esc(x.num)}${x.sinal ? ' · sinal' : ''}</small></div>${ch}</div>
    <p class="fin-data">${linhaData(x)} ${atr}${sit}</p>
    <div class="fin-acoes">${pode ? `<button type="button" class="bt bt-p bt-verde" data-baixar ${chave}>Recebi</button>` : ''}
    ${pode && o ? `<button type="button" class="bt bt-p" data-pix ${chave}>${ic('dinheiro')} Pix</button>` : ''}
    ${pode ? `<a class="bt bt-p" target="_blank" rel="noopener" href="${esc(wa(cl && cl.tel, msg))}">${ic('zap')} Cobrar</a>` : ''}
    ${x.naColheita && o ? `<button type="button" class="bt bt-p" data-colheita ${chave}>Mudar a data da colheita</button>` : ''}</div></li>`;
}
const lista = (its, vazio) => `<ul class="fin-lista">${its.map(item).join('') || `<li class="vazio-p">${vazio}</li>`}</ul>`;

function blocoAtrasados(op) {
  const a = F.atrasados(db(), op);
  return `<section class="bloco fin-bloco" id="fin-atrasados"><header class="bloco-cab">${ic('alerta')}<h2>Atrasados</h2>${a.n ? `<span class="cab-info verm">${a.n} · ${R(a.total)}</span>` : ''}</header>
    ${a.n ? `<p class="fin-faixas">${a.faixas.filter((f) => f.n).map((f) => `<span><b>${R(f.total)}</b> ${esc(f.rotulo)}</span>`).join('')}</p>` : ''}
    ${lista(a.itens, 'Ninguém atrasado. Bom sinal.')}</section>`;
}
function blocoSafra(op) {
  const gs = F.receberPorSafra(db(), op);
  return `<section class="bloco fin-bloco" id="fin-safra"><header class="bloco-cab">${ic('dinheiro')}<h2>A receber por safra</h2></header>
    ${gs.map((g) => `<details class="fin-safra" open><summary><b>${g.safra === 'sem data' ? 'Sem data' : `Safra ${esc(g.safra)}`}</b><span>${R(g.total)}</span></summary>
      <p class="fin-meses">${g.meses.map((m) => `<span>${m.mes === 'sem data' ? 'sem data' : esc(F.rotuloMes(m.mes))}: <b>${R(m.total)}</b></span>`).join('')}</p>
      ${g.naColheita ? `<p class="dica">${R(g.naColheita)} só entram na colheita; se a data estimada mudar, o caixa muda junto.</p>` : ''}
      ${lista(g.itens, '')}</details>`).join('') || '<p class="vazio-p">Nada em aberto.</p>'}</section>`;
}
function blocoCredito(op) {
  const d = db(), cls = d.clientes.map((c) => ({ c, s: F.situacaoCliente(d, c.id, op), a: F.avisoCredito(d, c.id, op) })).filter((x) => x.s.aberto > 0 || x.s.limite != null);
  const cor = { ok: 'verde', atencao: 'ambar', acima: 'verm', devendo: 'verm' }, rot = { ok: 'em dia', atencao: 'perto do limite', acima: 'acima do limite', devendo: 'devendo' };
  return `<section class="bloco fin-bloco" id="fin-credito"><header class="bloco-cab">${ic('escudo')}<h2>Limite de crédito</h2></header>
    <p class="dica">O limite só avisa na hora de abrir uma OS nova. Não trava nada: quem decide é você.</p>
    <ul class="fin-lista">${cls.map(({ c, s, a }) => `<li class="fin-item"><div class="fin-topo"><div><b>${esc(c.nome)}</b><small>em aberto ${R(s.aberto)}${s.atrasado ? ` · atrasado ${R(s.atrasado)}` : ''}</small></div>${chip(rot[a.nivel], cor[a.nivel])}</div>
      <div class="fin-acoes"><button type="button" class="bt bt-p" data-limite="${esc(c.id)}">${s.limite != null ? `Limite ${R(s.limite)} · mudar` : 'Definir limite'}</button></div></li>`).join('') || '<li class="vazio-p">Ninguém com valor em aberto. Defina o limite de um cliente na tela dele ou aqui depois da primeira cobrança.</li>'}</ul></section>`;
}
function blocoCaixa(op) {
  const p = F.projecao(db(), op), maior = Math.max(1, ...p.meses.map((m) => Math.max(m.entradas, m.saidas)));
  const larg = (v) => Math.round((v / maior) * 100);
  return `<section class="bloco fin-bloco" id="fin-caixa"><header class="bloco-cab">${ic('dinheiro')}<h2>Caixa dos próximos 12 meses</h2></header>
    <div class="fin-resumo"><div><small>Entra</small><b class="verde-t">${R(p.entradas)}</b></div><div><small>Sai</small><b>${R(p.saidas)}</b></div><div><small>Menor saldo</small><b class="${p.saldoMinimo && p.saldoMinimo.valor < 0 ? 'verm' : ''}">${p.saldoMinimo ? `${R(p.saldoMinimo.valor)} <small>em ${esc(p.saldoMinimo.rotulo)}</small>` : '—'}</b></div></div>
    ${p.saldoInicialInformado ? '' : '<p class="dica">Saldo inicial não informado: a conta começa do zero. Informe em Ajustes, mais abaixo.</p>'}
    ${p.negativo.length ? `<p class="fin-alerta">${ic('alerta')} O saldo fica negativo em ${p.negativo.map((m) => esc(F.rotuloMes(m))).join(', ')}.</p>` : ''}
    <ol class="fin-meses12">${p.meses.map((m) => `<li class="${m.entressafra ? 'fin-es' : ''}${m.saldo < 0 ? ' fin-neg' : ''}"><div class="fin-mcab"><b>${esc(m.rotulo)}</b>${m.entressafra ? '<span class="fin-tag">entressafra</span>' : ''}<span class="fin-saldo">saldo ${R(m.saldo)}</span></div>
      <div class="fin-barra"><i class="fin-b-ent" data-larg="${larg(m.entradas)}"></i></div><small>entra ${R(m.entradas)}</small>
      <div class="fin-barra"><i class="fin-b-sai" data-larg="${larg(m.saidas)}"></i></div><small>sai ${R(m.saidas)}</small></li>`).join('')}</ol>
    <p class="dica">Fora da conta: ${p.fora.nAtrasados ? `${R(p.fora.atrasados)} atrasados; ` : ''}${p.fora.nSemData ? `${R(p.fora.semData)} sem data (colheita sem estimativa); ` : ''}${p.fora.nAlem ? `${R(p.fora.alem)} depois de 12 meses; ` : ''}${p.fora.disputa ? `${R(p.fora.disputa)} de OS contestada; ` : ''}${!(p.fora.nAtrasados || p.fora.nSemData || p.fora.nAlem || p.fora.disputa) ? 'nada.' : 'o caixa só soma o que tem data.'}
    Entressafra: meses ${(d => d.join(', '))(p.meses.filter((m) => m.entressafra).map((m) => m.rotulo))}.</p></section>`;
}
function blocoRecorrentes() {
  const rs = F.recorrentes(db()), hoje = F.hojeDe(db());
  return `<section class="bloco fin-bloco" id="fin-recorrentes"><header class="bloco-cab">${ic('relogio')}<h2>Despesas que se repetem</h2><button type="button" class="bt bt-p" data-nova-rec>+ Nova</button></header>
    <ul class="fin-lista">${rs.map((d) => { const r = d.recorrente, prox = F.ocorrencias(d, hoje.slice(0, 7), F.somaMes(hoje.slice(0, 7), 24))[0];
      return `<li class="fin-item"><div class="fin-topo"><div><b>${esc(d.descricao)}</b><small>${esc(F.PERIODOS[r.cadaMeses])}${r.vezes ? ` · ${r.vezes} vezes` : ''}${r.fim ? ` · até ${D(r.fim)}` : ''}</small></div><b class="fin-v">${R(d.valor)}</b></div>
      <p class="fin-data">${prox ? `próxima: ${D(prox.data)}` : 'sem próxima data'}</p><div class="fin-acoes">${prox ? `<button type="button" class="bt bt-p" data-rec-paga="${esc(d.id)}" data-mes="${prox.mes}">Já paguei este mês</button>` : ''}<button type="button" class="bt bt-p" data-rec-fim="${esc(d.id)}">Encerrar</button></div></li>`; }).join('') || '<li class="vazio-p">Nenhuma ainda. Aluguel, seguro, internet, parcela do drone: o caixa conta sozinho todo mês.</li>'}</ul></section>`;
}
function blocoParaFaturar() {
  const d = db(), os = d.ordens.filter((o) => o.etapa === 'concluida');
  if (!os.length) return '';
  return `<section class="bloco fin-bloco" id="fin-faturar"><header class="bloco-cab">${ic('ok')}<h2>Prontas para faturar</h2></header><ul class="fin-lista">${os.map((o) => { const k = OS.contatoDe(d, o), v = OS.valorDaOrdem(d, o), av = F.avisoDaOS(d, o, opcoes());
    return `<li class="fin-item"><div class="fin-topo"><div><b>${esc(k.nome || 'Sem cliente')}</b><small>${esc(o.num)}</small></div><b class="fin-v">${v == null ? 'valor a definir' : R(v)}</b></div>
      ${av ? `<p class="fin-alerta">${ic('alerta')} ${av.textos.map(esc).join(' ')}</p>` : ''}<div class="fin-acoes"><button type="button" class="bt bt-p bt-verde" data-faturar="${esc(o.id)}">Faturar e parcelar</button></div></li>`; }).join('')}</ul></section>`;
}
function blocoNotas() {
  const d = db(), os = d.ordens.filter((o) => o.etapa === 'faturada' || o.etapa === 'recebida').slice(-30).reverse();
  if (!os.length) return '';
  const lig = F.emissorLigado(d);
  return `<section class="bloco fin-bloco" id="fin-notas"><header class="bloco-cab">${ic('orc')}<h2>Nota fiscal</h2></header>
    <p class="dica">${lig ? 'A nota sai pelo emissor da sua empresa. O Blue Rose não emite nota.' : 'Digite o número da nota que a sua empresa emitiu. O sistema não emite nota fiscal.'}</p>
    <ul class="fin-lista">${os.map((o) => { const a = F.acoesFiscais(d, o), nf = o.fiscal && o.fiscal.numero;
      return `<li class="fin-item"><div class="fin-topo"><div><b>${esc(OS.contatoDe(d, o).nome || 'Sem cliente')}</b><small>${esc(o.num)}</small></div>${nf ? chip(`nota ${nf}`, 'verde') : chip('sem nota', 'cinza')}</div>
        <form class="fin-nf" data-nf="${esc(o.id)}"><input name="numero" maxlength="40" inputmode="numeric" placeholder="Número da nota" value="${esc(nf || '')}" aria-label="Número da nota de ${esc(o.num)}"><button class="bt bt-p">Salvar número</button>${a.emitir ? `<button type="button" class="bt bt-p" data-emitir="${esc(o.id)}">Emitir pelo meu emissor</button>` : ''}</form></li>`; }).join('')}</ul></section>`;
}
function blocoRecebidos(op) {
  const rs = F.recebidos(db(), op).slice(0, 30);
  return `<section class="bloco fin-bloco" id="fin-recebidos"><header class="bloco-cab">${ic('ok')}<h2>Recebidos</h2></header><ul class="fin-lista">${rs.map((r) => `<li class="fin-item"><div class="fin-topo"><div><b>${esc(r.cliente || 'Sem cliente')}</b><small>${esc(r.num)} · ${D(r.pagoEm)}${r.forma ? ` · ${esc(r.forma)}` : ''}</small></div><b class="fin-v">${R(r.valor)}</b></div></li>`).join('') || '<li class="vazio-p">Nenhum ainda.</li>'}</ul></section>`;
}
function blocoAjustes() {
  const e = db().empresa, lig = F.emissorLigado(db()), k = e.chavePix ? F.tipoChave(e.chavePix) : null;
  return `<section class="bloco fin-bloco" id="fin-ajustes"><details><summary class="bloco-cab"><h2>Ajustes do financeiro</h2></summary>
    <form class="form" id="f-fin-aj"><label>Chave Pix da empresa<input name="chavePix" value="${esc(e.chavePix || '')}" maxlength="80" autocomplete="off" placeholder="CPF, CNPJ, e-mail, celular com +55 ou chave aleatória"></label>
      ${k ? (k.erro ? `<p class="verm">${esc(k.erro)}</p>` : `<p class="dica">Reconhecida como ${esc({ cpf: 'CPF', cnpj: 'CNPJ', email: 'e-mail', telefone: 'celular', aleatoria: 'chave aleatória' }[k.tipo])}.</p>`) : ''}
      <label>Saldo em caixa hoje (R$)<input name="caixaInicial" inputmode="decimal" value="${esc(numIn(e.caixaInicial))}" placeholder="0,00"></label>
      <label class="ck"><input type="checkbox" name="emissor" ${lig ? 'checked' : ''}> Minha empresa tem um emissor de nota fiscal e quero ligar a integração</label>
      <label ${lig ? '' : 'hidden'}>Nome do emissor<input name="provedor" maxlength="60" value="${esc((db().integracoes && db().integracoes.emissor && db().integracoes.emissor.provedor) || '')}"></label>
      <div class="j-acoes"><button class="bt bt-laranja">Salvar ajustes</button></div></form></details></section>`;
}

function telaFinanceiro() {
  const op = opcoes(), r = F.resumo(db(), op), cr = db().clientes.filter((c) => ['acima', 'devendo'].includes(F.avisoCredito(db(), c.id, op).nivel));
  return `${topo('Financeiro', '· a receber, caixa e despesas', '')}
  <section class="kpis kpis4"><div class="kpi"><div><small>A receber</small><b>${R(r.aReceber)}</b>${r.previsto ? `<span>+ ${R(r.previsto)} ainda não faturado</span>` : ''}</div></div>
    <div class="kpi"><div><small>Atrasado</small><b class="${r.nAtrasados ? 'verm' : ''}">${R(r.atrasado)}</b><span>${r.nAtrasados} ${r.nAtrasados === 1 ? 'parcela' : 'parcelas'}</span></div></div>
    <div class="kpi"><div><small>Recebido (30 dias)</small><b class="verde-t">${R(r.recebido30)}</b></div></div>
    <div class="kpi"><div><small>Sem data ou valor</small><b>${r.semData + r.semValor}</b><span>${r.semData} sem data · ${r.semValor} sem valor</span></div></div></section>
  ${cr.length ? `<p class="fin-alerta">${ic('alerta')} ${cr.map((c) => esc(c.nome)).join(', ')}: veja o aviso de crédito antes de abrir OS nova.</p>` : ''}
  ${blocoParaFaturar()}${blocoAtrasados(op)}${blocoSafra(op)}${blocoCaixa(op)}${blocoRecorrentes()}${blocoCredito(op)}${blocoNotas()}${blocoRecebidos(op)}${blocoAjustes()}`;
}

// ---------------------------------------------------------------- ações
function fazer(acao, certo) {
  try { acao(); } catch (e) { toast(e.message, true); return false; }
  if (!salvar()) return false;
  fechar(); if (certo) toast(certo); mostra(); return true;
}
// cobrança por aplicação (contrato) traz a OS junto, mas a parcela é da aplicação: aí vale a aplicação
const alvo = (b) => ({ o: b.dataset.ordem && !b.dataset.ap ? ORD(b.dataset.ordem) : null, ap: b.dataset.ap ? N.aplicacao(b.dataset.ap) : null, i: +b.dataset.i });

function janelaBaixa(b) {
  const { o, ap, i } = alvo(b), hoje = F.hojeDe(db()), p = o ? F.parcelasDe(o)[i] : null, valor = o ? +p.valor : (ap.cobranca.valor || N.valorAp(ap));
  abrir(`${cab('Recebi', o ? `${o.num} · ${brl(valor)}` : brl(valor))}<form class="form" id="f-fin-baixa">
    <div class="duas"><label>Data<input type="date" name="dia" required max="${esc(hoje)}" value="${esc(hoje)}"></label>
    <label>Forma<select name="forma" required>${F.FORMAS.map((f) => `<option>${esc(f)}</option>`).join('')}</select></label></div>
    ${o ? `<label>Valor recebido (R$)<input name="valorPago" inputmode="decimal" value="${esc(numIn((+valor || 0).toFixed(2)))}"></label><p class="dica">Se veio menos, o resto fica em aberto com o mesmo vencimento.</p>` : ''}
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Registrar</button></div></form>`,
  (j) => $('#f-fin-baixa', j).addEventListener('submit', (e) => {
    e.preventDefault(); const f = lerForm(e.target);
    if (o) fazer(() => { F.baixar(db(), o, i, { dia: f.dia, forma: f.forma, valorPago: num(f.valorPago) }, opcoes()); registrar(`${o.num}: recebeu ${brl(num(f.valorPago) || valor)}`); }, 'Recebimento registrado.');
    else fazer(() => { if (f.dia > hoje) throw new Error('A data não pode ser no futuro.'); ap.cobranca.pago = true; ap.cobranca.pagoEm = f.dia; ap.cobranca.forma = f.forma; registrar(`recebeu ${brl(valor)}`); }, 'Recebimento registrado.');
  }));
}
function janelaPix(b) {
  const { o, i } = alvo(b), p = F.pixDaParcela(db(), o, i);
  abrir(`${cab('Pix copia e cola', `${o.num} · parcela ${i + 1}`)}${p.erro ? `<p class="verm">${esc(p.erro)}</p><p class="dica">A chave Pix da empresa fica em Ajustes do financeiro.</p>`
    : `<p>Valor <b>${R(p.valor)}</b> para a chave da empresa (${esc({ cpf: 'CPF', cnpj: 'CNPJ', email: 'e-mail', telefone: 'celular', aleatoria: 'chave aleatória' }[p.tipo])}).</p><div class="fin-qr" id="fin-qr"></div>
    <textarea class="fin-pix" id="fin-pix" readonly rows="5" aria-label="Pix copia e cola">${esc(p.texto)}</textarea><div class="j-acoes"><button type="button" class="bt" data-fechar>Fechar</button><button type="button" class="bt bt-laranja" id="fin-copia">Copiar o código</button></div>`}`,
  (j) => {
    const c = $('#fin-copia', j); if (!c) return;
    c.addEventListener('click', async () => { const t = $('#fin-pix', j); try { await navigator.clipboard.writeText(t.value); toast('Código copiado.'); } catch (e) { t.select(); toast('Selecione e copie o código.'); } });
    const qr = $('#fin-qr', j); import('../../base/qr.js').then((m) => { if (qr.isConnected && typeof m.qrSVG === 'function') qr.innerHTML = m.qrSVG(p.texto, 190, '#1E4A2C'); }).catch(() => { qr.hidden = true; });
  });
}
function janelaColheita(b) {
  const { o, i } = alvo(b), p = F.parcelasDe(o)[i];
  abrir(`${cab('Data da colheita', `${o.num} · ${brl(p.valor)}`)}<form class="form" id="f-fin-col"><label>Colheita estimada em<input type="date" name="dia" value="${esc(p.colheitaEstimada || '')}"></label>
    <p class="dica">É uma estimativa sua. O caixa e o prazo do atraso seguem essa data. Deixe vazio se ainda não souber.</p>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar data</button></div></form>`,
  (j) => $('#f-fin-col', j).addEventListener('submit', (e) => { e.preventDefault(); const f = lerForm(e.target); fazer(() => { F.mudarColheita(db(), o, i, f.dia || null, opcoes()); registrar(`${o.num}: colheita estimada ${f.dia ? dataBr(f.dia) : 'sem data'}`); }, 'Data da colheita atualizada.'); }));
}
function janelaFaturar(o) {
  const d = db(), v = OS.valorDaOrdem(d, o), hoje = F.hojeDe(d);
  abrir(`${cab(`Faturar ${o.num}`, 'Defina como o cliente vai pagar.')}<form class="form" id="f-fin-fat">
    <div class="duas"><label>Valor total (R$)<input name="valor" inputmode="decimal" required value="${esc(numIn(v))}"></label><label>Nº da nota (se já tiver)<input name="numero" maxlength="40"></label></div>
    <div class="duas"><label>Sinal (R$)<input name="sinal" inputmode="decimal" placeholder="0,00"></label><label>Sinal vence em<input type="date" name="sinalVence" value="${esc(hoje)}"></label></div>
    <label>O resto<select name="modo"><option value="vezes">em parcelas</option><option value="colheita">na colheita</option></select></label>
    <div class="duas" data-modo="vezes"><label>Parcelas<input name="vezes" inputmode="numeric" value="1"></label><label>1ª parcela vence em<input type="date" name="primeira" value="${esc(OS_dia30(hoje))}"></label></div>
    <label data-modo="colheita" hidden>Colheita estimada em<input type="date" name="colheita"></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Faturar</button></div></form>`,
  (j) => {
    const f = $('#f-fin-fat', j), mod = () => { const m = f.modo.value; $$('[data-modo]', f).forEach((x) => { if (x.tagName !== 'SELECT') x.hidden = x.dataset.modo !== m; }); };
    f.modo.addEventListener('change', mod); mod();
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const x = lerForm(f);
      fazer(() => {
        const total = num(x.valor), esq = { total, sinal: num(x.sinal) > 0 ? { valor: num(x.sinal), vence: x.sinalVence } : null };
        if (x.modo === 'colheita') Object.assign(esq, { naColheita: true, colheitaEstimada: x.colheita || null }); else Object.assign(esq, { vezes: num(x.vezes) || 1, primeiraVence: x.primeira });
        F.faturarParcelado(d, o, { valor: total, numero: x.numero, parcelas: F.esquemaParcelas(esq) }, opcoes()); registrar(`${o.num}: faturada`);
      }, `${o.num} faturada.`);
    });
  });
}
const OS_dia30 = (hoje) => { const t = new Date(hoje + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 30); return t.toISOString().slice(0, 10); };
function janelaLimite(id) {
  const c = N.cliente(id), v = F.limiteDe(db(), id);
  abrir(`${cab(`Limite de ${c.nome}`, 'Só avisa ao abrir OS nova. Vazio tira o limite.')}<form class="form" id="f-fin-lim"><label>Limite de crédito (R$)<input name="limite" inputmode="decimal" value="${esc(numIn(v))}"></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`,
  (j) => $('#f-fin-lim', j).addEventListener('submit', (e) => { e.preventDefault(); const f = lerForm(e.target), n = num(f.limite); fazer(() => { if (f.limite && !(n > 0)) throw new Error('Valor inválido.'); c.limiteCredito = f.limite ? n : null; registrar(`limite de ${c.nome}: ${f.limite ? brl(n) : 'sem limite'}`); }, 'Limite salvo.'); }));
}
function janelaRecorrente() {
  const hoje = F.hojeDe(db());
  abrir(`${cab('Despesa que se repete', 'Entra no caixa dos próximos 12 meses.')}<form class="form" id="f-fin-rec"><label>Nome<input name="descricao" required maxlength="80" placeholder="Aluguel do galpão, seguro, parcela do drone"></label>
    <div class="duas"><label>Valor (R$)<input name="valor" inputmode="decimal" required></label><label>Repete<select name="cadaMeses">${Object.entries(F.PERIODOS).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label></div>
    <div class="duas"><label>Primeira vez em<input type="date" name="inicio" required value="${esc(hoje)}"></label><label>Quantas vezes (vazio = sem fim)<input name="vezes" inputmode="numeric" placeholder="ex.: 36"></label></div>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`,
  (j) => $('#f-fin-rec', j).addEventListener('submit', (e) => { e.preventDefault(); const f = lerForm(e.target); fazer(() => { F.novaRecorrente(db(), { ...f, valor: num(f.valor), vezes: f.vezes ? num(f.vezes) : null }); registrar(`despesa recorrente: ${f.descricao}`); }, 'Despesa salva.'); }));
}

function depoisFinanceiro() {
  $$('[data-baixar]').forEach((b) => b.addEventListener('click', () => janelaBaixa(b)));
  $$('[data-pix]').forEach((b) => b.addEventListener('click', () => janelaPix(b)));
  $$('[data-colheita]').forEach((b) => b.addEventListener('click', () => janelaColheita(b)));
  $$('[data-faturar]').forEach((b) => b.addEventListener('click', () => janelaFaturar(ORD(b.dataset.faturar))));
  $$('[data-limite]').forEach((b) => b.addEventListener('click', () => janelaLimite(b.dataset.limite)));
  $$('[data-nova-rec]').forEach((b) => b.addEventListener('click', janelaRecorrente));
  $$('[data-rec-paga]').forEach((b) => b.addEventListener('click', () => fazer(() => F.pagarOcorrencia(db(), b.dataset.recPaga, b.dataset.mes), 'Marcada como paga.')));
  $$('[data-rec-fim]').forEach((b) => b.addEventListener('click', () => N.confirmar('Encerrar despesa', 'Ela deixa de entrar no caixa a partir de hoje.', 'Encerrar', () => fazer(() => F.encerrarRecorrente(db(), b.dataset.recFim, F.hojeDe(db())), 'Despesa encerrada.'))));
  $$('form[data-nf]').forEach((f) => f.addEventListener('submit', (e) => { e.preventDefault(); const o = ORD(f.dataset.nf); fazer(() => { F.digitarNota(db(), o, lerForm(f).numero); registrar(`${o.num}: nota ${o.fiscal.numero}`); }, 'Número da nota salvo.'); }));
  $$('[data-emitir]').forEach((b) => b.addEventListener('click', async () => { const o = ORD(b.dataset.emitir); try { await F.emitirNota(db(), o); registrar(`${o.num}: nota ${o.fiscal.numero}`); salvar(); toast('Nota emitida pelo seu emissor.'); mostra(); } catch (e) { toast(e.message, true); } }));
  const aj = $('#f-fin-aj'); if (aj) {
    aj.emissor.addEventListener('change', () => { aj.provedor.closest('label').hidden = !aj.emissor.checked; });
    aj.addEventListener('submit', (e) => {
      e.preventDefault(); const f = lerForm(aj);
      fazer(() => {
        if (f.chavePix) { const k = F.tipoChave(f.chavePix); if (k.erro) throw new Error(k.erro); }
        if (f.caixaInicial && num(f.caixaInicial) == null) throw new Error('Saldo inválido.');
        db().empresa.chavePix = f.chavePix || ''; db().empresa.caixaInicial = f.caixaInicial ? num(f.caixaInicial) : null;
        F.ligarEmissor(db(), !!aj.emissor.checked, f.provedor); registrar('ajustes do financeiro');
      }, 'Ajustes salvos.');
    });
  }
}

registrarTela('financeiro', telaFinanceiro, { depois: depoisFinanceiro, css: 'css/financeiro.css' });
