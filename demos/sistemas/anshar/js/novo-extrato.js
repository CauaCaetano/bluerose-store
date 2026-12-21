// Anshar · extrato do banco com conferência (21/12/2026). Item 3 do plano da simulação, rodada 2 (P4, P11: "integração / conciliação bancária").
// A pessoa baixa o extrato no site do banco (OFX ou planilha CSV) e escolhe o arquivo; o navegador lê e manda só as linhas para o banco de dados.
// Cada linha vira "Bateu", "Sugestão" (confirmar dá baixa na conta), "Sem par" (lançar ali mesmo) ou "Ignorada". O banco de dados está em banco/13-extrato.sql.
import { esc, ico, brl, dataBR, dataCurta, hoje, maisDias, janela, confirma, plural, toast, semAcento } from './util.js';
import { S, pode, tem, PLANOS, planoDe, amigavel, FORMAS } from './ponte.js';
import { feito, desenhar } from './app.js';
import { lerExtrato, lerCSV, lerOFX } from './extrato-ler.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="novo-extrato.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'novo-extrato.css'; document.head.append(l); }

const aqui = () => location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] === 'extrato';
const assinado = (v) => (Number(v) > 0 ? '+' : Number(v) < 0 ? '−' : '') + brl(Math.abs(Number(v)));
const trancado = (texto, rec) => { const p = PLANOS[planoDe(rec)]; return `<h1>Extrato do banco</h1><div class="vazio"><p>${texto}</p><p>Faz parte do plano ${p.nome}, R$ ${p.mensal} por mês. Tudo o que você já cadastrou continua igual.</p>${pode('dono') ? '<a class="bt bt-pri" href="#/ajustes?aba=plano">Ver os planos</a>' : ''}</div>`; };
const ESTADOS = [['conferir', 'A conferir'], ['sugestao', 'Sugestão'], ['sem_par', 'Sem par'], ['bateu', 'Bateu'], ['ignorada', 'Ignoradas'], ['todas', 'Todas']];
const ETQ = { bateu: ['Bateu', 'nx-bateu'], sugestao: ['Sugestão', 'nx-sug'], sem_par: ['Sem par', 'nx-sem'], ignorada: ['Ignorada', 'nx-ign'] };
const CATS = ['Vendas', 'Fornecedores', 'Tarifas bancárias', 'Impostos', 'Aluguel', 'Contas da loja', 'Salários', 'Combustível', 'Marketing', 'Juros e multas', 'Retirada dos sócios', 'Outros'];
const MOTIVOS = ['Transferência entre contas da empresa', 'Aplicação ou resgate', 'Estorno do próprio banco', 'Já lançado de outro jeito'];
const LIMITE_ARQ = 5 * 1024 * 1024;

// ---------------------------------------------------------------- dados da tela
const EX = { d: null, conta: '', estado: 'conferir', pagina: 0, busca: '', erro: '' };
async function ler() {
  try { EX.d = await S.api.rpc('extrato_conferir', { p_espaco: S.espaco, p_conta: EX.conta || null, p_estado: EX.estado, p_pagina: EX.pagina, p_busca: EX.busca || null }); EX.conta = EX.d.conta?.id || ''; EX.erro = ''; }
  catch (e) { EX.erro = amigavel(e); }
  if (aqui()) desenhar(true);
}
const recarrega = async (msg, comLanc) => { if (comLanc) await feito(msg, 'lancamentos'); else if (msg) toast(msg); await ler(); };

// ---------------------------------------------------------------- importar um arquivo
const nomeConta = (x) => [x.banco || 'Banco', x.agencia ? `ag. ${x.agencia}` : '', x.numero ? `conta ${x.numero}` : ''].filter(Boolean).join(' ').slice(0, 60);
const opcoesConta = (sel, novo) => `${(EX.d?.contas || []).map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}<option value="" ${sel ? '' : 'selected'}>${esc(novo)}</option>`;
const previa = (L) => `<p class="dica">${plural(L.length, 'lançamento', 'lançamentos')}${L.length ? ` de ${dataBR(L.map((l) => l.data).sort()[0])} a ${dataBR(L.map((l) => l.data).sort().at(-1))}` : ''}: entrou ${brl(L.filter((l) => l.valor > 0).reduce((s, l) => s + l.valor, 0))}, saiu ${brl(-L.filter((l) => l.valor < 0).reduce((s, l) => s + l.valor, 0))}.</p>
  ${L.length ? `<table class="tab nx-previa"><thead><tr><th>Data</th><th>Descrição</th><th class="d">Valor</th></tr></thead><tbody>${L.slice(0, 5).map((l) => `<tr><td>${dataBR(l.data)}</td><td>${esc(l.descricao)}</td><td class="d ${l.valor < 0 ? 'deve' : 'pago'}">${assinado(l.valor)}</td></tr>`).join('')}</tbody></table>${L.length > 5 ? `<p class="dica">e mais ${L.length - 5}.</p>` : ''}` : '<p class="erro">Nenhuma linha com data e valor nas colunas escolhidas.</p>'}`;
