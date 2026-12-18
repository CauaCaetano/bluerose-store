// Portal: depois de entrar, a pessoa vê o dia dela e escolhe a área. Só aparece o que o administrador liberou para a conta.
import { esc, ico, hoje, maisDias, diaDe, dataBR, horaBR, diaSemana, MESES, plural, brl, faz } from './util.js';
import { S, AREAS, PLANOS, por, pode, tem, caixaAberto, minhasAreas, unidades, avatar, nomePessoa, pessoa, funcaoDe, lerPlano } from './ponte.js';
import { trocaUnidade, desenhar } from './app.js';
import { concluir } from './t-tarefas.js';
import { acabando } from './avisos.js';
import { proximoPlano, GANHA } from './planos.js';

const un = (p) => !p.unidade_id || p.unidade_id === S.unidade, dia = (p) => diaDe(p.agendado) || p.prazo, vivo = (p) => ['fila', 'fazendo', 'pronto'].includes(p.etapa), soma = (l, c = 'valor') => l.reduce((a, x) => a + Number(x[c]), 0);
const P = () => S.D.pedidos.filter(un);
// cada área mostra os próprios números, na unidade escolhida: [número, texto, é urgente?, endereço]
const DENTRO = {
  vendas() { const h = hoje(), l = P(), v = l.filter((p) => p.etapa === 'concluido' && diaDe(p.concluido_em) === h), o = l.filter((p) => p.etapa === 'orcamento' && !p.trava), t = pode('gestao') ? S.D.pedidos.filter((p) => p.trava && p.etapa !== 'cancelado').length : 0; return [[brl(soma(v, 'total')), 'entregue hoje'], [o.length, o.length === 1 ? 'orçamento sem resposta' : 'orçamentos sem resposta', 0, 'pedidos'], t ? [t, t === 1 ? 'desconto para liberar' : 'descontos para liberar', 1, 'hoje'] : [l.filter((p) => p.etapa === 'pronto').length, 'prontos para entregar', 0, 'pedidos']]; },
  servicos() { const h = hoje(), l = P().filter(vivo), a = l.filter((p) => p.etapa !== 'pronto' && dia(p) && dia(p) < h).length; return [[l.filter((p) => dia(p) === h).length, 'para hoje', 0, 'hoje'], [l.filter((p) => p.etapa === 'fazendo').length, 'em andamento', 0, 'pedidos'], [a, a === 1 ? 'atrasado' : 'atrasados', a > 0, 'hoje']]; },
  estoque() { const n = S.D.itens.filter((i) => i.ativo && i.tipo === 'produto').length; if (!tem('estoque')) return [[S.D.itens.filter((i) => i.ativo).length, 'itens cadastrados', 0, 'itens']]; const a = acabando().length; return [[n, n === 1 ? 'produto cadastrado' : 'produtos cadastrados', 0, 'itens'], [a, 'acabando', a > 0, 'itens?f=acabando']]; },
  financeiro() { const h = hoje(), l = S.D.lancamentos.filter((x) => !x.pago_em && un(x)), p = l.filter((x) => x.tipo === 'saida' && x.vencimento <= maisDias(h, 7)), r = l.filter((x) => x.tipo === 'entrada' && x.vencimento < h), cx = caixaAberto(); return [...(tem('financeiro') ? [[brl(soma(p)), 'para pagar em 7 dias', p.some((x) => x.vencimento < h), 'contas?aba=pagar']] : []), [brl(soma(r)), 'vencido para receber', r.length > 0, tem('financeiro') ? 'contas?aba=receber' : 'caixa'], [cx ? `Aberto ${horaBR(cx.aberto_em)}` : 'Fechado', 'caixa', 0, 'caixa']]; },
  admin: () => [[`${S.ctx.equipe.length + (S.ctx.convites?.length || 0)} de ${S.ctx.limite}`, 'contas usadas', 0, 'ajustes?aba=equipe'], [unidades().length, unidades().length === 1 ? 'unidade' : 'unidades', 0, 'ajustes?aba=unidades']],
};
const bloco = (k) => { const [nome, icone, dentro] = AREAS[k];
  return `<li class="${k === 'admin' ? 'adm' : ''}"><a class="entra" href="#/entrar/${k}">${ico(icone)}<span class="onde"><b>${nome}</b><small>${dentro}</small></span>${ico('seta')}</a><ul class="nums">${DENTRO[k]().map(([n, t, u, h]) => { const c = `<b>${n}</b><span>${t}</span>`; return `<li class="${u ? 'urge' : ''}">${h ? `<a href="#/entrar/${k}?ir=${encodeURIComponent(h)}">${c}</a>` : `<div>${c}</div>`}</li>`; }).join('')}</ul></li>`; };

