// Hoje: a primeira tela do dia. O que está atrasado, o que tem hora, o que espera alguém.
import { esc, ico, brl, hoje, maisDias, diaDe, horaBR, dataCurta, diaSemana, MESES, janela, plural, zap, num } from './util.js';
import { S, por, pode, tem, nomePessoa, saldo, caixaAberto, falta, ETAPAS, cobranca, avatar } from './ponte.js';
import { feito } from './app.js'; import { marcaRapido, digitaMarca, marcaFrase, sobrouHoje, ouve } from './rapido.js'; import { colaZap } from './conversa.js';
import { editarTarefa, concluir } from './t-tarefas.js';
import { falar, mensagens, alvo } from './ponte.js';
import { aniversarios } from './avisos.js';
import { chegando } from './t-compras.js';
import { parados, parado, gerarVisitas } from './novo-servicos.js';
import { hoje7 } from './dedetizacao7.js';
import { hoje6 } from './dedetizacao6.js'; // dedetização 6: EPI do dia e avisos do aplicador
import { hoje9 } from './dedetizacao9.js'; import { hoje10D } from './dedetizacao10.js'; import { hoje8 } from './dedetizacao8.js'; // dedetização 8: lotes vencendo e EPI de quem foi junto
import { blocoLevar, acoesLevar } from './trazer-certificado.js'; import { hoje10, acoes10 } from './geral10.js'; import { avisosHoje, cargaHoje, acoesHoje } from './geral6.js'; // geral 6: concluídos sem receber, reajustes e renovações de contrato

let meu = null;
const VIVO = ['fila', 'fazendo', 'pronto'];
const tarefaLin = (t) => `<li class="${t.prazo < hoje() ? 'tarde' : ''}"><button class="marca-ok" data-a="conclui" data-id="${t.id}" aria-label="Concluir: ${esc(t.titulo)}">${ico('ok')}</button><span><a class="lisa" href="#/tarefas">${esc(t.titulo)}</a><small>${t.para ? esc(nomePessoa(t.para)) : 'Qualquer pessoa'}${t.prazo < hoje() ? `, desde ${dataCurta(t.prazo)}` : ''}</small></span></li>`;
const PROX = { fila: ['fazendo', 'Começar'], fazendo: ['pronto', 'Terminar'] };
// uma linha da lista: quando, o que é, quem faz, situação, valor e o próximo passo
function linha(p, quando, { cls = '', det, acao, valor, situ } = {}) {
  const c = por('clientes', p.cliente_id), x = PROX[p.etapa];
  return `<tr class="e-${p.etapa}"><td class="n">${p.numero}</td><td class="qd ${cls}">${quando}</td><td class="oq"><a href="#/pedido/${p.id}">${esc(p.titulo)}</a><small>${det ?? esc([c?.nome || 'Sem cliente', p.endereco].filter(Boolean).join(', '))}</small></td><td class="qm">${p.responsavel ? esc(nomePessoa(p.responsavel)) : ''}</td><td>${situ || `<span class="etq e-${p.etapa}">${ETAPAS[p.etapa]}</span>`}</td><td class="d">${valor ?? brl(p.total)}</td><td class="ac">${acao ?? (x && pode('mover') ? `<button class="bt bt-mini" data-a="move" data-id="${p.id}" data-e="${x[0]}">${x[1]}</button>` : '')}</td></tr>`;
}
const grupo = (t, l, cls = '') => (l.length ? `<tbody class="${cls}"><tr class="gr"><th colspan="7" scope="rowgroup">${t} <span>${l.length}</span></th></tr>${l.join('')}</tbody>` : '');
// régua do dia: uma faixa por pessoa. O bloco começa na hora marcada e tem o tamanho da duração.
export function regua(hora, d, dia = hoje()) {
  const h = (x) => { const y = new Date(x); return y.getHours() + y.getMinutes() / 60; }; const ini = Math.min(8, ...hora.map((p) => Math.floor(h(p.agendado)))), fim = Math.min(24, Math.max(18, ...hora.map((p) => Math.ceil(h(p.agendado) + Math.max(1, (p.duracao || 60) / 60)))));
  const pc = (x) => `${(((x - ini) / (fim - ini)) * 100).toFixed(2)}%`, gente = S.ctx.equipe.filter((g) => hora.some((p) => p.responsavel === g.id)).map((g) => [g.id, g.nome]); if (hora.some((p) => !p.responsavel)) gente.push([null, 'Sem responsável']);
  const ag = dia === hoje() ? h(d) : -1, n = fim - ini;
  const faixas = gente.map(([id, nome]) => { const l = hora.filter((p) => (p.responsavel || null) === id).sort((x, y) => (x.agendado < y.agendado ? -1 : 1)), niveis = []; const b = l.map((p) => { const a = h(p.agendado); let k = niveis.findIndex((f) => f <= a); if (k < 0) k = niveis.push(0) - 1; const f = Math.min(a + Math.max(1, (p.duracao || 60) / 60), Math.max(fim, a + 1)); niveis[k] = f; return `<a class="blc e-${p.etapa}" href="#/pedido/${p.id}" style="left:${pc(a)};width:${pc(ini + f - a)};top:${k * 46 + 5}px"><i>${horaBR(p.agendado)} às ${horaBR(new Date(new Date(p.agendado).getTime() + (p.duracao || 60) * 60000).toISOString())}</i><b>${esc(p.titulo)}</b><small>${esc(por('clientes', p.cliente_id)?.nome || ETAPAS[p.etapa])}</small></a>`; }).join(''); return `<li><b class="com-av">${id ? avatar(id, 'mini') : ''}${esc(nome)}</b><div style="height:${Math.max(1, niveis.length) * 46 + 4}px">${b}</div></li>`; }).join('');
  return `<section class="regua" aria-label="Agenda do dia por pessoa" style="--n:${n}"><div class="escala"><b>Equipe</b><div>${[...Array(n)].map((_, i) => `<span>${String(ini + i).padStart(2, '0')}:00</span>`).join('')}${ag >= ini && ag <= fim ? `<time style="left:${pc(ag)}">${horaBR(d.toISOString())}</time>` : ''}</div></div><ul>${faixas}${ag >= ini && ag <= fim ? `<li class="agora" aria-hidden="true"><i style="left:${pc(ag)}"></i></li>` : ''}</ul></section>`;
}

