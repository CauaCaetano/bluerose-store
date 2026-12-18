// O que pede atenção agora, só do que a conta da pessoa enxerga. Serve o sino e o portal.
import { hoje, diaDe, plural, brl, faz } from './util.js';
import { S, por, pode, tem, saldo, nomePessoa, unidades } from './dados.js';

const chave = () => `anshar-vistos:${S.espaco}:${S.ctx.eu}`; let vistos = null, dono = null;
const ler = () => { if (dono !== chave()) { dono = chave(); try { vistos = new Set(JSON.parse(localStorage.getItem(dono) || '[]')); } catch { vistos = new Set(); } } return vistos; };
const meuUn = new Set(); const un = (x) => !x.unidade_id || meuUn.has(x.unidade_id);
export const acabando = (u = S.unidade) => S.D.itens.filter((i) => i.ativo && i.tipo === 'produto' && i.controla && Number(i.minimo) > 0 && saldo(i.id, u) <= Number(i.minimo));
export const aniversarios = (d = hoje()) => S.D.clientes.filter((c) => c.ativo && c.aniversario && c.aniversario.slice(5) === d.slice(5));
export function avisos() {
  if (!S.D.pedidos) return []; meuUn.clear(); unidades().forEach((u) => meuUn.add(u.id)); const h = hoje(), eu = S.ctx.eu, l = [], a = (k) => (S.ctx.areas || []).includes(k), tec = S.ctx.cargo === 'tecnico', P = S.D.pedidos.filter(un), corte = new Date(Date.now() - 3 * 864e5).toISOString();
  const poe = (k, t, d, href, urge) => l.push({ k, t, d, href, urge }); const dia = (p) => diaDe(p.agendado) || p.prazo;
  if (pode('gestao')) P.filter((p) => p.trava && p.etapa !== 'cancelado').forEach((p) => poe('trava' + p.id, `Desconto de ${brl(p.desconto)} para liberar`, `Pedido ${p.numero}, ${p.titulo}`, '#/pedido/' + p.id, 1));
  if (pode('vender')) P.filter((p) => p.resposta && p.resposta_em > corte).forEach((p) => poe(p.resposta + p.id, `${p.resposta_nome || 'O cliente'} ${p.resposta === 'aceito' ? 'aprovou' : 'recusou'} o orçamento`, `Pedido ${p.numero}, ${p.titulo}`, '#/pedido/' + p.id, p.resposta !== 'aceito'));
  S.recados.filter((n) => n.tipo === 'nota' && n.pedido_id && n.criado_por !== eu && n.criado > corte).forEach((n) => { const p = por('pedidos', n.pedido_id); if (p && (p.responsavel === eu || p.criado_por === eu || (pode('gestao') && a('servicos')))) poe('nota' + n.id, `${nomePessoa(n.criado_por)} deixou um recado`, `${n.texto.slice(0, 70)} (pedido ${p.numero}, ${faz(n.criado)})`, '#/pedido/' + p.id); });
  const tarde = P.filter((p) => ['fila', 'fazendo'].includes(p.etapa) && dia(p) && dia(p) < h && (tec || pode('gestao') || p.responsavel === eu)); if (tarde.length && (a('servicos') || a('vendas'))) poe('tarde' + h + tarde.length, plural(tarde.length, 'pedido atrasado', 'pedidos atrasados'), tarde.slice(0, 2).map((p) => p.titulo).join(', '), '#/hoje', 1);
  const tar = S.D.tarefas.filter((t) => !t.feita_em && t.prazo <= h && t.para === eu); if (tar.length) poe('tar' + h + tar.length, plural(tar.length, 'tarefa sua para hoje', 'tarefas suas para hoje'), tar.slice(0, 2).map((t) => t.titulo).join(', '), '#/tarefas');
  if (tem('financeiro') && pode('financeiro')) { const c = S.D.lancamentos.filter((x) => x.tipo === 'saida' && !x.pago_em && x.vencimento <= h && un(x)); if (c.length) poe('pagar' + h + c.length, `${plural(c.length, 'conta para pagar', 'contas para pagar')}, ${brl(c.reduce((s, x) => s + Number(x.valor), 0))}`, 'Vence hoje ou já venceu', '#/contas?aba=pagar', 1); const r = S.D.lancamentos.filter((x) => x.tipo === 'entrada' && !x.pago_em && x.vencimento < h && un(x)); if (r.length) poe('cobrar' + h + r.length, plural(r.length, 'cliente para cobrar', 'clientes para cobrar'), brl(r.reduce((s, x) => s + Number(x.valor), 0)), '#/contas?aba=receber'); }
  if (tem('estoque') && a('estoque')) { const n = acabando(); if (n.length) poe('acaba' + h + n.length, plural(n.length, 'produto acabando', 'produtos acabando'), n.slice(0, 3).map((i) => i.nome).join(', '), '#/itens?f=acabando', 1); }
  if (pode('vender')) aniversarios().forEach((c) => poe('niver' + c.id + h, `Aniversário de ${c.nome}`, 'Hoje', '#/cliente/' + c.id));
  const v = ler(); return l.map((x) => ({ ...x, novo: !v.has(x.k) }));
}
avisos.vistos = () => { const k = avisos().map((x) => x.k); vistos = new Set([...ler(), ...k].slice(-200)); try { localStorage.setItem(dono, JSON.stringify([...vistos])); } catch { /* sem armazenamento */ } };