// movimento dos últimos 7 dias: pedidos entregues por dia. Só para quem cuida do dinheiro ou da gestão.
function semana() {
  const h = hoje(), ds = [...Array(7)].map((_, i) => maisDias(h, i - 6)), v = ds.map((d) => soma(P().filter((p) => p.etapa === 'concluido' && diaDe(p.concluido_em) === d), 'total')), m = Math.max(...v), t = v.reduce((a, b) => a + b, 0);
  return `<section class="bloco-p"><h2>Entregue nos últimos 7 dias <span>${brl(t)}</span></h2>${t ? `<ol class="semana-b">${ds.map((d, i) => `<li class="${d === h ? 'hj' : ''}"><b>${v[i] ? Math.round(v[i]).toLocaleString('pt-BR') : ''}</b><i style="height:${v[i] ? Math.max(4, Math.round((v[i] / m) * 92)) : 2}px"></i><span>${diaSemana(d).slice(0, 3)}</span><span class="so-leitor">${dataBR(d)}: ${brl(v[i])}</span></li>`).join('')}</ol><p class="dica">Valores em reais, por dia de entrega.</p>` : '<p class="nada">Nenhum pedido entregue nesta semana.</p>'}</section>`;
}
function meuDia() {
  const h = hoje(), eu = S.ctx.eu, tec = S.ctx.cargo === 'tecnico', a = (k) => (S.ctx.areas || []).includes(k); let l = a('servicos') || a('vendas') ? P().filter((p) => vivo(p) && p.agendado && diaDe(p.agendado) === h).sort((x, y) => x.agendado.localeCompare(y.agendado)) : []; const meus = l.filter((p) => p.responsavel === eu); if (tec || meus.length) l = meus;
  const t = S.D.tarefas.filter((x) => !x.feita_em && x.prazo <= h && (x.para === eu || !x.para)), vem = !l.length && (a('servicos') || a('vendas')) ? P().filter((p) => vivo(p) && p.agendado && diaDe(p.agendado) > h && (!tec || p.responsavel === eu)).sort((x, y) => x.agendado.localeCompare(y.agendado)).slice(0, 3) : [];
  const lin = (p, d) => `<li><time>${d ? `${dataBR(p.agendado).slice(0, 5)} ` : ''}${horaBR(p.agendado)}</time><span><a href="#/pedido/${p.id}">${esc(p.titulo)}</a><small>${esc([por('clientes', p.cliente_id)?.nome, p.responsavel !== eu && p.responsavel ? nomePessoa(p.responsavel) : ''].filter(Boolean).join(', '))}</small></span>${p.etapa === 'fazendo' ? '<span class="etq e-fazendo">Fazendo</span>' : ''}</li>`;
  return `<section class="bloco-p"><h2>${meus.length || tec ? 'O seu dia' : 'O dia da equipe'}</h2>${l.length ? `<ul class="agenda-p">${l.slice(0, 6).map((p) => lin(p)).join('')}</ul>${l.length > 6 ? `<a class="link" href="#/hoje">Mais ${l.length - 6}</a>` : ''}` : a('servicos') || a('vendas') ? `<p class="nada">Nada com hora marcada para hoje.</p>${vem.length ? `<h3>Próximos</h3><ul class="agenda-p">${vem.map((p) => lin(p, 1)).join('')}</ul>` : ''}` : ''}
    <h3>Tarefas${t.length ? ` (${t.length})` : ''}</h3><ul class="tarefas">${t.slice(0, 5).map((x) => `<li>${S.ctx.grava ? `<button class="marca-ok" data-a="conclui" data-id="${x.id}" aria-label="Concluir: ${esc(x.titulo)}">${ico('ok')}</button>` : ''}<span>${esc(x.titulo)}${x.prazo < h ? `<small class="tarde">desde ${dataBR(x.prazo).slice(0, 5)}</small>` : ''}</span></li>`).join('') || '<li class="nada">Nenhuma tarefa para hoje.</li>'}</ul>${t.length > 5 ? '<a class="link" href="#/tarefas">Ver todas</a>' : ''}</section>`;
}
function recados() {
  const vistos = S.recados.filter((n) => n.pedido_id && por('pedidos', n.pedido_id)).slice(0, 6); if (!vistos.length) return '';
  return `<section class="bloco-p"><h2>O que aconteceu</h2><ul class="feed">${vistos.map((n) => { const p = por('pedidos', n.pedido_id); return `<li>${avatar(n.criado_por, 'mini')}<span><b>${esc(n.criado_por ? nomePessoa(n.criado_por) : 'Cliente')}</b> ${n.tipo === 'nota' ? `escreveu: “${esc(n.texto.slice(0, 90))}”` : esc(n.texto[0].toLowerCase() + n.texto.slice(1))}<small><a href="#/pedido/${p.id}">Pedido ${p.numero}, ${esc(p.titulo)}</a>, ${faz(n.criado)}</small></span></li>`; }).join('')}</ul></section>`;
}
// só administrador: o plano de agora e o que o próximo acrescenta
function plano() {
  const p = PLANOS[S.ctx.plano], usa = S.ctx.equipe.length + (S.ctx.convites?.length || 0), x = proximoPlano(), a = S.plano || {}, pagamento = a.status === 'teste' && a.teste_ate ? `Teste grátis até ${dataBR(a.teste_ate)}` : a.status === 'cancelada' ? `Cancelado${a.pago_ate ? `, vale até ${dataBR(a.pago_ate)}` : ''}` : a.proxima ? `Próxima cobrança em ${dataBR(a.proxima)}${a.valor ? `, ${brl(a.valor)}` : ''}` : a.pago_ate ? `Pago até ${dataBR(a.pago_ate)}` : '';
  return `<section class="bloco-p plano-p"><h2>Plano da empresa</h2><p class="nome-plano"><b>${p.nome}</b><span>${a.anual ? `R$ ${p.anual.toLocaleString('pt-BR')} por ano` : `R$ ${p.mensal} por mês`}</span></p><label class="uso">${usa} de ${S.ctx.limite} contas usadas<progress max="${S.ctx.limite}" value="${Math.min(usa, S.ctx.limite)}"></progress></label>${pagamento ? `<p class="dica">${pagamento}</p>` : ''}
    ${x ? `<h3>O que o ${PLANOS[x].nome} acrescenta</h3><ul class="ganha">${GANHA[x].slice(0, 4).map((t) => `<li>${ico('mais')}${t}</li>`).join('')}</ul><a class="bt bt-cheio" href="#/entrar/admin?ir=${encodeURIComponent('ajustes?aba=plano')}">Comparar os planos</a>` : '<p class="dica">É o plano mais completo: tudo está liberado.</p><a class="link" href="#/entrar/admin?ir=ajustes%3Faba%3Dplano">Ver o plano</a>'}</section>`;
}