export default {
  render() {
    const h = hoje(), eu = S.ctx.eu, d = new Date(); if (meu === null) meu = S.ctx.cargo === 'tecnico';
    const P = S.D.pedidos.filter((p) => (!p.unidade_id || p.unidade_id === S.unidade) && (!meu || p.responsavel === eu));
    const vivos = P.filter((p) => VIVO.includes(p.etapa)); const dia = (p) => diaDe(p.agendado) || p.prazo;
    const tarde = vivos.filter((p) => p.etapa !== 'pronto' && dia(p) && dia(p) < h).sort((a, b) => dia(a).localeCompare(dia(b)));
    const hora = vivos.filter((p) => p.agendado && diaDe(p.agendado) === h).sort((a, b) => a.agendado.localeCompare(b.agendado)); const ate = vivos.filter((p) => !p.agendado && p.prazo === h && p.etapa !== 'pronto');
    const pronto = vivos.filter((p) => p.etapa === 'pronto' && !hora.includes(p)); const solto = vivos.filter((p) => !dia(p) && p.etapa !== 'pronto');
    const resp = P.filter((p) => p.etapa === 'orcamento' && !p.trava).sort((a, b) => (a.criado < b.criado ? -1 : 1)); const trava = pode('gestao') ? S.D.pedidos.filter((p) => p.trava && p.etapa !== 'cancelado') : [];
    const tar = S.D.tarefas.filter((t) => !t.feita_em && t.prazo <= h && (!meu || t.para === eu || !t.para)); const cx = caixaAberto();
    const serv = S.area === 'servicos'; const cob = serv ? [] : S.D.lancamentos.filter((l) => l.tipo === 'entrada' && !l.pago_em && l.vencimento <= h && (!l.unidade_id || l.unidade_id === S.unidade)), pag = tem('financeiro') && !serv ? S.D.lancamentos.filter((l) => l.tipo === 'saida' && !l.pago_em && l.vencimento <= maisDias(h, 3)) : [];
    const acab = tem('estoque') && pode('vender') && !serv ? S.D.itens.filter((i) => i.ativo && i.tipo === 'produto' && i.controla && Number(i.minimo) > 0 && saldo(i.id) <= Number(i.minimo)) : [];
    const gente = pode('vender') && !meu ? S.D.clientes.filter((c) => c.ativo && c.retorno && c.retorno <= h) : [], rev = pode('vender') && !meu ? S.D.equipamentos.filter((x) => x.proxima && x.proxima <= maisDias(h, 7)) : [], niver = pode('vender') && !meu ? aniversarios() : [], vem = tem('estoque') && pode('estoque') && !serv ? chegando().filter((c) => c.previsto && c.previsto <= maisDias(h, 2)) : [], fora = S.D.ausencias.filter((x) => x.de <= h && x.ate >= h), cli = (id) => por('clientes', id);
    const bl = (t, n, l, pe = '') => (n ? `<section class="bloco"><h2>${t} <span>${n}</span></h2><ul class="curta">${l.join('')}</ul>${pe}</section>` : ''), zp = (a, id, nome, c) => (c?.telefone ? `<button class="bt bt-mini" data-a="${a}" data-id="${id}">${ico('zap')}${nome}</button>` : '');
    const parou = parados(vivos.concat(P.filter((p) => p.etapa === 'orcamento')));
    const novo = !S.D.itens.length || !S.D.clientes.length || !S.D.pedidos.length;
    const soma = (l) => l.reduce((a, x) => a + Number(x.valor), 0);
    const g10 = hoje10(); // geral 10: com o resumo do dia, Cobrar e Falar com clientes não se repetem
    return `<header class="cab"><div><h1>Hoje, ${diaSemana(h)}, ${d.getDate()} de ${MESES[d.getMonth()]}</h1><p>${hora.length || ate.length || tarde.length ? [tarde.length && plural(tarde.length, 'atrasado', 'atrasados'), hora.length && `${hora.length} com hora marcada`, ate.length && `${ate.length} para entregar hoje`].filter(Boolean).join(', ') : 'Nada marcado para hoje.'}${fora.length ? ` Fora hoje: ${fora.map((x) => `${esc(nomePessoa(x.usuario))} (${esc(x.motivo.toLowerCase())})`).join(', ')}.` : ''}</p></div>
      <div class="cab-dir">${S.ctx.cargo === 'tecnico' ? '' : `<div class="troca" role="group" aria-label="De quem"><button data-a="todos" aria-pressed="${!meu}">Equipe toda</button><button data-a="meus" aria-pressed="${meu}">Só o meu</button></div>`}${pode('receber') ? (cx ? `<a class="bt" href="#/caixa">Caixa aberto às ${horaBR(cx.aberto_em)}</a>` : `<a class="bt bt-aviso" href="#/caixa">Abrir o caixa</a>`) : ''}</div></header>
    ${novo && pode('gestao') ? `<section class="comeco"><h2>Para começar</h2><ol>${[[S.D.itens.length, '#/itens', 'Cadastre o que você vende', 'Um por um ou importando a sua planilha.'], [S.D.clientes.length, '#/clientes', 'Cadastre ou importe os clientes', 'Também dá para cadastrar na hora do pedido.'], [S.D.pedidos.length, '#/pedido/novo', 'Faça o primeiro pedido', 'Mande o orçamento pelo WhatsApp e o cliente aprova no link.'], [S.ctx.equipe.length > 1, '#/ajustes?aba=equipe', 'Crie as contas da equipe', 'Cada pessoa entra só na área que você liberar.']].map(([ok, l, t, s]) => `<li class="${ok ? 'feito' : ''}"><a href="${l}"><b>${t}</b><small>${s}</small></a></li>`).join('')}</ol></section>` : ''}
    ${blocoLevar()}${sobrouHoje()}${marcaRapido()}${g10}<div class="dia"><div>${hora.length ? regua(hora, d) : ''}
      ${trava.length || tarde.length || hora.length || ate.length || pronto.length || solto.length || (resp.length && pode('vender') && !serv) ? `<section class="afazer"><table class="lista"><caption class="so-leitor">O que fazer</caption><thead><tr><th>Nº</th><th>Quando</th><th>Pedido</th><th>Quem faz</th><th>Situação</th><th class="d">Valor</th><th><span class="so-leitor">Próximo passo</span></th></tr></thead>
      ${grupo('Esperando a sua liberação', trava.map((p) => linha(p, dataCurta(p.criado), { det: `Desconto de ${brl(p.desconto)}, pedido por ${esc(nomePessoa(p.criado_por))}${S.D.unidades.length > 1 ? `, ${esc(por('unidades', p.unidade_id)?.nome || '')}` : ''}`, situ: '<span class="etq e-cancelado">Parado</span>', acao: `<button class="bt bt-mini" data-a="libera" data-id="${p.id}">Liberar</button>` })), 'urge')}
      ${grupo('Atrasados', tarde.map((p) => linha(p, `<time>${dataCurta(dia(p))}</time>`, { cls: 'tarde' })), 'urge')}
      ${grupo('Com hora marcada', hora.map((p) => linha(p, `<time>${horaBR(p.agendado)}</time>`)))}
      ${grupo('Entregar até hoje', ate.map((p) => linha(p, 'até hoje')))}${grupo('Prontos, falta entregar', pronto.map((p) => linha(p, dia(p) ? dataCurta(dia(p)) : '', { valor: falta(p) > 0 && pode('receber') ? `<span class="deve">falta ${brl(falta(p))}</span>` : undefined })))}${grupo('Sem data', solto.map((p) => linha(p, '')))}
      ${pode('vender') && !serv ? grupo('Orçamentos sem resposta', resp.slice(0, 8).map((p) => linha(p, p.resposta === 'recusado' ? 'recusado' : p.validade < h ? 'venceu ' + dataCurta(p.validade) : 'até ' + dataCurta(p.validade), { acao: !p.resposta && cli(p.cliente_id)?.telefone ? `<button class="bt bt-mini" data-a="resposta" data-id="${p.id}">${ico('zap')}Cobrar resposta</button>` : '' }))) : ''}</table></section>` : ''}
      ${!tarde.length && !hora.length && !ate.length && !pronto.length && !solto.length && !novo ? `<p class="vazio">Nenhum serviço aberto${meu ? ' no seu nome' : ''}.${pode('vender') ? ' <a href="#/pedido/novo">Criar um pedido</a>' : ''}</p>` : ''}
    </div><aside>
      ${hoje7()}${hoje8()}${hoje9()}${hoje10D()}${hoje6()}${avisosHoje()}
      <section class="bloco"><h2>Tarefas <span>${tar.length}</span></h2><ul class="tarefas">${tar.map(tarefaLin).join('') || '<li class="nada">Tudo feito por hoje.</li>'}</ul>${S.ctx.grava ? `<button class="link" data-a="tarefa">${ico('mais')}Nova tarefa</button>` : ''} <a class="link" href="#/tarefas">Ver todas</a></section>
      ${bl('Parados além do prazo', parou.length, parou.slice(0, 6).map((p) => `<li><span><a href="#/pedido/${p.id}">${p.numero} ${esc(p.titulo)}</a><small class="tarde">${plural(parado(p).d, 'dia', 'dias')} em ${ETAPAS[p.etapa].toLowerCase()}, o combinado é ${parado(p).lim}</small></span></li>`), parou.length > 6 || S.area === 'servicos' ? '<a class="link" href="#/prazos">Ver todos</a>' : '')}
      ${bl('Falar com clientes', g10 ? 0 : gente.length, gente.slice(0, 6).map((c) => `<li><span><a href="#/cliente/${c.id}">${esc(c.nome)}</a><small class="${c.retorno < h ? 'tarde' : ''}">${esc(c.retorno_nota || 'Retorno combinado')}, ${c.retorno < h ? `desde ${dataCurta(c.retorno)}` : 'hoje'}</small></span>${zp('fala', c.id, 'Falar', c)}</li>`), gente.length > 6 ? '<a class="link" href="#/clientes?f=falar">Ver todos</a>' : '')}
      ${bl('Revisões chegando', rev.length, rev.slice(0, 6).map((x) => `<li><span><a href="#/cliente/${x.cliente_id}">${esc(cli(x.cliente_id)?.nome || '')}</a><small class="${x.proxima < h ? 'tarde' : ''}">${esc(x.nome)}, ${x.proxima < h ? 'venceu' : 'vence'} ${dataCurta(x.proxima)}</small></span>${zp('revisa', x.id, 'Lembrar', cli(x.cliente_id))}</li>`), rev.length > 6 ? '<a class="link" href="#/clientes?f=revisao">Ver todas</a>' : '')}
      ${bl('Aniversários', niver.length, niver.slice(0, 6).map((c) => `<li><span><a href="#/cliente/${c.id}">${esc(c.nome)}</a><small>hoje</small></span>${zp('niver', c.id, 'Dar parabéns', c)}</li>`))}
      ${bl('Compras chegando', vem.length, vem.slice(0, 5).map((c) => `<li><span>${esc(c.fornecedor || 'Sem fornecedor')}<small class="${c.previsto < h ? 'tarde' : ''}">pedido ${c.numero}, ${c.previsto < h ? 'era para' : 'previsto para'} ${dataCurta(c.previsto)}</small></span><a class="bt bt-mini" href="#/entrada?compra=${c.id}">Chegou</a></li>`), '<a class="link" href="#/compras">Ver pedidos de compra</a>')}
      ${cob.length && !g10 ? `<section class="bloco"><h2>Cobrar <span>${brl(soma(cob))}</span></h2><ul class="curta">${cob.slice(0, 6).map((l) => `<li><span>${esc(por('clientes', l.cliente_id)?.nome || l.descricao)}<small>${brl(l.valor)}, venceu ${dataCurta(l.vencimento)}</small></span>${por('clientes', l.cliente_id)?.telefone ? `<button class="bt bt-mini" data-a="cobra" data-id="${l.id}">${ico('zap')}Cobrar</button>` : ''}</li>`).join('')}</ul>${tem('financeiro') ? '<a class="link" href="#/contas">Ver todas as contas</a>' : ''}</section>` : ''}
      ${pag.length ? `<section class="bloco"><h2>Pagar em breve <span>${brl(soma(pag))}</span></h2><ul class="curta">${pag.slice(0, 5).map((l) => `<li><span>${esc(l.descricao)}<small class="${l.vencimento < h ? 'tarde' : ''}">${brl(l.valor)}, ${l.vencimento < h ? 'venceu' : 'vence'} ${dataCurta(l.vencimento)}</small></span></li>`).join('')}</ul><a class="link" href="#/contas?aba=pagar">Abrir contas a pagar</a></section>` : ''}
      ${acab.length ? `<section class="bloco"><h2>Estoque acabando <span>${acab.length}</span></h2><ul class="curta">${acab.slice(0, 6).map((i) => `<li><span>${esc(i.nome)}<small>tem ${saldo(i.id)} ${esc(i.unidade)}, mínimo ${Number(i.minimo)}</small></span></li>`).join('')}</ul><a class="link" href="#/itens?f=acabando">Ver lista de compra</a></section>` : ''}
    </aside></div>`;
  },
  depois() { gerarVisitas(); cargaHoje(); },
  digita: digitaMarca, envia: { marca: marcaFrase },
  acoes: {
    ...acoesHoje, ...acoesLevar, ...acoes10, ouve, colaZap,
    todos() { meu = false; return feito(); }, meus() { meu = true; return feito(); },
    async move(b) { await S.api.rpc('mover_pedido', { p_pedido: b.dataset.id, p_etapa: b.dataset.e }); await feito(`Pedido em “${ETAPAS[b.dataset.e]}”`, 'pedidos'); },
    async libera(b) { await S.api.rpc('liberar', { p_pedido: b.dataset.id }); await feito('Desconto liberado', 'pedidos'); },
    conclui: (b) => concluir(b.dataset.id),
    cobra(b) { const l = por('lancamentos', b.dataset.id); cobranca(l); },
    tarefa() { editarTarefa(); },
    resposta(b) { const p = por('pedidos', b.dataset.id); zap(alvo(por('clientes', p.cliente_id), 'resposta').telefone, mensagens(p).resposta); },
    revisa(b) { const x = por('equipamentos', b.dataset.id); falar(por('clientes', x.cliente_id), 'revisao', { servico: x.nome }); }, niver(b) { falar(por('clientes', b.dataset.id), 'niver'); },
    fala(b) { const c = por('clientes', b.dataset.id); falar(c, 'retorno'); janela({ titulo: `Falou com ${c.nome}?`, botao: 'Salvar', corpo: `<label>O que ficou combinado<input name="n" maxlength="200" placeholder="Opcional"></label><label>Falar de novo em<input type="date" name="q" min="${hoje()}"></label><p class="dica">Sem data, o cliente sai desta lista.</p>`, async envia(d) { if (d.n.trim()) await S.api.inserir('notas', { cliente_id: c.id, texto: d.n.trim() }); await S.api.alterar('clientes', c.id, { retorno: d.q || null, retorno_nota: d.q ? d.n.trim() || c.retorno_nota : null }); await feito(d.q ? `Voltar a falar em ${dataCurta(d.q)}` : 'Contato feito', 'clientes'); } }); },
  },
};