async function enviar(r, d, nome) {
  if (!r.linhas.length) throw new Error('Nenhum lançamento para importar.');
  const saldo = d.saldo != null && String(d.saldo).trim() !== '' ? Number(String(d.saldo).replace(/\./g, '').replace(',', '.')) : r.saldo;
  const x = await S.api.rpc('importar_extrato', { p_espaco: S.espaco, p: { conta_id: d.conta || null, conta: { nome: (d.nome || '').trim() || nomeConta(r), banco: r.codigo ? r.codigo.padStart(3, '0').slice(-3) : (d.conta ? null : r.banco || null), agencia: r.agencia || null, numero: r.numero || null },
    arquivo: nome.slice(0, 120), formato: r.formato, saldo_final: Number.isFinite(saldo) ? saldo : null, saldo_em: Number.isFinite(saldo) ? r.saldoEm || r.fim : null, linhas: r.linhas.map(({ data, valor, descricao, documento, fitid, forma }) => ({ data, valor, descricao, documento, fitid, forma })) } });
  EX.conta = x.conta_id; EX.estado = 'conferir'; EX.pagina = 0; EX.busca = '';
  toast(x.novas ? `${plural(x.novas, 'lançamento novo', 'lançamentos novos')}${x.repetidas ? `, ${x.repetidas} já estava${x.repetidas > 1 ? 'm' : ''} aqui` : ''}. ${x.bateu ? `${x.bateu} bateu sozinho${x.bateu > 1 ? 's' : ''}.` : ''}` : `Nada novo: as ${x.linhas} linhas deste arquivo já estavam aqui.`);
  await ler();
}
export function importar(arquivo, bytes) {
  let r; try { r = lerExtrato(bytes); } catch (e) { toast(e.message, 'erro'); return; }
  if (r.formato === 'ofx') {
    if (!r.linhas.length) { toast('O arquivo não tem nenhum lançamento no período.', 'erro'); return; }
    const igual = (EX.d?.contas || []).find((c) => r.numero && c.numero === r.numero.replace(/\s/g, ''));
    janela({ titulo: 'Importar o extrato', botao: 'Importar e conferir', largo: true, corpo: `<p><b>${esc(r.banco || 'Banco')}</b>${r.agencia ? `, agência ${esc(r.agencia)}` : ''}${r.numero ? `, ${r.cartao ? 'cartão' : 'conta'} ${esc(r.numero)}` : ''}${r.saldo != null ? `. Saldo do banco em ${dataBR(r.saldoEm)}: <b>${brl(r.saldo)}</b>` : ''}.</p>
      <div class="dois"><label>Conta no Anshar<select name="conta">${opcoesConta(igual?.id || '', 'Conta nova')}</select></label><label data-nome ${igual ? 'hidden' : ''}>Nome da conta<input name="nome" maxlength="60" value="${esc(nomeConta(r))}"></label></div>${previa(r.linhas)}
      <p class="dica">O arquivo foi lido aqui no seu aparelho. Linhas que já foram importadas antes não entram de novo.</p>`,
    aoAbrir(dl) { const s = dl.querySelector('[name=conta]'); s.onchange = () => { dl.querySelector('[data-nome]').hidden = !!s.value; }; },
    envia: (d) => enviar(r, d, arquivo) });
    return;
  }
  // CSV: a pessoa confere o que é cada coluna
  const T = r.tabela, m = { ...r.mapa }, cab = m.cab >= 0 ? T[m.cab] : T[0].map((_, i) => `Coluna ${i + 1}`), cols = (k, vazio) => `<option value="-1">${vazio}</option>${cab.map((c, i) => `<option value="${i}" ${m[k] === i ? 'selected' : ''}>${esc(c || `Coluna ${i + 1}`)}</option>`).join('')}`;
  const doisV = m.valor < 0 && (m.entrada >= 0 || m.saida >= 0);
  janela({ titulo: 'Importar a planilha do banco', botao: 'Importar e conferir', largo: true, corpo: `<p class="dica">Confira o que é cada coluna. A leitura muda na hora, aqui embaixo.</p>
    <div class="dois"><label>Data<select name="data">${cols('data', 'Escolha')}</select></label><label>Descrição<select name="descricao">${cols('descricao', 'Nenhuma')}</select></label></div>
    <label>O valor vem<select name="modo"><option value="um" ${doisV ? '' : 'selected'}>Numa coluna só (saída com sinal de menos ou D/C)</option><option value="dois" ${doisV ? 'selected' : ''}>Em duas colunas: entrada e saída</option></select></label>
    <div class="dois" data-um ${doisV ? 'hidden' : ''}><label>Valor<select name="valor">${cols('valor', 'Escolha')}</select></label><label>Coluna D/C (se tiver)<select name="dc">${cols('dc', 'Não tem')}</select></label></div>
    <div class="dois" data-dois ${doisV ? '' : 'hidden'}><label>Entrada (crédito)<select name="entrada">${cols('entrada', 'Escolha')}</select></label><label>Saída (débito)<select name="saida">${cols('saida', 'Escolha')}</select></label></div>
    <div class="dois"><label>Número do documento (se tiver)<select name="documento">${cols('documento', 'Não tem')}</select></label><label>Saldo no fim da planilha (se souber)<input name="saldo" inputmode="decimal" placeholder="Ex.: 12.345,67"></label></div>
    <div class="dois"><label>Conta no Anshar<select name="conta">${opcoesConta(EX.conta, 'Conta nova')}</select></label><label data-nome ${EX.conta ? 'hidden' : ''}>Nome da conta<input name="nome" maxlength="60" placeholder="Ex.: Inter da loja"></label></div>
    <div data-previa>${previa(r.linhas)}</div>`,
  aoAbrir(dl) {
    const v = (n) => Number(dl.querySelector(`[name=${n}]`).value), refaz = () => { const dois = dl.querySelector('[name=modo]').value === 'dois'; dl.querySelector('[data-um]').hidden = dois; dl.querySelector('[data-dois]').hidden = !dois;
      Object.assign(m, { data: v('data'), descricao: v('descricao'), documento: v('documento'), valor: dois ? -1 : v('valor'), dc: dois ? -1 : v('dc'), entrada: dois ? v('entrada') : -1, saida: dois ? v('saida') : -1 }); Object.assign(r, lerCSV(T, m)); dl.querySelector('[data-previa]').innerHTML = previa(r.linhas); };
    dl.querySelectorAll('select:not([name=conta])').forEach((s) => { s.onchange = refaz; }); const c = dl.querySelector('[name=conta]'); c.onchange = () => { dl.querySelector('[data-nome]').hidden = !!c.value; };
  },
  envia: (d) => { if (!d.conta && !(d.nome || '').trim()) throw new Error('Dê um nome à conta (ex.: Inter da loja).'); return enviar(r, d, arquivo); } });
}

