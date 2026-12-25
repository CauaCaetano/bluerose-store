// Anshar · geral, parte 6 (35-geral6.sql). Vale para todos os ramos:
// cobrança dos contratos (mensalidade de cada mês, reajuste anual, renovação, clientes em atraso e histórico de cobrança),
// estoque por local (depósito e carro de cada técnico), "Meu carro", Resultado dos serviços, funil de orçamentos,
// "Concluídos sem receber" no Hoje e o número da nota da prefeitura no pedido. Textos e contas sem tela: geral6-regras.js.
import { indices } from './indices-bc.js';
import { esc, ico, brl, hoje, maisDias, dataBR, dataCurta, horaBR, janela, toast, plural, zap, baixarCSV, qtdBR } from './util.js';
import { S, por, pode, tem, carregar, nomePessoa, amigavel, quemPaga } from './ponte.js';
import { desenhar, ir } from './app.js';
import { msgAtraso, msgRenovar, msgReajuste, COMO, novoValor, quando, TIPO_MOV, linhasLevar, tempoTxt, margemPct, FONTES, MOTIVOS_PERDA, nomeMotivo, msgLembrete, pctTxt, msgSemReceber, notaTexto, notaValida, daFila, naFila } from './geral6-regras.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="geral6.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'geral6.css'; document.head.append(l); }

const aqui = (h) => location.hash.startsWith('#/' + h);
const emp = () => ({ empresa: S.cfg?.nome || 'nossa empresa', pix: S.cfg?.pix || '' });
const tel = (id) => por('clientes', id)?.telefone;
const cab = (t, dica, dir = '') => `<header class="cab"><div><h1>${t}</h1>${dica ? `<p class="dica">${dica}</p>` : ''}</div>${dir ? `<div class="cab-dir">${dir}</div>` : ''}</header>`;
const esperando = (t, st) => `${cab(t)}<p class="vazio">${st.erro ? esc(st.erro) : 'Carregando…'}</p>${st.erro ? '<button class="bt" data-a="g6de_novo">Tentar de novo</button>' : ''}`;
const lerEm = (st, rota, f) => async () => { st.erro = ''; try { st.d = await f(); } catch (e) { st.erro = amigavel ? amigavel(e) : e.message; st.d = null; } if (aqui(rota)) desenhar(true); };
const n3 = (v) => qtdBR ? qtdBR(Number(v || 0)) : String(Number(v || 0)).replace('.', ',');
const mesIni = () => hoje().slice(0, 8) + '01';
const periodo = (st, id) => `<form class="filtros g6-per" data-f="${id}"><label>De <input type="date" name="ini" value="${st.ini}" required></label><label>Até <input type="date" name="fim" value="${st.fim}" required></label><button class="bt">Ver</button>
  <div class="troca" role="group" aria-label="Atalhos">${[['mes', 'Este mês'], ['30', '30 dias'], ['90', '90 dias']].map(([k, n]) => `<button type="button" data-a="${id}At" data-v="${k}">${n}</button>`).join('')}</div></form>`;
const atalho = (st, v) => { st.fim = hoje(); st.ini = v === 'mes' ? mesIni() : maisDias(hoje(), -Number(v)); };