export default {
  entra() { if (pode('admin') && !S.plano) lerPlano().then(() => { if (document.body.classList.contains('portal')) desenhar(true); }).catch(() => {}); },
  render() {
    const us = unidades(), l = minhasAreas(), d = new Date(), eu = pessoa(S.ctx.eu) || { nome: '' }, h = d.getHours(), num = pode('gestao') || pode('financeiro');
    return `<header class="ola">${avatar(S.ctx.eu, 'grande')}<div><h1>${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, ${esc(eu.nome.split(' ')[0])}</h1><p>${esc(funcaoDe(S.ctx.eu))}, ${diaSemana(hoje())}, ${d.getDate()} de ${MESES[d.getMonth()]}.</p></div>${us.length > 1 ? `<div class="unids" role="group" aria-label="Unidade"><span>Unidade</span>${us.map((u) => `<button data-a="unidade" data-id="${u.id}" aria-pressed="${u.id === S.unidade}">${u.id === S.unidade ? ico('ok') : ''}${esc(u.nome)}</button>`).join('')}</div>` : ''}</header>
    <div class="portal-g"><div><h2 class="tit">Onde você quer entrar?</h2><ul class="areas">${l.map(bloco).join('')}</ul>${l.length ? '' : '<p class="vazio">Nenhuma área foi liberada para a sua conta. Fale com o administrador.</p>'}${pode('admin') ? '' : `<p class="dica">${plural(l.length, 'área liberada', 'áreas liberadas')} para a sua conta. Para abrir outra, fale com o administrador.</p>`}<div class="dois-p">${num ? semana() : ''}${recados()}</div></div><aside>${meuDia()}${pode('admin') ? plano() : ''}</aside></div>`;
  },
  acoes: { unidade(b) { trocaUnidade(b.dataset.id); }, conclui: (b) => concluir(b.dataset.id) },
};
