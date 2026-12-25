// Anshar · Nota única do mês (MEI): soma o que foi entregue a pessoa física e deixa valor e texto prontos para o emissor do governo.
import { esc, $, ico, brl, dataBR, hoje, plural } from './util.js';
import { S, por, pode } from './dados.js';
import { desenhar, feito } from './app.js';
import { somaMes, textoNota, nomeMes, ultimoDia, recado } from './nota-mes-regras.js';

const GOV = { servicos: 'https://www.nfse.gov.br/EmissorNacional' }, NOME = { servicos: 'Serviços', produtos: 'Produtos' };
const M = { mes: '', r: null, erro: '', vez: 0 };
// de 100 em 100: o banco devolve lista vazia quando recebe mais de 300 pedidos de uma vez, e nota já emitida entraria de novo na soma
const lotes = async (ids, f) => { const o = []; for (let i = 0; i < ids.length; i += 100) o.push(...await f(ids.slice(i, i + 100))); return o; };
const pares = (t, ids) => lotes(ids, (p) => S.api.listar(t, { vivo: { supa: `pedido_id.in.(${p})`, sql: `(pedido_id in ('${p.join("','")}'))` } }));
async function ler() {
  const eu = ++M.vez, m = M.mes, a = new Date(`${m}-01T00:00:00`), b = new Date(a.getFullYear(), a.getMonth() + 1, 1); M.r = null; M.erro = '';
  try {
    const ps = (await S.api.listar('pedidos', { entre: ['concluido_em', a.toISOString(), b.toISOString()], ordem: [['concluido_em']] })).filter((p) => p.etapa === 'concluido'), ids = ps.map((p) => p.id);
    const [itens, notas, fiscais] = ids.length ? await Promise.all([pares('pedido_itens', ids), pares('notas', ids), lotes(ids, (p) => S.api.rpc('fiscal_notas_de', { p_espaco: S.espaco, p_pedidos: p }))]) : [[], [], []];
    if (eu === M.vez) M.r = somaMes({ pedidos: ps, itens, notas, fiscais, cliente: (i) => por('clientes', i), tipoItem: (i) => por('itens', i)?.tipo });
  } catch (e) { if (eu === M.vez) M.erro = e.message; }
  if (eu === M.vez && location.hash.startsWith('#/nota-mes')) desenhar(true);
}
const campo = (k, id, t, v) => `<li class="tz-p"><span><small>${t}</small>${esc(v)}</span><button type="button" class="bt" data-a="copia" data-v="${esc(v)}">Copiar</button></li>`;
const bloco = (k, x) => `<section class="bloco-p"><h2>${NOME[k]} <span>${plural(x.l.length, 'entrega', 'entregas')}</span></h2><p class="nm-v">${brl(x.total)}</p>
  <ul class="tz-l">${campo(k, 'd', 'Data', dataBR(ultimoDia(M.mes) < hoje() ? ultimoDia(M.mes) : hoje()))}${campo(k, 'v', 'Valor', brl(x.total).replace(/[^\d.,]/g, ''))}${campo(k, 't', 'O que escrever na nota', textoNota(k, M.mes))}</ul>
  ${GOV[k] ? `<p><a class="bt" href="${GOV[k]}" target="_blank" rel="noopener">Abrir o site do governo</a></p>` : '<p class="dica">Nota de produto sai na Nota Fiscal Fácil ou no emissor que você já usa.</p>'}
  <details class="nf-mais"><summary>Ver o que entrou na soma</summary><ul class="tz-l">${x.l.map((l) => `<li><a href="#/pedido/${l.id}">${esc(l.numero)} · ${esc(l.nome)}</a><small>${dataBR(l.dia)}, ${brl(l.valor)}</small></li>`).join('')}</ul></details>
  ${S.ctx.grava ? `<form class="nf-form" data-f="guarda"><input type="hidden" name="k" value="${k}"><label>Número da nota que saiu<input name="n" inputmode="numeric" maxlength="20" required></label><button class="bt bt-pri">Guardar o número</button></form>` : ''}</section>`;
const tela = {
  entra() { M.mes ||= hoje().slice(0, 7); if (pode('receber') || pode('financeiro') || pode('admin')) ler(); },
  render() {
    const r = M.r, cab = '<header class="cab"><h1>Nota única do mês</h1></header>'; if (!(pode('receber') || pode('financeiro') || pode('admin'))) return `${cab}<p class="vazio">A sua conta não abre esta tela. Quem libera é o administrador.</p>`;
    const fora = r && [r.empresas && `${plural(r.empresas, 'serviço ou venda', 'serviços ou vendas')} para cliente com CNPJ: precisa de uma nota para cada`, r.comNota && `${plural(r.comNota, 'que já tem', 'que já têm')} nota`].filter(Boolean);
    return `<div class="nm-t">${cab}<p>Só para MEI. A partir de 1º de janeiro de 2027 você pode fazer uma nota só, com a soma de quem é pessoa física, até o último dia do mês. Não precisa pôr o nome de cada um.</p>
    <div class="filtros"><label for="nm-mes">Mês</label><input id="nm-mes" type="month" data-nm="mes" value="${M.mes}" max="${hoje().slice(0, 7)}"></div>
    ${M.mes < '2027-01' ? `<p class="dica">Em ${nomeMes(M.mes)} o MEI ainda está dispensado de nota para pessoa física. Use a soma para conferir.</p>` : ''}
    ${M.erro ? `<p class="vazio tarde">${esc(M.erro)}</p>` : !r ? '<p class="nada">Somando o mês…</p>' : `${r.servicos.l.length || r.produtos.l.length ? `<div class="nf-grade">${['servicos', 'produtos'].filter((k) => r[k].l.length).map((k) => bloco(k, r[k])).join('')}</div>` : `<p class="vazio">Nada para somar em ${nomeMes(M.mes)}.</p>`}
      ${fora.length ? `<p class="dica">Ficou fora da soma: ${fora.join('; ')}.</p>` : ''}${r.semDoc ? `<p class="dica nf-falta">${ico('urgente')}${plural(r.semDoc, 'cliente está', 'clientes estão')} sem CPF ou CNPJ no cadastro. Confira se algum é empresa.</p>` : ''}
      <p class="dica">Entra o que foi entregue no mês. Mensalidade de contrato não entra: some à parte. Confirme com o seu contador antes da primeira nota.</p>`}</div>`;
  },
  muda(t) { if (t.dataset.nm && /^\d{4}-\d{2}$/.test(t.value)) { M.mes = t.value; ler(); desenhar(true); } },
  acoes: { async copia(b) { try { await navigator.clipboard.writeText(b.dataset.v); b.textContent = 'Copiado'; } catch { b.textContent = 'Copie à mão'; } } },
  envia: { async guarda(d) { const n = d.n.trim(), x = M.r?.[d.k]; if (!n) throw new Error('Digite o número da nota.'); if (!x?.l.length) return; await S.api.inserir('notas', x.l.map((l) => ({ pedido_id: l.id, texto: recado(d.k, M.mes, n) }))); await ler(); await feito('Número guardado em cada pedido da soma'); } },
};
export const rotas = { 'nota-mes': ['Nota única do mês (MEI)', 'pedidos', tela] };
export const menu = ['nota-mes'];
