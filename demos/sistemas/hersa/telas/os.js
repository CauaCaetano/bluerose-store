// Hersa · Ordens de serviço (#os e #os/<id>): lista por etapa (abas no celular, colunas no computador), busca,
// link de pedido da empresa e a entrada dos pedidos do produtor (cada resposta vira uma OS "pedido" uma única vez).
import * as N from '../nucleo.js';
import { $, $$, esc, ic, ha, brl, topo, abrir, cab, toast, salvar, registrar, hoje, diaMais } from '../nucleo.js';
import { registrarTela, mostra, rotaAtual } from './roteador.js';
import * as OS from '../os.js';
import { telaDetalhe, depoisDetalhe, faixaEtapas, chipEtapa, resumoOrdem } from './os-detalhe.js';

const db = () => N.db;
let aba = 'todas', busca = '';

// ---------------------------------------------------------------- pedidos do produtor
// nuvem-hersa.js entrega cada resposta do link de pedido aqui. Se não der para gravar, o erro faz a fila tentar de novo.
export function receberPedido(resposta) {
  const r = OS.aplicarPedido(db(), resposta, {});
  if (!r.criada) return r;
  registrar(`pedido de ${r.ordem.contato.nome || 'produtor'} virou ${r.ordem.num}`);
  if (!salvar()) { const i = db().ordens.indexOf(r.ordem); if (i >= 0) db().ordens.splice(i, 1); throw new Error('Não deu para guardar o pedido neste aparelho.'); }
  toast(`Pedido novo: ${r.ordem.num}${r.ordem.contato.nome ? ` · ${r.ordem.contato.nome}` : ''}`);
  if (rotaAtual().nome === 'os' && !rotaAtual().id) mostra();
  return r;
}
try { if (window.hersaFila && typeof window.hersaFila.ao === 'function') window.hersaFila.ao('pedido', receberPedido); } catch (e) { console.warn('Hersa: os pedidos do produtor não foram ligados.', e); }