// ---------------------------------------------------------------- ações de cada linha
const linha = (id) => EX.d.linhas.find((l) => l.id === id);
const parTxt = (p, comValor) => !p ? '' : `${p.pago_em ? 'Pago' : p.vencimento < hoje() ? 'Venceu' : 'Vence'} ${dataBR(p.pago_em || p.vencimento)}: ${esc(p.descricao)}${p.cliente ? `, ${esc(p.cliente)}` : p.favorecido ? `, ${esc(p.favorecido)}` : ''}${comValor ? ` (${brl(p.valor)})` : ''}`;
function lancar(l) {
  const cats = [...new Set([...CATS, ...(S.D.lancamentos || []).map((x) => x.categoria)])].sort((a, b) => a.localeCompare(b, 'pt-BR')), sai = l.valor < 0;
  const sug = /TARIFA|TAR\b|PACOTE|MANUT|ANUIDADE|IOF/i.test(l.descricao) ? 'Tarifas bancárias' : /JUROS|MULTA/i.test(l.descricao) ? 'Juros e multas' : sai ? '' : 'Vendas';
  janela({ titulo: sai ? 'Lançar esta saída' : 'Lançar esta entrada', botao: 'Lançar como pago', corpo: `<p>${dataBR(l.data)}, <b class="${sai ? 'deve' : 'pago'}">${assinado(l.valor)}</b>: ${esc(l.descricao)}</p>
    <label>Descrição<input name="descricao" maxlength="200" required value="${esc(l.descricao)}"></label>
    <div class="dois"><label>Categoria<input name="categoria" list="nx-cats" maxlength="60" required value="${esc(sug)}" placeholder="Ex.: Fornecedores"><datalist id="nx-cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <label>${sai ? 'Pago a' : 'Recebido de'}<input name="favorecido" maxlength="80" placeholder="Opcional"></label></div>
    <p class="dica">Entra como ${sai ? 'conta paga' : 'conta recebida'} em ${dataBR(l.data)}, por ${FORMAS[l.forma] || 'transferência'}, e a linha fica conferida.</p>`,
  async envia(d) { if (!d.categoria.trim()) throw new Error('Escolha a categoria.'); await S.api.rpc('extrato_criar', { p_linha: l.id, p: { descricao: d.descricao, categoria: d.categoria, favorecido: d.favorecido } }); await recarrega('Lançado e conferido', true); } });
}
async function procurar(l) {
  let L; try { L = await S.api.rpc('extrato_procurar', { p_linha: l.id }); } catch (e) { toast(amigavel(e), 'erro'); return; }
  janela({ titulo: 'Escolher a conta desta linha', botao: L.length ? 'Ligar a esta conta' : '', largo: true, corpo: `<p>${dataBR(l.data)}, <b class="${l.valor < 0 ? 'deve' : 'pago'}">${assinado(l.valor)}</b>: ${esc(l.descricao)}</p>
    ${L.length ? `<ul class="nx-cands">${L.map((c, i) => `<li><label class="caixinha"><input type="radio" name="lanc" value="${c.id}" ${i ? '' : 'checked'}><span><b>${esc(c.descricao)}</b>${c.cliente || c.favorecido ? `, ${esc(c.cliente || c.favorecido)}` : ''}
      <small>${brl(c.valor)} · ${c.pago_em ? `pago em ${dataBR(c.pago_em)}` : `${c.vencimento < hoje() ? 'venceu' : 'vence'} em ${dataBR(c.vencimento)}`}${Number(c.parecido) >= 0.5 ? ' · nome parecido' : ''}${c.parcial ? ` · baixa de parte: ${brl(Math.abs(l.valor))}, o resto continua em aberto` : ''}</small></span></label></li>`).join('')}</ul>`
    : `<p class="vazio">Nenhuma conta ${l.valor > 0 ? 'a receber' : 'a pagar'} com esse valor perto dessa data. Use “Lançar” para criar o lançamento a partir da linha.</p>`}`,
  async envia(d) { const r = await S.api.rpc('extrato_confirmar', { p_linha: l.id, p_lanc: d.lanc }); await recarrega(r.acao === 'baixou' ? 'Baixa feita com a data do banco' : 'Conferido', true); } });
}
// repasse do provedor de boleto (Asaas): o crédito do banco é a soma dos boletos pagos menos as tarifas
const repTxt = (l) => { const r = l.repasse, feito = l.estado === 'bateu', t = Number(r.tarifa);
  return `<span class="nx-par">${feito ? 'Repasse conferido: ' : 'Repasse do Asaas: '}${plural(r.qtd, 'boleto pago', 'boletos pagos')}, ${brl(r.bruto)}${t > 0 ? ` − tarifa ${brl(t)}` : ''} = ${brl(Math.abs(l.valor))}.${feito && t > 0 ? ' Tarifa lançada em Tarifas bancárias.' : ''}</span>
    ${r.boletos.length ? `<details class="nx-rep"><summary>Ver os boletos</summary><ul>${r.boletos.map((b) => `<li><span>${esc(b.cliente)} · ${esc(b.descricao)} <small>pago em ${dataBR(b.pago_em)}${b.forma === 'pix' ? ' por Pix' : ''}</small></span><b>${brl(b.valor_pago)}</b></li>`).join('')}</ul></details>` : ''}${r.todos ? '' : '<span class="dica">Há boletos de unidades que a sua conta não vê.</span>'}`;
};
async function escolherBoletos(l) {
  let L; try { L = await S.api.rpc('extrato_repasse_procurar', { p_linha: l.id }); } catch (e) { toast(amigavel(e), 'erro'); return; }
  const v = Math.abs(l.valor);
  janela({ titulo: 'Boletos deste crédito', botao: L.length ? 'Conferir o repasse' : '', largo: true, corpo: `<p>${dataBR(l.data)}, <b class="pago">${assinado(l.valor)}</b>: ${esc(l.descricao)}</p>
    ${L.length ? `<p class="dica">Marque os boletos pagos que vieram neste crédito. O que os clientes pagaram menos o que caiu no banco é a tarifa, que entra paga em Tarifas bancárias.</p>
      <ul class="nx-cands">${L.map((b) => `<li><label class="caixinha"><input type="checkbox" name="b" value="${b.id}" data-v="${b.valor_pago}" ${b.sugerido ? 'checked' : ''}><span><b>${esc(b.cliente)}</b>, ${esc(b.descricao)}
        <small>${brl(b.valor_pago)} pago em ${dataBR(b.pago_em)} · líquido ${brl(b.liquido)} · livre no Asaas em ${dataBR(b.credito)}</small></span></label></li>`).join('')}</ul><p class="nx-soma" data-soma aria-live="polite"></p>`
      : '<p class="vazio">Nenhum boleto pago esperando repasse perto dessa data.</p>'}`,
  aoAbrir(dl) {
    const conta = () => { const m = [...dl.querySelectorAll('[name=b]:checked')], bru = m.reduce((s, x) => s + Number(x.dataset.v), 0), t = Math.round((bru - v) * 100) / 100, el = dl.querySelector('[data-soma]'); if (!el) return;
      el.innerHTML = m.length ? `${plural(m.length, 'boleto', 'boletos')}: ${brl(bru)} pagos − ${brl(v)} no banco = <b class="${t < 0 ? 'deve' : ''}">${t < 0 ? `faltam ${brl(-t)} nos boletos marcados` : `tarifa de ${brl(t)}`}</b>` : 'Nenhum boleto marcado.'; };
    dl.querySelectorAll('[name=b]').forEach((x) => { x.onchange = conta; }); conta();
  },
  async envia(_, f) { const ids = [...f.querySelectorAll('[name=b]:checked')].map((x) => x.value); if (!ids.length) throw new Error('Marque pelo menos um boleto.');
    const r = await S.api.rpc('extrato_confirmar_repasse', { p_linha: l.id, p_boletos: ids }); await recarrega(msgRepasse(r), true); } });
}
const msgRepasse = (r) => `Repasse conferido: ${plural(r.boletos, 'boleto', 'boletos')}${Number(r.tarifa) > 0 ? `, tarifa de ${brl(r.tarifa)} lançada` : ''}`;
function naoCaiu(d) {
  if (!d.nao_caiu?.length) return '';
  const ult = d.ultimo, velho = (x) => ult && x.prazo > ult;
  return `<section class="bloco nx-fora nx-naocaiu"><h2>Boleto pago, mas o dinheiro ainda não caiu</h2><p class="dica">O cliente pagou e a conta já está recebida no sistema, mas o repasse não apareceu em nenhuma linha do extrato até o prazo (dia em que o dinheiro fica livre no Asaas mais os dias úteis de folga). Confira no Asaas se a transferência para o banco saiu.</p>
    <ul>${d.nao_caiu.map((x) => `<li><span>${esc(x.cliente)} · ${esc(x.descricao)} <small>pago em ${dataBR(x.pago_em)} · devia cair até ${dataBR(x.prazo)}${velho(x) ? ' · importe o extrato mais novo para conferir' : ''}</small></span><b class="${velho(x) ? '' : 'deve'}">${brl(x.liquido)}</b></li>`).join('')}</ul></section>`;
}
function ignorar(l) {
  janela({ titulo: 'Ignorar esta linha', botao: 'Ignorar', corpo: `<p>${dataBR(l.data)}, ${assinado(l.valor)}: ${esc(l.descricao)}</p><p class="dica">A linha sai da conferência e não vira lançamento. Dá para desfazer depois.</p>
    <label>Por quê<select name="motivo">${MOTIVOS.map((m) => `<option>${m}</option>`).join('')}<option value="">Outro motivo</option></select></label>`,
  async envia(d) { await S.api.rpc('extrato_ignorar', { p_linha: l.id, p_motivo: d.motivo || null }); await recarrega('Linha ignorada'); } });
}
function editarConta() {
  const c = EX.d.conta;
  janela({ titulo: 'Conta do banco', botao: 'Salvar', corpo: `<label>Nome<input name="nome" maxlength="60" required value="${esc(c.nome)}"></label>
    <label>Saldo de partida${c.saldo_inicial_em ? ` (fim do dia ${dataBR(c.saldo_inicial_em)})` : ''}<input name="saldo" inputmode="decimal" value="${String(c.saldo_inicial).replace('.', ',')}"></label>
    <p class="dica">É o saldo do banco antes do primeiro dia importado. Quando o OFX traz o saldo, ele já vem certo; numa planilha sem saldo, confira no aplicativo do banco.</p>`,
  async envia(d) { await S.api.rpc('extrato_salvar_conta', { p_conta: c.id, p: { nome: d.nome, saldo_inicial: d.saldo.replace(/\./g, '').replace(',', '.') } }); await recarrega('Conta salva'); } });
}