// ================================================================ 1 · cobrança dos contratos
const CC = { d: null, erro: '', gerou: null };
const lerCC = lerEm(CC, 'contratos-cobranca', async () => {
  if (S.ctx.grava && (pode('financeiro') || pode('gestao'))) { try { CC.gerou = await S.api.rpc('contratos_cobrar', { p_espaco: S.espaco }); } catch (e) { console.warn('mensalidades:', e.message); } }
  return S.api.rpc('contratos_cobranca', { p_espaco: S.espaco });
});
const situConta = (x) => (!x.conta ? '<span class="etq">Sem conta</span>' : x.pago_em ? `<span class="etq e-concluido">Paga ${dataCurta(x.pago_em)}</span>` : x.vencimento < hoje() ? `<span class="etq e-cancelado">Vencida ${dataCurta(x.vencimento)}</span>` : `<span class="etq">Vence ${dataCurta(x.vencimento)}</span>`);
const cobranca = {
  entra() { CC.d = null; lerCC(); },
  render() {
    const T = 'Cobrança dos contratos';
    if (!CC.d) return esperando(T, CC);
    const d = CC.d, gestor = pode('gestao') && S.ctx.grava, abertas = d.mes.filter((x) => x.conta && !x.pago_em), soma = (l, k) => l.reduce((a, x) => a + Number(x[k] || 0), 0);
    return `${cab(T, 'A mensalidade de cada contrato vira conta a receber sozinha, uma por mês. No dia do reajuste o valor sobe pelo percentual combinado e fica no histórico.', `<a class="bt" href="#/contratos">${ico('repete')}Contratos</a>`)}
    ${CC.gerou?.lancadas || CC.gerou?.reajustados ? `<p class="aviso-p">${[CC.gerou.lancadas && `${plural(CC.gerou.lancadas, 'mensalidade lançada', 'mensalidades lançadas')} agora`, CC.gerou.reajustados && `${plural(CC.gerou.reajustados, 'contrato reajustado', 'contratos reajustados')} hoje`].filter(Boolean).join(' e ')}.</p>` : ''}
    <ul class="g6-nums"><li><b>${brl(soma(d.mes, 'valor'))}</b><span>em mensalidades este mês</span></li><li><b>${brl(soma(abertas, 'conta_valor'))}</b><span>ainda em aberto</span></li><li><b>${d.reajustes.length}</b><span>reajuste${d.reajustes.length === 1 ? '' : 's'} em 30 dias</span></li><li><b>${d.renovar.length}</b><span>para renovar</span></li></ul>
    <div class="g6-duas"><div>
    <section class="bloco-p"><h2>Mensalidades deste mês</h2>${d.mes.length ? `<div class="rola"><table class="tab"><thead><tr><th>Contrato</th><th>Cliente</th><th class="d">Valor</th><th>Situação</th></tr></thead><tbody>${d.mes.map((x) => `<tr><td>${x.numero} ${esc(x.titulo)}</td><td data-l="Cliente">${esc(x.cliente)}</td><td class="d" data-l="Valor">${brl(x.conta_valor ?? x.valor)}</td><td data-l="Situação">${situConta(x)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum contrato ativo com mensalidade. A mensalidade é escolhida no contrato.</p>'}</section>
    ${d.atraso ? `<section class="bloco-p"><h2>Clientes em atraso <span>${brl(soma(d.atraso, 'total'))}</span></h2>${d.atraso.length ? `<div class="rola"><table class="tab"><thead><tr><th>Cliente</th><th class="d">Deve</th><th>Atraso</th><th>Última cobrança</th><th><span class="so-leitor">Cobrar</span></th></tr></thead><tbody>${d.atraso.map((c) => `<tr><td><a href="#/cliente/${c.cliente_id}">${esc(c.nome)}</a>${c.contrato ? '<small>tem contrato</small>' : ''}<small>${plural(c.n, 'conta', 'contas')}</small></td><td class="d" data-l="Deve">${brl(c.total)}</td><td data-l="Atraso" class="tarde">${plural(c.dias, 'dia', 'dias')}</td>
      <td data-l="Última cobrança">${c.ultima ? `${esc(c.ultima.por)}, ${dataCurta(c.ultima.em)} ${horaBR(c.ultima.em)}${c.vezes > 1 ? `<small>${c.vezes} cobranças</small>` : ''}` : 'Ainda não cobrado'}</td>
      <td class="ac">${c.telefone && S.ctx.grava ? `<button class="bt bt-mini" data-a="g6cobra" data-id="${c.cliente_id || ''}">${ico('zap')}Cobrar pelo WhatsApp</button>` : '<small>sem WhatsApp</small>'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Ninguém em atraso.</p>'}</section>` : ''}
    ${d.cobrancas ? `<section class="bloco-p"><h2>Histórico das cobranças</h2>${d.cobrancas.length ? `<div class="rola"><table class="tab"><thead><tr><th>Quando</th><th>Quem cobrou</th><th>Cliente</th><th>Conta</th><th class="d">Valor</th></tr></thead><tbody>${d.cobrancas.slice(0, 40).map((b) => `<tr><td>${dataCurta(b.em)} ${horaBR(b.em)}</td><td data-l="Quem">${esc(b.por)}</td><td data-l="Cliente">${esc(b.cliente)}</td><td data-l="Conta">${esc(b.conta)}${b.pago ? ' <span class="etq e-concluido">Paga</span>' : ''}</td><td class="d" data-l="Valor">${brl(b.valor)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="nada">Nenhuma cobrança registrada ainda.</p>'}</section>` : ''}
    </div><aside>
    <section class="bloco"><h2>Reajustes em 30 dias <span>${d.reajustes.length}</span></h2>${d.reajustes.length ? `<ul class="curta">${d.reajustes.map((x) => `<li><span>${x.numero} ${esc(x.cliente)}<small>${x.pct > 0 ? `${brl(x.valor)} → ${brl(x.novo)} (${pctTxt(x.pct)})` : 'sem percentual definido'}, ${quando(x.dias)}</small></span>${gestor ? `<button class="bt bt-mini" data-a="g6reaj" data-id="${x.id}">Ajustar</button>${x.pct > 0 && x.telefone ? `<button class="bt bt-mini" data-a="g6avisa" data-id="${x.id}">Avisar o cliente</button>` : ''}` : ''}</li>`).join('')}</ul>` : '<p class="nada">Nenhum reajuste chegando.</p>'}</section>
    <section class="bloco"><h2>Para renovar <span>${d.renovar.length}</span></h2>${d.renovar.length ? `<ul class="curta">${d.renovar.map((x) => `<li><span>${x.numero} ${esc(x.cliente)}<small class="${x.dias < 0 ? 'tarde' : ''}">${x.dias < 0 ? 'venceu' : 'vence'} ${dataBR(x.fim)}</small></span>${x.telefone ? `<button class="bt bt-mini" data-a="g6renova" data-id="${x.id}">${ico('zap')}Avisar</button>` : ''}</li>`).join('')}</ul><a class="link" href="#/contratos">Renovar em Contratos</a>` : '<p class="nada">Nenhum contrato vencendo em 30 dias.</p>'}</section>
    <section class="bloco"><h2>Reajuste de cada contrato</h2>${d.proximos_reajustes.length ? `<ul class="curta">${d.proximos_reajustes.map((x) => `<li><span>${x.numero} ${esc(x.cliente)}<small>${x.pct > 0 ? pctTxt(x.pct) : 'sem reajuste'}${x.em ? ` em ${dataBR(x.em)}` : ''}</small></span>${gestor ? `<button class="bt bt-mini" data-a="g6reaj" data-id="${x.id}">Mudar</button>` : ''}</li>`).join('')}</ul>` : '<p class="nada">Sem contratos com mensalidade.</p>'}<p class="dica">Aviso no Hoje 30 dias antes. No dia, o valor das mensalidades ainda não pagas muda junto.</p></section>
    <section class="bloco"><h2>Histórico de reajustes</h2>${d.historico_reajustes.length ? `<ul class="curta">${d.historico_reajustes.slice(0, 15).map((x) => `<li><span>${x.numero} ${esc(x.cliente)}<small>${dataBR(x.em)}: ${brl(x.de)} → ${brl(x.para)}${x.pct != null ? ` (${pctTxt(x.pct)})` : ''}, ${COMO[x.como] || x.como}${x.por ? `, ${esc(x.por)}` : ''}</small></span></li>`).join('')}</ul>` : '<p class="nada">Nenhum reajuste ainda.</p>'}</section>
    </aside></div>`;
  },
  acoes: {
    g6de_novo() { lerCC(); },
    async g6cobra(b) {
      const c = quemPaga(CC.d.atraso.find((x) => (x.cliente_id || '') === b.dataset.id), b.dataset.id, 'nome'); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
      zap(c.telefone, msgAtraso(c, emp())); await S.api.rpc('marcar_cobrado', { p_ids: c.contas.map((x) => x.id), p_etapa: 'avulsa' }); toast('Cobrança anotada com o seu nome e a hora.'); await lerCC();
    },
    g6renova(b) { const x = CC.d.renovar.find((k) => k.id === b.dataset.id); zap(x.telefone, msgRenovar(x, emp())); },
    g6avisa(b) { const x = CC.d.reajustes.find((k) => k.id === b.dataset.id); zap(x.telefone, msgReajuste(x, emp())); },
    g6reaj(b) {
      const x = CC.d.proximos_reajustes.find((k) => k.id === b.dataset.id) || CC.d.reajustes.find((k) => k.id === b.dataset.id);
      janela({ titulo: `Reajuste do contrato ${x.numero}`, botao: 'Salvar', corpo: `<p>${esc(x.cliente)}: mensalidade de ${brl(x.valor)}.</p>
        <div class="g6-form"><label>Percentual (%)<input name="pct" type="number" min="0" max="100" step="0.01" inputmode="decimal" value="${Number(x.pct || 0)}" required></label><label>Data do reajuste<input name="em" type="date" value="${x.em || ''}"></label></div>
        <label class="g6-check"><input type="checkbox" name="agora"> Aplicar agora (a mensalidade muda hoje)</label><div class="g6-ind" role="status"><p class="dica">Buscando o IPCA e o IGP-M no Banco Central…</p></div><p class="dica">Sem marcar, o sistema aplica sozinho na data e avisa 30 dias antes. Reajuste por índice só vale a cada 12 meses (Lei 10.192/2001, art. 2º).</p>`,
        envia: async (f) => { const r = await S.api.rpc('contrato_reajuste', { p_contrato: x.id, p_pct: Number(String(f.pct).replace(',', '.')), p_em: f.em || null, p_agora: !!f.agora }); toast(f.agora ? `Mensalidade agora é ${brl(r.valor)}` : 'Reajuste anotado'); await lerCC(); } });
      const q = document.querySelector('.g6-ind'), f = q?.closest('form'); if (!f) return;
      indices().then((l) => { q.innerHTML = l.length ? `${l.map((i) => `<button type="button" class="bt" data-pct="${i.pct}">Usar ${i.nome}: ${pctTxt(i.pct)}</button>`).join('')}<p class="dica">Soma de 12 meses até ${l[0].ate}, do Banco Central.</p>` : '<p class="dica">O Banco Central não respondeu agora. Escreva o percentual.</p>'; });
      q.addEventListener('click', (e) => { const v = e.target.closest('[data-pct]')?.dataset.pct; if (v) f.pct.value = Math.max(0, v); });
    },
  },
};

// ================================================================ 2 · estoque por local
const EL = { d: null, erro: '', ver: 'itens' };
const lerEL = (rota) => lerEm(EL, rota, () => S.api.rpc('est_por_local', { p_espaco: S.espaco, p_unidade: S.unidade || null }))();
const opItens = (sel = '') => S.D.itens.filter((i) => i.ativo && i.tipo === 'produto' && i.controla !== false).map((i) => `<option value="${i.id}" ${i.id === sel ? 'selected' : ''}>${esc(i.nome)}</option>`).join('');
const linhaLevar = (k) => `<div class="g6-linha" data-k="${k}"><label class="so-leitor" for="g6i${k}">Produto</label><select id="g6i${k}" name="item${k}"><option value="">Escolha o produto</option>${opItens()}${(EL.d?.ddlotes || []).map((l) => `<option value="dd:${l.id}">${esc(l.produto)} · lote ${esc(l.lote)} (${esc(l.unidade || '')})</option>`).join('')}</select><label class="so-leitor" for="g6q${k}">Quantidade</label><input id="g6q${k}" name="qtd${k}" type="number" min="0" step="0.001" inputmode="decimal" placeholder="Qtd."></div>`;
function transferir(volta) {
  const L = EL.d.locais; if (!L.length) throw new Error('Cadastre um carro primeiro.');
  janela({ titulo: volta ? 'Devolver ao depósito' : 'Levar para o carro', botao: volta ? 'Devolver' : 'Levar', largo: true,
    corpo: `<label>Carro<select name="local" required>${L.map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join('')}</select></label>
      <div class="g6-linhas">${[0, 1, 2, 3].map(linhaLevar).join('')}</div><label>Observação<input name="obs" maxlength="200" placeholder="Ex.: material da semana"></label><p class="dica">Fica registrado quem levou, quando e quanto. O total da empresa não muda: só o lugar.</p>`,
    envia: async (f) => {
      const itens = linhasLevar([0, 1, 2, 3].map((k) => { const v = f['item' + k] || ''; return v.startsWith('dd:') ? { dd_lote_id: v.slice(3), qtd: f['qtd' + k] } : { item_id: v, qtd: f['qtd' + k] }; }));
      if (!itens.length) throw new Error('Escolha pelo menos um produto e a quantidade.');
      await S.api.rpc('est_transferir', { p_espaco: S.espaco, p: { local_id: f.local, volta, itens, obs: f.obs || null } }); toast(volta ? 'Devolvido ao depósito' : 'Levado para o carro'); await lerEL('estoque-locais');
    } });
}
const qtdLocal = (it, l) => Number(it.locais?.[l] || 0);
const tabelaLocais = (d, so) => {
  const L = d.locais.filter((l) => !so || l.id === so);
  const fora = (it) => L.reduce((a, l) => a + qtdLocal(it, l.id), 0), its = [...d.itens].sort((a, b) => (fora(b) > 0) - (fora(a) > 0));
  return its.length ? `<div class="rola"><table class="tab g6-loc"><thead><tr><th>Produto</th>${d.tudo ? '<th class="d">Depósito</th>' : ''}${L.map((l) => `<th class="d">${esc(l.nome)}</th>`).join('')}${d.tudo ? '<th class="d">Total</th>' : ''}</tr></thead><tbody>${its.map((it) => `<tr><td>${esc(it.nome)}${it.codigo ? `<small>${esc(it.codigo)}</small>` : ''}</td>${d.tudo ? `<td class="d" data-l="Depósito">${n3(it.deposito)} ${esc(it.unidade)}</td>` : ''}${L.map((l) => `<td class="d" data-l="${esc(l.nome)}">${qtdLocal(it, l.id) ? `${n3(qtdLocal(it, l.id))} ${esc(it.unidade)}` : '—'}</td>`).join('')}${d.tudo ? `<td class="d" data-l="Total"><b>${n3(it.total)}</b> ${esc(it.unidade)}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum produto com estoque controlado.</p>';
};
const tabelaLotes = (d, so) => {
  const L = d.locais.filter((l) => !so || l.id === so), lin = [...d.lotes.map((l) => ({ ...l, nome: l.item })), ...d.ddlotes.map((l) => ({ ...l, nome: l.produto }))];
  if (!lin.length) return '';
  return `<section class="bloco-p"><h2>Lotes por local</h2><div class="rola"><table class="tab g6-loc"><thead><tr><th>Produto e lote</th><th>Validade</th>${d.tudo ? '<th class="d">Depósito</th>' : ''}${L.map((l) => `<th class="d">${esc(l.nome)}</th>`).join('')}</tr></thead><tbody>${lin.map((x) => { const fora = Object.values(x.locais || {}).reduce((a, v) => a + Number(v), 0);
    return `<tr><td>${esc(x.nome)}<small>lote ${esc(x.lote || '—')}${x.unidade ? ` · ${esc(x.unidade)}` : ''}</small></td><td data-l="Validade" class="${x.validade && x.validade < hoje() ? 'tarde' : ''}">${x.validade ? dataBR(x.validade) : '—'}</td>${d.tudo ? `<td class="d" data-l="Depósito">${n3(Number(x.saldo) - fora)}</td>` : ''}${L.map((l) => `<td class="d" data-l="${esc(l.nome)}">${Number(x.locais?.[l.id] || 0) ? n3(x.locais[l.id]) : '—'}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div></section>`;
};
const tabelaMovs = (d) => (d.movs.length ? `<section class="bloco-p"><h2>Últimas movimentações</h2><div class="rola"><table class="tab"><thead><tr><th>Quando</th><th>Local</th><th>O quê</th><th class="d">Qtd.</th><th>Quem</th></tr></thead><tbody>${d.movs.slice(0, 30).map((m) => `<tr><td>${dataCurta(m.em)} ${horaBR(m.em)}</td><td data-l="Local">${esc(m.local)}</td><td data-l="O quê">${esc(TIPO_MOV[m.tipo] || m.tipo)}: ${esc(m.item || '')}${m.lote ? ` (lote ${esc(m.lote)})` : ''}${m.numero ? ` · <a href="#/pedido/${m.pedido_id}">pedido ${m.numero}</a>` : ''}${m.obs && !m.numero ? `<small>${esc(m.obs)}</small>` : ''}</td><td class="d" data-l="Qtd." >${Number(m.qtd) > 0 ? '+' : ''}${n3(m.qtd)}</td><td data-l="Quem">${esc(m.por || '')}</td></tr>`).join('')}</tbody></table></div></section>` : '');
const estoqueLocais = {
  entra() { EL.d = null; lerEL('estoque-locais'); },
  render() {
    const T = 'Estoque por local';
    if (!tem('estoque')) return `${cab(T)}<p class="vazio">O estoque por local faz parte do plano com estoque.</p>`;
    if (!EL.d) return esperando(T, EL);
    const d = EL.d, g = pode('estoque') && S.ctx.grava;
    if (!d.tudo) return `${cab(T)}<p class="vazio">Você vê só o seu carro. <a href="#/meu-carro">Abrir Meu carro</a></p>`;
    return `${cab(T, 'O depósito é o que sobra na unidade depois do que está nos carros. A OS tira o material do carro de quem é responsável por ela; se o carro não tiver, sai do depósito.', g ? `<button class="bt" data-a="g6carro">${ico('mais')}Novo carro</button><button class="bt" data-a="g6conta">${ico('tarefas')}Contar um local</button><button class="bt" data-a="g6volta">Devolver</button><button class="bt bt-pri" data-a="g6leva">${ico('chegou')}Levar para o carro</button>` : '')}
    ${d.locais.length ? `<p class="g6-carros">${d.locais.map((l) => `<span class="etq">${esc(l.nome)}${l.pessoa ? ` · ${esc(l.pessoa)}` : ''}${g ? ` <button class="link" data-a="g6carro" data-id="${l.id}" aria-label="Editar ${esc(l.nome)}">editar</button>` : ''}</span>`).join(' ')}</p>` : '<p class="aviso-p">Nenhum carro cadastrado. Cadastre o carro de cada técnico para saber o que está com cada um.</p>'}
    <section class="bloco-p"><h2>Saldo por local</h2>${tabelaLocais(d)}</section>${tabelaLotes(d)}${tabelaMovs(d)}`;
  },
  acoes: {
    g6de_novo() { lerEL('estoque-locais'); },
    g6leva() { transferir(false); }, g6volta() { transferir(true); },
    g6carro(b) {
      const l = b.dataset.id ? EL.d.locais.find((x) => x.id === b.dataset.id) : null, un = S.D.unidades.filter((u) => u.ativa);
      janela({ titulo: l ? 'Editar carro' : 'Novo carro', corpo: `<label>Nome<input name="nome" maxlength="60" required value="${esc(l?.nome || '')}" placeholder="Ex.: Carro do Jonas (Fiorino)"></label>
        <label>De quem é<select name="usuario"><option value="">Ninguém (local fixo)</option>${S.ctx.equipe.map((p) => `<option value="${p.id}" ${l?.usuario === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
        ${un.length > 1 ? `<label>Unidade<select name="unidade">${un.map((u) => `<option value="${u.id}" ${u.id === (EL.d.unidade || S.unidade) ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></label>` : ''}
        ${l ? '<label class="g6-check"><input type="checkbox" name="parar"> Não usar mais este carro (precisa estar vazio)</label>' : ''}<p class="dica">A pessoa do carro vê só o carro dela, em Serviços → Meu carro.</p>`,
        envia: async (f) => { await S.api.rpc('est_local_salvar', { p_espaco: S.espaco, p: { id: l?.id || null, nome: f.nome, usuario: f.usuario || null, unidade_id: f.unidade || EL.d.unidade || S.unidade, ativo: !f.parar } }); toast('Carro salvo'); await lerEL('estoque-locais'); } });
    },
    g6conta() {
      const d = EL.d;
      janela({ titulo: 'Contar um local', botao: 'Gravar a contagem', largo: true, corpo: `<label>Local<select name="local" data-g6local><option value="">Depósito</option>${d.locais.map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join('')}</select></label>
        <div class="g6-conta">${d.itens.map((it) => `<label><span>${esc(it.nome)} <small data-g6tem="${it.id}">tem ${n3(it.deposito)} ${esc(it.unidade)}</small></span><input name="c:${it.id}" type="number" min="0" step="0.001" inputmode="decimal" placeholder="não contei"></label>`).join('')}</div><label>Motivo da diferença (se houver)<input name="motivo" maxlength="100" placeholder="Ex.: usado e não lançado, quebrou"></label><p class="dica">Só os produtos preenchidos entram. A diferença acerta o estoque e fica registrada como erro de contagem.</p>`,
        aoAbrir: (j) => { j.querySelector('[data-g6local]').onchange = (e) => { const v = e.target.value; j.querySelectorAll('[data-g6tem]').forEach((s) => { const it = d.itens.find((x) => x.id === s.dataset.g6tem); s.textContent = `tem ${n3(v ? qtdLocal(it, v) : it.deposito)} ${it.unidade}`; }); }; },
        envia: async (f) => { const itens = Object.entries(f).filter(([k, v]) => k.startsWith('c:') && v !== '').map(([k, v]) => ({ item_id: k.slice(2), qtd: Number(String(v).replace(',', '.')) })); if (!itens.length) throw new Error('Preencha pelo menos um produto.');
          const r = await S.api.rpc('est_contar_local', { p_espaco: S.espaco, p: { local_id: f.local || null, unidade_id: d.unidade, itens, motivo: f.motivo } }); toast(r.diferencas ? `${plural(r.diferencas, 'diferença acertada', 'diferenças acertadas')}` : 'Bateu tudo'); await carregar('saldos'); await lerEL('estoque-locais'); } });
    },
  },
};
const meuCarro = {
  entra() { EL.d = null; lerEL('meu-carro'); },
  render() {
    const T = 'Meu carro';
    if (!tem('estoque')) return `${cab(T)}<p class="vazio">O estoque por local faz parte do plano com estoque.</p>`;
    if (!EL.d) return esperando(T, EL);
    const d = EL.d, eu = d.locais.find((l) => l.usuario === S.ctx.eu) || (d.tudo ? null : d.locais[0]);
    if (!eu) return `${cab(T)}<p class="vazio">Você ainda não tem carro cadastrado. Quem cuida do estoque cadastra em Estoque → Estoque por local.${d.tudo ? ' <a href="#/estoque-locais">Abrir Estoque por local</a>' : ''}</p>`;
    const its = { ...d, itens: d.itens.filter((it) => qtdLocal(it, eu.id) > 0), lotes: d.lotes.filter((l) => l.locais?.[eu.id]), ddlotes: d.ddlotes.filter((l) => l.locais?.[eu.id]), tudo: false };
    return `${cab(esc(eu.nome), 'O que está com você agora. O material que você usar nas suas OS sai daqui sozinho.')}
    <section class="bloco-p"><h2>Material no carro</h2>${its.itens.length ? `<ul class="g6-carro">${its.itens.map((it) => `<li><span>${esc(it.nome)}</span><b>${n3(qtdLocal(it, eu.id))} ${esc(it.unidade)}</b></li>`).join('')}</ul>` : '<p class="vazio">O carro está vazio.</p>'}</section>
    ${tabelaLotes(its, eu.id)}${tabelaMovs({ movs: d.movs.filter((m) => m.local === eu.nome) })}`;
  },
  acoes: { g6de_novo() { lerEL('meu-carro'); } },
};

// ================================================================ 3 · Resultado dos serviços (só gestão)
const RS = { d: null, erro: '', ini: mesIni(), fim: hoje(), por: 'tipo' };
const lerRS = lerEm(RS, 'resultado-servicos', () => S.api.rpc('resultado_geral', { p_espaco: S.espaco, p_ini: RS.ini, p_fim: RS.fim }));
const POR = [['tipo', 'Tipo de serviço'], ['contrato', 'Contrato'], ['cliente', 'Cliente'], ['tecnico', 'Técnico']];
const resultado = {
  entra() { RS.d = null; if (pode('gestao')) lerRS(); },
  render() {
    const T = 'Resultado dos serviços';
    if (!pode('gestao')) return `${cab(T)}<p class="vazio">Este painel é só para a gestão.</p>`;
    if (!tem('resultado')) return `${cab(T)}<p class="vazio">O painel Resultado faz parte do plano com resultado.</p>`;
    if (!RS.d) return `${esperando(T, RS)}`;
    const r = RS.d.resumo, G = RS.d.grupos[RS.por] || [];
    const card = (k, nome, v, cls = '') => `<li class="${cls}"><b>${v}</b><span>${nome}</span><small>${esc(FONTES[k])}</small></li>`;
    return `${cab(T, 'Serviços entregues no período. Cada número diz de onde vem.', `<button class="bt" data-a="g6rsCsv">${ico('baixar')}Planilha</button>`)}${periodo(RS, 'g6rs')}
    <ul class="g6-nums g6-fonte">${card('recebido', 'Recebido', brl(r.recebido))}${card('material', 'Custo do material', brl(r.material))}${card('comissao', 'Comissões', brl(r.comissao))}${Number(r.km) ? `<li><b>${brl(r.km)}</b><span>Custo do km</span><small>Km anotado no pedido × valor do km da empresa.</small></li>` : ''}${Number(r.extra) ? card('extra', 'Outros custos', brl(r.extra)) : ''}${card('margem', 'Margem', `${brl(r.margem)} <small>${margemPct(r)}</small>`, Number(r.margem) < 0 ? 'tarde' : '')}${card('tempo', 'Tempo médio por OS', tempoTxt(r.minutos))}</ul>
    <p class="dica">${plural(r.servicos, 'serviço entregue', 'serviços entregues')}${Number(r.mensalidades) ? `, mais ${brl(r.mensalidades)} de mensalidades de contrato` : ''}. Tempo medido em ${plural(r.com_tempo, 'OS', 'OS')} (botões “Marcar que cheguei” e “Marcar que saí” no pedido).</p>
    <div class="troca" role="group" aria-label="Agrupar por">${POR.map(([k, n]) => `<button data-a="g6rsPor" data-v="${k}" aria-pressed="${RS.por === k}">${n}</button>`).join('')}</div>
    ${G.length ? `<div class="rola"><table class="tab g6-res"><thead><tr><th>${POR.find((x) => x[0] === RS.por)[1]}</th><th class="d">Serviços</th><th class="d">Recebido</th><th class="d">Material</th><th class="d">Comissão</th>${Number(r.km) ? '<th class="d">Km</th>' : ''}${Number(r.extra) ? '<th class="d">Outros custos</th>' : ''}<th class="d">Margem</th><th class="d">Tempo médio</th></tr></thead><tbody>${G.map((g) => `<tr><td>${esc(g.nome || '—')}</td><td class="d" data-l="Serviços">${g.n}</td><td class="d" data-l="Recebido">${brl(g.recebido)}</td><td class="d" data-l="Material">${brl(g.material)}</td><td class="d" data-l="Comissão">${brl(g.comissao)}</td>${Number(r.km) ? `<td class="d" data-l="Km">${brl(g.km)}</td>` : ''}${Number(r.extra) ? `<td class="d" data-l="Outros custos">${brl(g.extra)}</td>` : ''}<td class="d ${Number(g.margem) < 0 ? 'tarde' : ''}" data-l="Margem"><b>${brl(g.margem)}</b> <small>${g.pct != null ? pctTxt(g.pct) : ''}</small></td><td class="d" data-l="Tempo médio">${tempoTxt(g.minutos)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum serviço entregue neste período.</p>'}`;
  },
  envia: { g6rs: (f) => { RS.ini = f.ini; RS.fim = f.fim; RS.d = null; desenhar(true); return lerRS(); } },
  acoes: {
    g6de_novo() { lerRS(); }, g6rsAt(b) { atalho(RS, b.dataset.v); RS.d = null; desenhar(true); lerRS(); }, g6rsPor(b) { RS.por = b.dataset.v; desenhar(true); },
    g6rsCsv() { baixarCSV(`resultado-${RS.ini}-${RS.fim}.csv`, POR.flatMap(([k, n]) => (RS.d.grupos[k] || []).map((g) => ({ agrupado_por: n, nome: g.nome, servicos: g.n, recebido: Number(g.recebido), material: Number(g.material), comissao: Number(g.comissao), custo_km: Number(g.km || 0), outros_custos: Number(g.extra || 0), margem: Number(g.margem), minutos_medio: g.minutos ?? '' })))); },
  },
};

// ================================================================ 4 · funil de orçamentos
const FU = { d: null, erro: '', ini: maisDias(hoje(), -90), fim: hoje(), dias: null };
const lerFU = lerEm(FU, 'funil', () => S.api.rpc('funil_orcamentos', { p_espaco: S.espaco, p_ini: FU.ini, p_fim: FU.fim, p_dias: FU.dias }));
const funil = {
  entra() { FU.d = null; if (pode('vender') || pode('gestao')) lerFU(); },
  render() {
    const T = 'Funil de orçamentos';
    if (!pode('vender') && !pode('gestao')) return `${cab(T)}<p class="vazio">O funil é de quem faz orçamento e da gestão.</p>`;
    if (!FU.d) return esperando(T, FU);
    const d = FU.d, max = Math.max(1, d.enviados), barra = (n, cls) => `<span class="g6-barra ${cls}" style="width:${Math.max(2, Math.round((n / max) * 100))}%"></span>`;
    return `${cab(T, 'Orçamentos criados no período e o que aconteceu com cada um.')}${periodo(FU, 'g6fu')}
    <ul class="g6-nums"><li><b>${pctTxt(d.taxa)}</b><span>taxa de aprovação</span><small>aprovados ÷ enviados${d.taxa_decididos != null ? `; ${pctTxt(d.taxa_decididos)} dos que já responderam` : ''}</small></li><li><b>${d.ticket != null ? brl(d.ticket) : '—'}</b><span>ticket médio aprovado</span></li><li><b>${d.dias_aprovar != null ? `${String(d.dias_aprovar).replace('.', ',')} dias` : '—'}</b><span>até o cliente aprovar</span></li></ul>
    <section class="bloco-p g6-funil"><h2>Do envio à resposta</h2><dl>
      <div><dt>Enviados</dt><dd>${barra(d.enviados, 'g6-env')}<b>${d.enviados}</b> <small>${brl(d.valor_enviado)}</small></dd></div>
      <div><dt>Aprovados</dt><dd>${barra(d.aprovados, 'g6-apr')}<b>${d.aprovados}</b> <small>${brl(d.valor_aprovado)}</small></dd></div>
      <div><dt>Perdidos</dt><dd>${barra(d.perdidos, 'g6-perd')}<b>${d.perdidos}</b> <small>${brl(d.valor_perdido)}</small></dd></div>
      <div><dt>Sem resposta</dt><dd>${barra(d.abertos, 'g6-abe')}<b>${d.abertos}</b></dd></div></dl></section>
    <div class="g6-duas"><section class="bloco-p"><h2>Sem resposta há ${plural(d.dias, 'dia', 'dias')} ou mais <span>${d.sem_resposta.length}</span></h2>
      <form class="filtros" data-f="g6fuDias"><label>Avisar depois de <input name="dias" type="number" min="1" max="60" value="${d.dias}" style="width:5em"> dias</label><button class="bt">Mudar</button></form>
      ${d.sem_resposta.length ? `<ul class="curta g6-lista">${d.sem_resposta.map((o) => `<li><span><a href="#/pedido/${o.id}">${o.numero} ${esc(o.titulo)}</a><small>${esc(o.cliente || 'Sem cliente')} · ${brl(o.total)} · enviado ${dataCurta(o.orc_em)}${o.lembretes ? ` · lembrado ${plural(o.lembretes, 'vez', 'vezes')}` : ''}</small></span>${o.telefone && S.ctx.grava ? `<button class="bt bt-mini" data-a="g6lembra" data-id="${o.id}">${ico('zap')}Lembrar o cliente</button>` : ''}</li>`).join('')}</ul>` : '<p class="nada">Nenhum orçamento esperando além do prazo.</p>'}</section>
    <section class="bloco-p"><h2>Por que perdemos</h2>${d.motivos.length ? `<ul class="curta">${d.motivos.map((m) => `<li><span>${esc(nomeMotivo(m.motivo))}<small>${brl(m.valor)}</small></span><b>${m.n}</b></li>`).join('')}</ul>` : '<p class="nada">Nenhum orçamento perdido no período.</p>'}<p class="dica">No orçamento, toque em “Não fechou” e escolha o motivo.</p></section></div>`;
  },
  envia: { g6fu: (f) => { FU.ini = f.ini; FU.fim = f.fim; FU.d = null; desenhar(true); return lerFU(); }, g6fuDias: (f) => { FU.dias = Number(f.dias) || null; return lerFU(); } },
  acoes: {
    g6de_novo() { lerFU(); }, g6fuAt(b) { atalho(FU, b.dataset.v); FU.d = null; desenhar(true); lerFU(); },
    async g6lembra(b) { const o = FU.d.sem_resposta.find((x) => x.id === b.dataset.id); zap(o.telefone, msgLembrete(o, emp())); await S.api.rpc('orc_lembrei', { p_pedido: o.id }); toast('Lembrete anotado'); await lerFU(); },
  },
};

// ================================================================ no pedido: nota da prefeitura, chegada e saída (com fila sem internet), orçamento perdido em 1 toque
const FILA = () => 'anshar-g6-fila:' + S.espaco;
const filaLer = () => { try { return JSON.parse(localStorage.getItem(FILA()) || '[]'); } catch { return []; } };
const filaGrava = (l) => { try { localStorage.setItem(FILA(), JSON.stringify(l)); } catch { /* sem armazenamento */ } };
let subindo = false;
export async function subirFilaG6() {
  if (subindo || navigator.onLine === false || !S.ctx?.eu) return 0; const minha = daFila(filaLer(), S.ctx.eu); if (!minha.length) return 0; subindo = true; let n = 0;
  try { for (const x of minha) { try { await S.api.rpc('os_tempo', { p_pedido: x.pedido, p_qual: x.qual, p_em: x.em }); n++; } catch (e) { if (e.rede) break; console.warn('horário não subiu:', e.message); } filaGrava(filaLer().filter((y) => !(y.eu === x.eu && y.pedido === x.pedido && y.qual === x.qual && y.em === x.em))); } } finally { subindo = false; }
  return n;
}
if (typeof window !== 'undefined') window.addEventListener('online', () => subirFilaG6().catch(() => {}));
export async function ponto(P, qual, depois) {
  const em = new Date().toISOString();
  try { await S.api.rpc('os_tempo', { p_pedido: P.id, p_qual: qual, p_em: em }); P[qual === 'chegou' ? 'chegou_em' : 'saiu_em'] = em; toast('Horário anotado no pedido'); }
  catch (e) { if (!e.rede && navigator.onLine !== false) throw e; filaGrava(naFila(filaLer(), { eu: S.ctx.eu, pedido: P.id, qual, em })); toast('Sem internet: o horário ficou guardado e sobe quando voltar.'); }
  await depois?.();
}
export function blocoG6(P) {
  if (!P?.id) return '';
  const orc = P.etapa === 'orcamento', grava = S.ctx.grava, pendente = daFila(filaLer(), S.ctx.eu).filter((x) => x.pedido === P.id);
  const perder = orc && pode('vender') && grava ? `<details class="g6-perdeu"><summary>Não fechou?</summary><p class="dica">Toque no motivo. O orçamento vai para cancelados e entra no funil.</p><div class="g6-chips">${MOTIVOS_PERDA.map(([k, n]) => `<button type="button" class="bt bt-mini" data-a="g6perdeu" data-v="${k}">${n}</button>`).join('')}</div></details>` : '';
  const nota = !orc && P.etapa !== 'cancelado' && (pode('vender') || pode('receber') || pode('gestao')) ? `<p>${P.nota_prefeitura ? `Nota da prefeitura nº <b>${esc(P.nota_prefeitura)}</b>` : '<span class="nada">Nota da prefeitura: não anotada</span>'}${grava ? ` <button class="link" data-a="g6nota">${P.nota_prefeitura ? 'Trocar' : 'Anotar o número'}</button>` : ''}</p>` : '';
  const tempo = P.chegou_em || P.saiu_em || pendente.length ? `<p class="dica">${P.chegou_em ? `Chegou ${dataCurta(P.chegou_em)} às ${horaBR(P.chegou_em)}` : ''}${P.saiu_em ? `${P.chegou_em ? ' · ' : ''}Saiu às ${horaBR(P.saiu_em)}` : ''}${P.chegou_em && P.saiu_em && P.saiu_em > P.chegou_em ? ` · ${tempoTxt((new Date(P.saiu_em) - new Date(P.chegou_em)) / 60000)} no local` : ''}${pendente.length ? ' · horário esperando internet' : ''}</p>` : '';
  if (!perder && !nota && !tempo) return '';
  return `<section class="bloco g6-bloco">${perder}${nota}${tempo}</section>`;
}
export const acoesG6 = (getP, depois) => ({
  async g6perdeu(b) { const P = getP(); await S.api.rpc('orc_perdido', { p_pedido: P.id, p_tipo: b.dataset.v, p_obs: null }); await carregar('pedidos'); toast(`Orçamento perdido: ${nomeMotivo(b.dataset.v).toLowerCase()}`); await depois?.(); },
  g6nota() {
    const P = getP();
    janela({ titulo: 'Nota fiscal da prefeitura', corpo: `<p class="dica">Emitiu a nota no site da prefeitura? Anote o número aqui e ele sai no comprovante. Sem número, o comprovante continua avisando que não é nota fiscal.</p><label>Número da nota<input name="n" maxlength="30" value="${esc(P.nota_prefeitura || '')}" placeholder="Ex.: 2026/000123" autocomplete="off"></label>`,
      envia: async (f) => { if (!notaValida(f.n)) throw new Error('Escreva só o número da nota (letras, números, / . -).'); await S.api.rpc('nota_prefeitura', { p_pedido: P.id, p_numero: f.n || '' }); P.nota_prefeitura = String(f.n || '').trim() || null; toast(P.nota_prefeitura ? 'Número anotado' : 'Número tirado'); await depois?.(); } });
  },
});
export { notaTexto };

// ================================================================ no Hoje: concluídos sem receber, reajustes e renovações
const AV = { d: null, quando: 0, cobrou: '' };
export function cargaHoje() {
  if (S.ctx?.grava && (pode('financeiro') || pode('gestao')) && AV.cobrou !== hoje()) { AV.cobrou = hoje(); S.api.rpc('contratos_cobrar', { p_espaco: S.espaco }).catch(() => {}); }
  subirFilaG6().catch(() => {});
  if (Date.now() - AV.quando < 60000) return; AV.quando = Date.now();
  S.api.rpc('avisos_g6', { p_espaco: S.espaco }).then((d) => { AV.d = d; if (aqui('hoje') || location.hash === '' || location.hash === '#/') desenhar(true); }).catch(() => { AV.d = {}; });
}
export function avisosHoje() {
  const d = AV.d; if (!d) return '';
  const s = d.sem_receber, c = d.contratos;
  const a = s?.n ? `<section class="bloco urge"><h2>Concluídos sem receber <span>${brl(s.total)}</span></h2><ul class="curta">${s.lista.map((x) => `<li><span><a href="#/pedido/${x.id}">${x.numero} ${esc(x.titulo)}</a><small class="tarde">${esc(x.cliente || 'Sem cliente')} · falta ${brl(x.falta)} · entregue há ${plural(x.dias, 'dia', 'dias')}</small></span>${x.telefone ? `<button class="bt bt-mini" data-a="g6semRec" data-id="${x.id}">${ico('zap')}Cobrar</button>` : ''}</li>`).join('')}</ul><p class="dica">Entregues há mais de ${plural(s.dias, 'dia', 'dias')} sem pagamento registrado.${s.n > s.lista.length ? ` Mais ${s.n - s.lista.length} na lista de A receber.` : ''}</p></section>` : '';
  const b = c && (c.reajustes || c.renovar) ? `<section class="bloco"><h2>Contratos</h2><ul class="curta">${c.reajustes ? `<li><span>${plural(c.reajustes, 'reajuste', 'reajustes')} nos próximos 30 dias</span></li>` : ''}${c.renovar ? `<li><span>${plural(c.renovar, 'contrato vence', 'contratos vencem')} em até 30 dias</span></li>` : ''}</ul><a class="link" href="#/contratos-cobranca">Abrir a cobrança dos contratos</a></section>` : '';
  return a + b;
}
export const acoesHoje = {
  async g6semRec(b) { const y0 = AV.d.sem_receber.lista.find((y) => y.id === b.dataset.id), x = quemPaga(y0, y0.cliente_id); zap(x.telefone, msgSemReceber(x, emp())); },
};

// ================================================================ rotas, menus e demonstração
export const rotas = { 'contratos-cobranca': ['Cobrança dos contratos', 'contas', cobranca, 'fixos'], 'estoque-locais': ['Estoque por local', 'local', estoqueLocais, 'estoque'], 'meu-carro': ['Meu carro', 'local', meuCarro, 'estoque'], 'resultado-servicos': ['Resultado dos serviços', 'resultado', resultado, 'resultado'], funil: ['Funil de orçamentos', 'resultado', funil] };
export const menu = [['funil', 'Funil de orçamentos', 'resultado'], ['contratos-cobranca', 'Cobrança dos contratos', 'contas', 'fixos'], ['meu-carro', 'Meu carro', 'local', 'estoque'], ['resultado-servicos', 'Resultado dos serviços', 'resultado', 'resultado']];
export const vendas = { rotas: {}, menu: [['funil', 'Funil de orçamentos', 'resultado']] };
export const estoque = { rotas: {}, menu: [['estoque-locais', 'Estoque por local', 'local', 'estoque']] };
export const financeiro = { rotas: {}, menu: [['contratos-cobranca', 'Cobrança dos contratos', 'contas', 'fixos'], ['resultado-servicos', 'Resultado dos serviços', 'resultado', 'resultado']] };

// dados de exemplo (todos os ramos): carros dos técnicos com material, OS com horário de chegada e saída, orçamentos com resultados
// diferentes, reajuste e renovação de contrato, serviço entregue sem receber e nota da prefeitura anotada
export async function demo(api, { ESPACO, id, qtos, db }) {
  const H = hoje(), dono = id(9, 0), T1 = qtos > 3 ? id(9, 3) : id(9, Math.min(1, qtos - 1)), T2 = qtos > 4 ? id(9, 4) : null, est = dono;
  const como = async (uid, sql, a = []) => { await db.query("select set_config('app.uid', $1, false)", [uid]); try { return (await db.query(sql, a)).rows; } finally { await db.query("select set_config('app.uid', '', false)"); } };
  const parte = async (nome, f) => { try { await f(); } catch (e) { console.warn('Exemplo geral 6, %s:', nome, e.message); } };
  const [un] = (await db.query('select id from ans_unidades where espaco = $1 order by criado limit 1', [ESPACO])).rows.map((x) => x.id);
  const prods = (await db.query("select i.id, i.nome, i.preco, coalesce(s.qtd, 0) q from ans_itens i left join ans_saldos s on s.item_id = i.id and s.unidade_id = $2 where i.espaco = $1 and i.tipo = 'produto' and i.controla and i.ativo and coalesce(s.qtd, 0) >= 4 order by (select count(*) from ans_pedido_itens pi join ans_pedidos p on p.id = pi.pedido_id where pi.item_id = i.id and p.tipo = 'servico') desc, i.nome limit 4", [ESPACO, un])).rows;
  const servs = (await db.query("select id, nome, preco from ans_itens where espaco = $1 and tipo = 'servico' and ativo order by preco desc limit 3", [ESPACO])).rows;
  const clis = (await db.query('select id, nome from ans_clientes where espaco = $1 and ativo order by criado limit 8', [ESPACO])).rows;
  const em = (d, h) => new Date(`${maisDias(H, d)}T${h}:00`).toISOString();
  // carros: um por técnico, com parte do material
  await parte('carros', async () => {
    for (const [t, nome] of [[T1, 'Carro 1 (Fiorino)'], [T2, 'Carro 2 (Strada)']]) {
      if (!t) continue; const lc = await como(est, 'select ans_est_local_salvar($1, $2::jsonb) r', [ESPACO, JSON.stringify({ nome, usuario: t, unidade_id: un })]);
      const itens = prods.filter((p) => Number(p.q) >= 4).slice(0, 3).map((p) => ({ item_id: p.id, qtd: Math.max(1, Math.floor(Number(p.q) / 4)) }));
      const dd = (await db.query('select id, saldo from ans_dedet_lotes where espaco = $1 and ativo and coalesce(saldo, qtd) > 0 order by validade limit 2', [ESPACO]).catch(() => ({ rows: [] }))).rows.map((l) => ({ dd_lote_id: l.id, qtd: Math.max(1, Math.floor(Number(l.saldo) / 4)) }));
      if (itens.length || dd.length) await como(est, 'select ans_est_transferir($1, $2::jsonb)', [ESPACO, JSON.stringify({ local_id: lc[0].r, itens: [...itens, ...dd], obs: 'Material da semana' })]);
    }
  });
  // OS com horário de chegada e saída, nota da prefeitura e um serviço entregue sem receber
  await parte('serviços', async () => {
    if (!servs.length || clis.length < 3) return;
    const os = (await db.query("select id, numero, responsavel from ans_pedidos where espaco = $1 and etapa = 'concluido' and tipo = 'servico' order by concluido_em desc limit 6", [ESPACO])).rows;
    let i = 0; for (const p of os) { const d = -(1 + i * 3), h1 = `0${8 + (i % 2)}:${i % 2 ? '30' : '10'}`, min = [75, 50, 110, 40, 95, 65][i];
      await db.query('update ans_pedidos set chegou_em = $2, saiu_em = $3, inicio_em = coalesce(inicio_em, $2), fim_em = coalesce(fim_em, $3) where id = $1', [p.id, em(d, h1), new Date(new Date(em(d, h1)).getTime() + min * 60000).toISOString()]);
      if (i === 0) await como(dono, 'select ans_nota_prefeitura($1, $2)', [p.id, '2026/000' + (180 + i)]); i++; }
    const c = clis[3] || clis[0], s = servs[0], pr = prods[0]; // o produto sai do carro do Jonas
    const pid = (await como(dono, 'select ans_salvar_pedido($1, $2::jsonb) r', [ESPACO, JSON.stringify({ tipo: 'servico', etapa: 'fila', titulo: s.nome, cliente_id: c.id, responsavel: T1, unidade_id: un, itens: [{ item_id: s.id, descricao: s.nome, qtd: 1, preco: Number(s.preco) }, ...(pr ? [{ item_id: pr.id, descricao: pr.nome, qtd: 1, preco: Number(pr.preco) }] : [])], lista: [] })]))[0].r;
    await como(dono, 'select ans_receber($1, $2, null, $3)', [pid, Number(s.preco) + (pr ? Number(pr.preco) : 0), maisDias(H, -5)]);
    for (const e of ['fazendo', 'pronto', 'concluido']) await como(dono, 'select ans_mover_pedido($1, $2)', [pid, e]);
    await db.query("update ans_pedidos set concluido_em = now() - interval '12 days', chegou_em = now() - interval '12 days 2 hours', saiu_em = now() - interval '12 days 50 minutes' where id = $1", [pid]);
  });
  // orçamentos: aprovados, perdidos com motivo e sem resposta
  await parte('orçamentos', async () => {
    if (!servs.length || clis.length < 3) return;
    const mk = async (n, cli, s, qtd, dias) => { const id_ = (await como(dono, 'select ans_salvar_pedido($1, $2::jsonb) r', [ESPACO, JSON.stringify({ tipo: 'servico', etapa: 'orcamento', titulo: `${s.nome} (${n})`, cliente_id: cli.id, unidade_id: un, itens: [{ item_id: s.id, descricao: s.nome, qtd, preco: Number(s.preco) }], lista: [] })]))[0].r;
      await db.query("update ans_pedidos set orc_em = now() - make_interval(days => $2), criado = now() - make_interval(days => $2) where id = $1", [id_, dias]); return id_; };
    const L = [['aprovado', 0, 2, 40], ['aprovado', 1, 1, 25], ['preco', 2, 3, 20], ['outro_lugar', 4, 1, 14], ['aberto', 5, 2, 6], ['aberto', 6, 1, 4], ['aprovado', 7, 1, 9], ['desistiu', 1, 1, 30]];
    for (const [sit, ci, q, dias] of L) {
      const p = await mk(sit === 'aberto' ? 'orçamento' : 'orçamento enviado', clis[ci % clis.length], servs[ci % servs.length], q, dias);
      if (sit === 'aprovado') { await como(dono, 'select ans_mover_pedido($1, $2)', [p, 'fila']); await db.query("update ans_pedidos set orc_saida_em = orc_em + interval '2 days' where id = $1", [p]); }
      else if (sit !== 'aberto') await como(dono, 'select ans_orc_perdido($1, $2, null)', [p, sit]);
    }
  });
  // contrato: reajuste daqui a 12 dias (5%) e um contrato vencendo
  await parte('contratos', async () => {
    const ks = (await db.query("select id from ans_contratos where espaco = $1 and situacao = 'ativo' and valor > 0 order by numero limit 2", [ESPACO])).rows;
    if (ks[0]) await como(dono, 'select ans_contrato_reajuste($1, 5, $2, false)', [ks[0].id, maisDias(H, 12)]);
    if (ks[1]) { await db.query('update ans_contratos set reajuste_pct = 6.5, fim = $2 where id = $1', [ks[1].id, maisDias(H, 18)]); }
    await como(dono, 'select ans_contratos_cobrar($1)', [ESPACO]);
    const conta = (await db.query("select l.id from ans_lancamentos l where l.espaco = $1 and l.categoria = 'Contratos' and l.pago_em is null and l.vencimento < $2 order by l.vencimento limit 1", [ESPACO, H])).rows[0];
    if (conta) await como(qtos > 5 ? id(9, 5) : dono, "select ans_marcar_cobrado($1::jsonb, 'depois')", [JSON.stringify([conta.id])]);
  });
}