// ---------------------------------------------------------------- lista
function cartao(o) {
  const r = resumoOrdem(o), p = OS.proximoPasso(o);
  const texto = [o.num, r.nome, r.lugar, o.cultura, OS.ROTULO[o.etapa]].join(' ').toLowerCase();
  return `<a class="os-cartao" href="#os/${esc(o.id)}" data-busca="${esc(texto)}">
    <span class="os-cartao-cab"><b>${esc(o.num)}</b>${chipEtapa(o)}</span>
    <strong>${esc(r.nome)}</strong>
    <small>${esc([r.lugar, o.cultura].filter(Boolean).join(' · ') || 'fazenda a cadastrar')}</small>
    <span class="os-cartao-num">${r.area ? ha(r.area) : 'área a informar'}${r.valor != null ? ` · <b>${brl(r.valor)}</b>` : ''}</span>
    ${faixaEtapas(o, true)}
    ${p && !OS.DESVIOS.includes(o.etapa) ? `<span class="os-cartao-prox">Próximo: ${esc(p.rotulo)} ›</span>` : ''}</a>`;
}
function telaLista() {
  const d = db();
  if (OS.sincronizar(d)) salvar();
  const g = OS.ordensPorEtapa(d), total = d.ordens.length, colunas = OS.ETAPAS.concat(g.fora.length ? ['fora'] : []);
  if (aba !== 'todas' && !colunas.includes(aba)) aba = 'todas';
  const rot = (e) => (e === 'fora' ? 'Fora do fluxo' : OS.ROTULO[e]);
  const acoes = `<a class="bt bt-laranja" href="#orcamento">${ic('mais1')} Novo orçamento</a><button type="button" class="bt" data-os-link>${ic('receita')} Link de pedido</button>`;
  if (!total) return `${topo('Ordens de serviço', '', '')}
    <section class="boas os-vazio"><h2>Nenhuma OS ainda</h2><p>A OS acompanha o serviço do pedido até o dinheiro entrar: pedido, orçamento, contrato, agendada, em campo, concluída, faturada e recebida.</p>
    <div class="os-vazio-bts"><a class="bt bt-laranja os-prox" href="#comecar">Criar a primeira OS</a>${acoes}</div></section>`;
  return `${topo('Ordens de serviço', `· ${total} no total`, '')}
  <div class="os-barra"><label class="os-busca">${ic('lupa')}<input type="search" id="os-busca" placeholder="Buscar por cliente, fazenda ou número" value="${esc(busca)}" aria-label="Buscar OS"></label>${acoes}</div>
  <div class="os-abas" role="tablist" aria-label="Etapas">
    <button type="button" role="tab" data-aba="todas" aria-selected="${aba === 'todas'}">Todas <b>${total}</b></button>
    ${colunas.map((e) => `<button type="button" role="tab" class="os-aba-${e}" data-aba="${e}" aria-selected="${aba === e}">${esc(rot(e))} <b>${g[e].length}</b></button>`).join('')}
  </div>
  <div class="os-quadro" data-aba="${esc(aba)}">
    ${colunas.map((e) => `<section class="os-col${g[e].length ? '' : ' vazia'}" data-etapa="${e}"><h2 class="os-col-tit os-e-${e === 'fora' ? 'cancelada' : e}">${esc(rot(e))}<span>${g[e].length}</span></h2>
      <div class="os-col-lista">${g[e].map(cartao).join('') || '<p class="os-col-nada">Nenhuma OS nesta etapa.</p>'}</div></section>`).join('')}
  </div>
  <p class="vazio-p" id="os-nada" hidden>Nenhuma OS com esse texto.</p>`;
}
function filtrar() {
  const t = busca.trim().toLowerCase(); let visiveis = 0;
  $$('.os-cartao').forEach((c) => { const ok = !t || c.dataset.busca.includes(t); c.hidden = !ok; if (ok) visiveis++; });
  const nada = $('#os-nada'); if (nada) nada.hidden = !t || visiveis > 0;
}
function depoisLista() {
  const q = $('.os-quadro'), campo = $('#os-busca');
  $$('[data-aba]', $('.os-abas') || document.createElement('div')).forEach((b) => b.addEventListener('click', () => {
    aba = b.dataset.aba; q.dataset.aba = aba;
    $$('.os-abas [data-aba]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  }));
  if (campo) { campo.addEventListener('input', () => { busca = campo.value; filtrar(); }); filtrar(); }
  const bl = $('[data-os-link]'); if (bl) bl.addEventListener('click', janelaLink);
}

// ---------------------------------------------------------------- link de pedido (fixo, da empresa)
async function publicar() {
  const d = db(), fila = window.hersaFila, dados = { empresa: d.empresa.nome || '', tel: d.empresa.tel || '', cidade: d.empresa.cidade || '', uf: d.empresa.uf || '' };
  const token = d.empresa.linkPedido && d.empresa.linkPedido.token;
  let r;
  try { r = await fila.publicarLink({ tipo: 'hersapedido', ref: 'pedido', dados, token }); } catch (e) {
    if (!/Tipo de link desconhecido/.test(String(e && e.message))) throw e;
    r = await fila.publicarLink({ tipo: 'hersa_pedido', ref: 'pedido', dados, token });
  }
  d.empresa.linkPedido = { token: r.token, url: r.url };
  registrar('criou o link de pedido da empresa'); salvar();
  return d.empresa.linkPedido;
}
function janelaLink() {
  const d = db(), conta = !!(window.veltriaConta && window.veltriaConta.espaco), lk = d.empresa.linkPedido;
  const corpo = !conta
    ? `<p class="j-txt">Na conta da sua empresa, este botão cria um link fixo para pôr no cartão, na caminhonete e no Instagram. O produtor preenche nome, telefone, município, cultura, área e a data que quer; o pedido cai aqui como OS na etapa Pedido.</p>
       <p class="dica">Na demonstração não existe link de verdade. Para ver como chega, crie um pedido de exemplo.</p>
       <div class="j-acoes"><button type="button" class="bt" data-fechar>Fechar</button><button type="button" class="bt bt-laranja" data-os-exemplo>Criar pedido de exemplo</button></div>`
    : lk ? `<p class="j-txt">Mande este link para o produtor ou imprima o código no cartão. Cada pedido vira uma OS na etapa Pedido.</p>
       <label class="os-link-url">Link da empresa<input readonly value="${esc(lk.url)}" id="os-link-url"></label>
       <div class="os-qr" id="os-qr" aria-label="Código do link de pedido"></div>
       <div class="j-acoes"><button type="button" class="bt" data-fechar>Fechar</button><button type="button" class="bt bt-verde" data-os-copiar>Copiar link</button></div>`
      : `<p class="j-txt">Crie o link fixo da empresa. O produtor preenche o pedido sem precisar de conta e ele cai aqui como OS na etapa Pedido.</p>
       <div class="j-acoes"><button type="button" class="bt" data-fechar>Fechar</button><button type="button" class="bt bt-laranja" data-os-criar-link>Criar o link</button></div>`;
  abrir(`${cab('Link de pedido', 'O produtor pede a aplicação; você recebe pronto para orçar.')}${corpo}`, (j) => {
    const ex = $('[data-os-exemplo]', j), criar = $('[data-os-criar-link]', j), copiar = $('[data-os-copiar]', j);
    if (ex) ex.addEventListener('click', () => {
      try {
        receberPedido({ id: `exemplo-${Date.now().toString(36)}`, token: 'exemplo', acao: 'pedido', criado: new Date().toISOString(),
          dados: { nome: 'Produtor de exemplo', tel: '(64) 99999-0000', municipio: 'Catalão', uf: 'GO', cultura: 'Soja', area: '85', alvo: 'Ferrugem (exemplo)', data: diaMais(hoje(), 3), obs: 'Pedido de exemplo criado na demonstração.' } });
        aba = 'pedido'; N.fechar(); mostra();
      } catch (e) { toast(e.message, true); }
    });
    if (criar) criar.addEventListener('click', async () => { criar.disabled = true; try { await publicar(); janelaLink(); } catch (e) { criar.disabled = false; toast(`Não consegui criar o link agora. ${e.message || ''}`, true); } });
    if (copiar) copiar.addEventListener('click', async () => { try { await navigator.clipboard.writeText(lk.url); toast('Link copiado.'); } catch (e) { const c = $('#os-link-url', j); c.focus(); c.select(); toast('Selecionei o link: copie com o dedo ou Ctrl+C.'); } });
    const qr = $('#os-qr', j);
    if (qr && lk) import('../../base/qr.js').then((m) => { if (qr.isConnected && typeof m.qrSVG === 'function') qr.innerHTML = m.qrSVG(lk.url, 180, '#1E4A2C'); }).catch(() => { qr.hidden = true; });
  });
}

registrarTela('os', (id) => (id ? telaDetalhe(id) : telaLista()), { depois: (id) => (id ? depoisDetalhe(id) : depoisLista()), css: ['css/os.css', 'css/receitas.css'], // receitas.css tem o estilo das travas (rg-*)
  menu: { rotulo: 'Ordens de serviço', icone: 'contrato', depoisDe: 'hoje' } });