// ---------------------------------------------------------------- a tela
function acoesLinha(l, grava) {
  if (!grava) return '';
  const bol = l.valor > 0 ? `<button class="link" data-a="repasse" data-id="${l.id}">${l.repasse ? 'Escolher os boletos' : 'Repasse de boletos'}</button>` : '';
  if (l.estado === 'sugestao' && l.repasse) return `<button class="bt bt-mini bt-pri" data-a="confirma" data-id="${l.id}">${ico('ok')}Confirmar</button>${bol}<button class="link" data-a="ignora" data-id="${l.id}">Ignorar</button>`;
  if (l.estado === 'sugestao') return `<button class="bt bt-mini bt-pri" data-a="confirma" data-id="${l.id}">${ico('ok')}Confirmar</button><button class="link" data-a="procura" data-id="${l.id}">Outra conta</button><button class="link" data-a="ignora" data-id="${l.id}">Ignorar</button>`;
  if (l.estado === 'sem_par') return `<button class="bt bt-mini bt-pri" data-a="lanca" data-id="${l.id}">Lançar</button><button class="link" data-a="procura" data-id="${l.id}">Procurar conta</button>${bol}<button class="link" data-a="ignora" data-id="${l.id}">Ignorar</button>`;
  return `<button class="link" data-a="desfaz" data-id="${l.id}">Desfazer</button>`;
}
function linhaTab(l, grava) {
  const [nome, cls] = ETQ[l.estado], p = l.par;
  const sis = l.estado === 'ignorada' ? `<span class="dica">${esc(l.motivo || 'Ignorada')}</span>`
    : l.repasse ? repTxt(l)
    : p ? `<span class="nx-par">${l.estado === 'sugestao' ? (p.pago_em ? 'Já pago no sistema: ' : `Dar baixa na conta ${l.valor > 0 ? 'a receber' : 'a pagar'}: `) : l.acao === 'baixou' ? 'Baixa dada aqui. ' : l.acao === 'criou' ? 'Lançado daqui. ' : ''}${parTxt(p, Number(p.valor) !== Math.abs(l.valor))}${Number(p.parecido) >= 0.5 && l.estado === 'sugestao' ? ' <span class="etq nx-nome">nome parecido</span>' : ''}${l.automatica ? ' <span class="dica">(conferido sozinho)</span>' : ''}</span>`
    : `<span class="dica">Nenhuma conta com esse valor perto dessa data.</span>`;
  return `<tr class="nx-l nx-${l.estado}"><td class="nx-data">${dataCurta(l.data)}<span class="so-leitor">/${l.data.slice(0, 4)}</span></td><td class="nx-desc"><span class="etq ${cls}">${nome}</span> ${esc(l.descricao)}${l.documento ? ` <small>doc. ${esc(l.documento)}</small>` : ''}</td>
    <td class="d ${l.valor < 0 ? 'deve' : 'pago'}">${assinado(l.valor)}</td><td class="nx-sis">${sis}</td><td class="ac">${acoesLinha(l, grava)}</td></tr>`;
}
function saldos(d) {
  const s = d.saldo, e = d.conta_estados, b = s.banco == null ? null : Number(s.banco), sis = Number(s.sistema), dif = b == null ? Number(s.pendente) + Number(s.ignorada) : Math.round((b - sis) * 100) / 100;
  const furo = b != null && Math.abs(Number(s.extrato) - b) > 0.009;
  return `<div class="tres-n nx-saldos"><div><b>${b == null ? '—' : brl(b)}</b><span>${b == null ? 'saldo do banco (o arquivo não trouxe)' : `no banco em ${dataBR(s.banco_em)}`}</span></div>
    <div><b>${brl(sis)}</b><span>pelo sistema: saldo de partida e o que já foi conferido</span></div>
    <div><b class="${Math.abs(dif) > 0.009 ? 'deve' : 'pago'}">${Math.abs(dif) > 0.009 ? assinado(dif) : 'Bateu'}</b><span>diferença${e.sugestao + e.sem_par ? `: ${plural(e.sugestao + e.sem_par, 'linha', 'linhas')} a conferir (${assinado(s.pendente)})` : ''}${Number(s.ignorada) ? `, ignoradas ${assinado(s.ignorada)}` : ''}</span></div></div>
    ${furo ? `<p class="dica tarde nx-furo">${ico('urgente')}As linhas importadas não fecham com o saldo do banco (faltam ${assinado(b - Number(s.extrato))}). Falta importar algum dia entre ${dataBR(d.conta.saldo_inicial_em)} e ${dataBR(s.banco_em)}, ou o saldo de partida está errado. <button class="link" data-a="conta">Conferir o saldo de partida</button></p>` : ''}`;
}
function ajudaBancos() {
  return `<details class="nx-ajuda"><summary>Onde baixar o extrato no seu banco</summary><ul>
    <li><b>Itaú, Bradesco, Santander, Banco do Brasil, Caixa, Sicoob, Sicredi:</b> no site (internet banking), em Extrato, escolha o período e “Salvar em OFX” (às vezes chamado de “Money” ou “Exportar”).</li>
    <li><b>Nubank:</b> no aplicativo, Extrato, botão de exportar, ou pelo site em “Exportar extrato” (OFX ou CSV).</li>
    <li><b>Inter, C6, PagBank, Mercado Pago:</b> no extrato, “Exportar” em OFX; quando só der planilha, escolha CSV e confira as colunas aqui.</li></ul>
    <p class="dica">Baixe até dois meses por vez. Pode baixar de novo o mesmo período: o que já entrou não repete.</p></details>`;
}
const botaoArq = (pri) => `<label class="bt ${pri ? 'bt-pri' : ''}">${ico('chegou')}Importar extrato<input type="file" accept=".ofx,.OFX,.csv,.txt,application/x-ofx,text/csv" data-arq class="so-leitor"></label>`;
const extrato = {
  entra() { EX.d = null; EX.pagina = 0; (async () => { if (EX.conta && S.ctx.grava && tem('financeiro') && pode('financeiro')) try { await S.api.rpc('extrato_recasar', { p_espaco: S.espaco, p_conta: EX.conta }); } catch { /* lê mesmo assim */ } await ler(); })(); },
  render() {
    if (!tem('financeiro')) return trancado('Baixe o extrato no site do banco e o Anshar confere linha por linha com as contas a pagar e a receber, dando baixa no que foi pago.', 'financeiro');
    if (!pode('financeiro')) return '<h1>Extrato do banco</h1><p class="vazio">Só quem é do Financeiro confere o extrato do banco.</p>';
    if (!EX.d) return `<header class="cab"><h1>Extrato do banco</h1></header><p class="vazio">${EX.erro ? esc(EX.erro) : 'Carregando…'}</p>${EX.erro ? '<button class="bt" data-a="tenta">Tentar de novo</button>' : ''}`;
    const d = EX.d, grava = S.ctx.grava;
    if (!d.conta) return `<header class="cab"><h1>Extrato do banco</h1><div class="cab-dir">${grava ? botaoArq(true) : ''}${S.demo ? '<button class="bt" data-a="exemplo">Baixar um extrato de exemplo</button>' : ''}</div></header>
      <div class="vazio"><p>Baixe o extrato no site ou no aplicativo do banco, em OFX ou planilha CSV, e escolha o arquivo aqui. O Anshar confere cada linha com as contas a receber, a pagar e o que já foi lançado, e mostra o que não bateu.</p><p>O arquivo é lido aqui no seu aparelho.</p></div>${ajudaBancos()}`;
    const e = d.conta_estados, L = d.linhas.slice(0, 100), conferir = e.sugestao + e.sem_par, n = { conferir, sugestao: e.sugestao, sem_par: e.sem_par, bateu: e.bateu, ignorada: e.ignorada, todas: e.todas };
    return `<header class="cab"><h1>Extrato do banco</h1><div class="cab-dir">${d.contas.length > 1 ? `<label><span class="so-leitor">Conta</span><select data-conta>${d.contas.map((c) => `<option value="${c.id}" ${c.id === d.conta.id ? 'selected' : ''}>${esc(c.nome)}${c.pendentes ? ` (${c.pendentes})` : ''}</option>`).join('')}</select></label>` : ''}
      ${grava ? `<button class="bt" data-a="conta">${ico('ajustes')}${esc(d.conta.nome)}</button>${botaoArq(true)}` : `<span class="etq">${esc(d.conta.nome)}</span>`}</div></header>
    ${saldos(d)}
    <div class="nx-estados" role="group" aria-label="Mostrar">${ESTADOS.map(([k, nome]) => `<button data-a="estado" data-v="${k}" aria-pressed="${EX.estado === k}" class="nx-e-${k}"><span>${nome}</span><b>${n[k]}</b></button>`).join('')}</div>
    <div class="filtros"><label class="so-leitor" for="nx-busca">Procurar</label><input id="nx-busca" type="search" data-busca placeholder="Descrição, documento ou valor" value="${esc(EX.busca)}">
      ${grava && e.sugestao ? `<button class="bt bt-pri" data-a="todas">${ico('ok')}Confirmar as ${plural(e.sugestao, 'sugestão', 'sugestões')}</button>` : ''}${grava && conferir ? '<button class="bt" data-a="recasa">Procurar o par de novo</button>' : ''}</div>
    ${L.length ? `<table class="tab nx-tab"><thead><tr><th>Data</th><th>No banco</th><th class="d">Valor</th><th>No sistema</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${L.map((l) => linhaTab(l, grava)).join('')}</tbody></table>`
      : `<p class="vazio">${EX.busca ? 'Nada encontrado com essa busca.' : EX.estado === 'conferir' ? 'Tudo conferido nesta conta. Quando sair um extrato novo, é só importar.' : 'Nenhuma linha aqui.'}</p>`}
    ${EX.pagina || d.linhas.length > 100 ? `<div class="nx-pag">${EX.pagina ? '<button class="bt" data-a="pag" data-v="-1">Anteriores</button>' : ''}<span class="dica">Linhas ${EX.pagina * 100 + 1} a ${EX.pagina * 100 + L.length}</span>${d.linhas.length > 100 ? '<button class="bt" data-a="pag" data-v="1">Próximas 100</button>' : ''}</div>` : ''}
    ${naoCaiu(d)}
    ${d.fora.length ? `<section class="bloco nx-fora"><h2>Pago no sistema e não está no extrato</h2><p class="dica">Pix, transferência e boleto marcados como pagos entre ${dataBR(d.saldo.inicio)} e ${dataBR(d.saldo.fim)} que não apareceram em nenhuma linha${d.contas.length > 1 ? ' desta conta (podem ser de outra conta)' : ''}. Confira se a data ou o valor estão certos.</p>
      <ul>${d.fora.map((f) => `<li><span>${dataBR(f.pago_em)} · ${esc(f.descricao)}${f.favorecido ? `, ${esc(f.favorecido)}` : ''} <small>${FORMAS[f.forma] || ''}</small></span><b class="${f.tipo === 'saida' ? 'deve' : 'pago'}">${f.tipo === 'saida' ? '−' : '+'}${brl(f.valor)}</b></li>`).join('')}</ul></section>` : ''}
    <details class="nx-arqs"><summary>Arquivos importados nesta conta (${d.importacoes.length})</summary><ul>${d.importacoes.map((i) => `<li><span>${esc(i.arquivo || 'arquivo')} <small>${i.formato.toUpperCase()} · ${dataBR(i.inicio)} a ${dataBR(i.fim)} · ${plural(i.novas, 'linha nova', 'linhas novas')} de ${i.linhas}${i.casadas ? `, ${i.casadas} bateram sozinhas` : ''} · importado em ${dataBR(i.criado)}</small></span>${grava ? `<button class="link" data-a="apagaImp" data-id="${i.id}">Apagar</button>` : ''}</li>`).join('')}</ul>${S.demo ? '<button class="bt bt-mini" data-a="exemplo">Baixar o extrato de exemplo</button>' : ''}</details>
    ${ajudaBancos()}`;
  },
  muda(t) {
    if (t.matches('[data-conta]')) { EX.conta = t.value; EX.pagina = 0; EX.d = null; desenhar(true); this.entra(); }
    else if (t.matches('[data-arq]') && t.files?.[0]) { const f = t.files[0]; t.value = ''; if (f.size > LIMITE_ARQ) { toast('Arquivo grande demais: baixe um período menor (até dois meses).', 'erro'); return; } f.arrayBuffer().then((b) => importar(f.name, b)); }
  },
  depois(el) { const b = el.querySelector('[data-busca]'); if (b) b.oninput = () => { EX.busca = b.value; EX.pagina = 0; clearTimeout(b._t); b._t = setTimeout(ler, 300); }; },
  acoes: {
    tenta() { EX.d = null; desenhar(true); ler(); },
    estado(b) { EX.estado = b.dataset.v; EX.pagina = 0; ler(); },
    pag(b) { EX.pagina = Math.max(0, EX.pagina + Number(b.dataset.v)); ler(); },
    async confirma(b) { const r = await S.api.rpc('extrato_confirmar', { p_linha: b.dataset.id }); await recarrega(r.acao === 'repasse' ? msgRepasse(r) : r.acao === 'baixou' ? 'Baixa feita com a data do banco' : 'Conferido', r.acao === 'baixou' || r.acao === 'repasse'); },
    repasse(b) { escolherBoletos(linha(b.dataset.id)); },
    async todas() { const n = EX.d.conta_estados.sugestao; if (!(await confirma(`Confirmar ${plural(n, 'sugestão', 'sugestões')}?`, 'As contas em aberto ganham a baixa com a data do banco; as já pagas só ficam ligadas à linha. Dá para desfazer uma por uma.', 'Confirmar todas', false))) return;
      const r = await S.api.rpc('extrato_confirmar_todas', { p_espaco: S.espaco, p_conta: EX.conta }); await recarrega(`${plural(r, 'linha conferida', 'linhas conferidas')}`, true); },
    async recasa() { const r = await S.api.rpc('extrato_recasar', { p_espaco: S.espaco, p_conta: EX.conta }); await recarrega(r ? `${plural(r, 'linha bateu', 'linhas bateram')} agora` : 'Procurado de novo'); },
    lanca(b) { lancar(linha(b.dataset.id)); },
    procura(b) { procurar(linha(b.dataset.id)); },
    ignora(b) { ignorar(linha(b.dataset.id)); },
    async desfaz(b) { const l = linha(b.dataset.id), t = l.acao === 'baixou' ? 'A conta volta a ficar em aberto no sistema.' : l.acao === 'criou' ? 'O lançamento criado a partir desta linha é apagado.' : l.acao === 'repasse' ? 'Os boletos voltam a esperar o repasse e a tarifa lançada daqui é apagada.' : 'A linha volta para a conferência.';
      if (!(await confirma('Desfazer a conferência?', t, 'Desfazer', l.acao === 'criou' || l.acao === 'repasse'))) return; await S.api.rpc('extrato_desfazer', { p_linha: l.id }); await recarrega('Desfeito', ['baixou', 'criou', 'repasse'].includes(l.acao)); },
    conta() { editarConta(); },
    async apagaImp(b) { if (!(await confirma('Apagar este arquivo?', 'As linhas dele saem da conferência (as que deram baixa ou criaram lançamento precisam ser desfeitas antes). Use quando importou na conta errada.', 'Apagar'))) return;
      const n = await S.api.rpc('extrato_apagar_importacao', { p_importacao: b.dataset.id }); await recarrega(`${plural(n, 'linha apagada', 'linhas apagadas')}`); },
    exemplo() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([DEMO.ofx || ''], { type: 'application/x-ofx' })); a.download = 'extrato-exemplo.ofx'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  },
};

// ---------------------------------------------------------------- rotas e menu (o plano é conferido dentro da tela e de novo no banco)
export const rotas = { extrato: ['Extrato do banco', 'contas', extrato] };
export const menu = [['extrato', 'Extrato do banco', 'baixar', 'financeiro']];

// ---------------------------------------------------------------- demonstração: um extrato do Itaú dos últimos dias, com linhas que batem, sugestões, sem par e uma transferência para ignorar
const DEMO = { ofx: '' };
export function ofxExemplo(linhas, { banco = '0341', agencia = '1234', conta = '56789-0', saldo = 0, ate = hoje() } = {}) {
  const d = (s) => s.replace(/-/g, ''), q = (s) => semAcento(s).toUpperCase().replace(/[^A-Z0-9 ./-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60), ini = linhas.map((l) => l.data).sort()[0] || ate;
  return `OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nSECURITY:NONE\r\nENCODING:USASCII\r\nCHARSET:1252\r\nCOMPRESSION:NONE\r\nOLDFILEUID:NONE\r\nNEWFILEUID:NONE\r\n\r\n<OFX>\r\n<SIGNONMSGSRSV1>\r\n<SONRS>\r\n<STATUS>\r\n<CODE>0\r\n<SEVERITY>INFO\r\n</STATUS>\r\n<DTSERVER>${d(ate)}120000[-3:BRT]\r\n<LANGUAGE>POR\r\n</SONRS>\r\n</SIGNONMSGSRSV1>\r\n<BANKMSGSRSV1>\r\n<STMTTRNRS>\r\n<TRNUID>1001\r\n<STATUS>\r\n<CODE>0\r\n<SEVERITY>INFO\r\n</STATUS>\r\n<STMTRS>\r\n<CURDEF>BRL\r\n<BANKACCTFROM>\r\n<BANKID>${banco}\r\n<BRANCHID>${agencia}\r\n<ACCTID>${conta}\r\n<ACCTTYPE>CHECKING\r\n</BANKACCTFROM>\r\n<BANKTRANLIST>\r\n<DTSTART>${d(ini)}000000[-3:BRT]\r\n<DTEND>${d(ate)}000000[-3:BRT]\r\n`
    + linhas.map((l, i) => `<STMTTRN>\r\n<TRNTYPE>${l.valor < 0 ? 'DEBIT' : 'CREDIT'}\r\n<DTPOSTED>${d(l.data)}000000[-3:BRT]\r\n<TRNAMT>${l.valor.toFixed(2)}\r\n<FITID>${d(l.data)}${String(i + 1).padStart(4, '0')}${Math.round(Math.abs(l.valor) * 100)}\r\n<CHECKNUM>${String(4000 + i)}\r\n<MEMO>${q(l.descricao)}\r\n</STMTTRN>\r\n`).join('')
    + `</BANKTRANLIST>\r\n<LEDGERBAL>\r\n<BALAMT>${saldo.toFixed(2)}\r\n<DTASOF>${d(ate)}000000[-3:BRT]\r\n</LEDGERBAL>\r\n</STMTRS>\r\n</STMTTRNRS>\r\n</BANKMSGSRSV1>\r\n</OFX>\r\n`;
}
export async function demo(api, ctx) {
  const { ESPACO, plano, db } = ctx; if (plano === 'essencial') return;
  const H = hoje(), dia = (n) => maisDias(H, n);
  try {
    // o que foi pago por Pix ou transferência nos últimos dias já está no sistema: no extrato, bate sozinho (ou vira sugestão quando há dois do mesmo valor)
    const pagos = (await db.query("select tipo, descricao, favorecido, valor, ((pago_em at time zone 'America/Sao_Paulo')::date)::text d from ans_lancamentos where espaco = $1 and pago_em >= now() - interval '10 days' and forma in ('pix','transferencia') and estorno_de is null order by pago_em limit 40", [ESPACO])).rows.filter((_, i, t) => i < t.length - 2); // as duas últimas ficam de fora: aparecem em "pago no sistema e não está no extrato"
    const L = pagos.map((p) => ({ data: p.d > H ? H : p.d, valor: (p.tipo === 'saida' ? -1 : 1) * Number(p.valor), descricao: `${p.tipo === 'saida' ? 'PIX ENVIADO' : 'PIX RECEBIDO'} ${p.favorecido || p.descricao}` }));
    // contas em aberto que o cliente pagou (ou que a empresa pagou): viram sugestão
    const aberta = async (desc) => (await db.query('select l.tipo, l.valor, l.favorecido, c.nome from ans_lancamentos l left join ans_clientes c on c.id = l.cliente_id where l.espaco = $1 and l.descricao = $2 and l.pago_em is null limit 1', [ESPACO, desc])).rows[0];
    for (const [desc, d, txt] of [['Manutenção do salão de festas', -2, 'PIX RECEBIDO'], ['Parcela 1 de 2 da instalação', -1, 'TED RECEBIDA'], ['Troca de óleo da van', -1, 'PAG BOLETO']]) {
      const a = await aberta(desc); if (a) L.push({ data: dia(d), valor: (a.tipo === 'saida' ? -1 : 1) * Number(a.valor), descricao: `${txt} ${a.nome || a.favorecido || desc}` });
    }
    // o que só o banco sabe: tarifa, um Pix de cliente sem conta lançada, a conta de luz no débito automático e uma transferência para a poupança da empresa
    L.push({ data: dia(-6), valor: -64.9, descricao: 'TAR PACOTE SERVICOS DEZ' }, { data: dia(-4), valor: 250, descricao: 'PIX RECEBIDO MARIA SOUZA OLIVEIRA' }, { data: dia(-3), valor: -312.47, descricao: 'DEBITO AUTOMATICO CONTA DE LUZ' },
      { data: dia(-2), valor: -2000, descricao: 'TRANSF ENTRE CONTAS MESMA TITULARIDADE' }, { data: dia(-1), valor: 1.37, descricao: 'RENDIMENTO CONTA REMUNERADA' });
    L.sort((a, b) => (a.data < b.data ? -1 : 1));
    const saldo = Math.round((18250 + L.reduce((s, l) => s + l.valor, 0)) * 100) / 100;
    DEMO.ofx = ofxExemplo(L, { saldo, ate: H });
    const r = lerOFX(DEMO.ofx);
    const x = await api.rpc('importar_extrato', { p_espaco: ESPACO, p: { conta: { nome: 'Itaú da loja', banco: '341', agencia: r.agencia, numero: r.numero }, arquivo: 'extrato-itau-dezembro.ofx', formato: 'ofx', saldo_final: r.saldo, saldo_em: r.saldoEm, linhas: r.linhas.map(({ data, valor, descricao, documento, fitid, forma }) => ({ data, valor, descricao, documento, fitid, forma })) } });
    EX.conta = x.conta_id;
    // a transferência para a poupança já foi marcada como ignorada
    const t = (await db.query("select id from ans_extrato_linhas where conta_id = $1 and descricao like 'TRANSF ENTRE CONTAS%'", [x.conta_id])).rows[0]; if (t) await api.rpc('extrato_ignorar', { p_linha: t.id, p_motivo: MOTIVOS[0] });
  } catch (e) { console.warn('Demonstração do extrato do banco:', e.message); }
}
