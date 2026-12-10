// Quíron · PDV (venda com baixa de estoque), estoque com validade e mínimo, comissões e caixa. O caixa nunca trava a venda.
import { esc, brl, ico, iso, dataBR, dataHoraBR, numIn, janela, campo, seleciona, confirma, toast, MESES } from './util.js?v=1';
import { S, tem, pet, tutor, servico, prof, inserir, alterar, rpc, falha, carregar, preco } from './dados.js?v=1';
import { refazer, rotuloPet } from './forms.js?v=1';

let aba = 'venda';
const V = { itens: [], tutor: '', pet: '', forma: 'pix', desconto: '', ag: null, area: '', busca: '', ultima: null };
const E = { busca: '', so: '' };
const C = { mes: iso(new Date()).slice(0, 7) };
const FORMAS = [['pix', 'Pix', 'zap2'], ['credito', 'Crédito', 'cartao'], ['debito', 'Débito', 'cartao'], ['dinheiro', 'Dinheiro', 'moedas']];
const areaOk = (a) => tem(a);

function carregarAgenda(id) {
  const a = S.D.agenda.find((x) => x.id === id); if (!a || V.ag === id) return; V.ag = id; V.tutor = a.tutor_id; V.pet = a.pet_id;
  const sv = servico(a.servico_id); const pr = a.assinatura_id ? 0 : Number(a.valor);
  V.itens = [{ tipo: 'servico', servico_id: a.servico_id, descricao: (sv?.nome || 'Serviço') + (a.assinatura_id ? ' (pago pelo pacote)' : ''), area: sv?.area || (a.tipo === 'banho' ? 'banho' : 'clinica'), qtd: 1, preco: pr, profissional_id: a.profissional_id }];
}
const totais = () => { const sub = V.itens.reduce((s, i) => s + i.qtd * i.preco, 0); const d = Math.min(Math.max(numIn(V.desconto), 0), sub); return { sub, d, tot: sub - d }; };
function venda() {
  const p = pet(V.pet); const t = totais(); const q = V.busca.toLowerCase();
  const cat = [...S.D.produtos.filter((x) => x.ativo && areaOk(x.area)).map((x) => ({ k: 'p', id: x.id, nome: x.nome, area: x.area, preco: Number(x.preco), info: `Estoque: ${x.estoque}`, ic: 'caixa' })),
    ...S.D.servicos.filter((x) => x.ativo && areaOk(x.area)).map((x) => ({ k: 's', id: x.id, nome: x.nome, area: x.area, preco: x.usa_tabela ? null : Number(x.preco), info: x.usa_tabela ? 'Preço por porte' : 'Serviço', ic: x.area === 'banho' ? 'tesoura' : 'esteto' }))]
    .filter((x) => (!V.area || x.area === V.area) && (!q || x.nome.toLowerCase().includes(q)));
  const profs = S.D.profissionais.filter((x) => x.ativo);
  return `<div class="pdv"><section class="card"><div class="card-t">${ico('tag')} Produtos e serviços</div><input class="inp" type="search" data-f="vbusca" placeholder="Buscar item…" value="${esc(V.busca)}" aria-label="Buscar item"><div class="chips">${[['', 'Todos'], ['loja', 'Loja'], ['banho', 'Banho'], ['clinica', 'Clínica']].filter(([v]) => !v || areaOk(v)).map(([v, n]) => `<button aria-pressed="${V.area === v}" data-acao="varea" data-v="${v}">${n}</button>`).join('')}</div>
    <div class="prods">${cat.map((x) => `<button class="prod" data-acao="add" data-k="${x.k}" data-id="${esc(x.id)}">${ico(x.ic)}<b>${esc(x.nome)}</b><span class="pr">${x.preco == null ? 'por porte' : brl(x.preco)}</span><small>${esc(x.info)}</small></button>`).join('') || '<p class="vazio">Nada encontrado.</p>'}</div></section>
  <section class="card"><div class="card-t">${ico('carrinho')} Venda atual</div>
    <label class="cp"><span>Tutor</span><select data-f="vtutor"><option value="">Sem cadastro (venda de balcão)</option>${S.D.tutores.filter((x) => x.ativo).map((x) => `<option value="${esc(x.id)}" ${V.tutor === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
    ${V.tutor ? `<label class="cp"><span>Pet</span><select data-f="vpet"><option value="">Nenhum</option>${S.D.pets.filter((x) => x.tutor_id === V.tutor && x.ativo).map((x) => `<option value="${esc(x.id)}" ${V.pet === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>` : ''}
    <div style="margin-top:8px">${V.itens.map((i, n) => `<div class="item-v"><span style="flex:1"><b>${esc(i.descricao)}</b>${i.tipo === 'servico' || profs.length ? `<br><select class="inp" style="min-height:32px;padding:2px 8px;font-size:.8rem" data-f="vprof" data-n="${n}" aria-label="Quem atendeu"><option value="">Sem comissão</option>${profs.map((x) => `<option value="${esc(x.id)}" ${i.profissional_id === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>` : ''}</span><span class="qt"><button data-acao="menos" data-n="${n}" aria-label="Menos">−</button><b>${i.qtd}</b><button data-acao="mais" data-n="${n}" aria-label="Mais">+</button></span><b style="min-width:76px;text-align:right">${brl(i.qtd * i.preco)}</b><button class="bt bt-ic" data-acao="tira" data-n="${n}" aria-label="Tirar">${ico('x')}</button></div>`).join('') || '<p class="vazio">Toque em um item para começar.</p>'}</div>
    <label class="cp" style="margin-top:8px"><span>Desconto (R$)</span><input class="inp" data-f="vdesc" inputmode="decimal" value="${esc(V.desconto)}"></label>
    <div class="total-v"><span>Total</span><b>${brl(t.tot)}</b></div>
    <div class="formas" role="radiogroup" aria-label="Forma de pagamento">${FORMAS.map(([v, n, ic]) => `<label><input type="radio" name="forma" value="${v}" data-f="vforma" ${V.forma === v ? 'checked' : ''}>${ico(ic)}${n}</label>`).join('')}</div>
    <div style="display:grid;gap:8px"><button class="bt bt-pri" style="min-height:50px;font-size:1.05rem" data-acao="finalizar" ${V.itens.length ? '' : 'disabled'}>${ico('check')} Finalizar venda</button><div class="btn-par"><button class="bt" data-acao="orcamento" ${V.itens.length ? '' : 'disabled'}>Salvar orçamento</button><button class="bt" data-acao="limpar">Limpar</button></div></div></section>
  <section class="card"><div class="card-t">${ico('arquivo')} Últimas vendas</div>${S.D.vendas.filter((x) => x.status !== 'cancelada').slice(0, 8).map((x) => `<div class="lin"><span>${esc(dataHoraBR(x.data))}<br><small class="sub">${esc(tutor(x.tutor_id)?.nome || 'Balcão')}${x.status === 'orcamento' ? ' · orçamento' : ''}</small></span><b>${brl(x.total)}</b></div>`).join('') || '<p class="vazio">Sem vendas.</p>'}${V.ultima ? `<p class="aviso">${ico('check')} Venda lançada: ${brl(V.ultima)}</p>` : ''}</section></div>`;
}
function estoque() {
  const q = E.busca.toLowerCase(); const hj = iso(new Date()), em30 = iso(new Date(Date.now() + 30 * 864e5));
  const ps = S.D.produtos.filter((p) => areaOk(p.area) && (!q || p.nome.toLowerCase().includes(q)) && (!E.so || (E.so === 'baixo' ? Number(p.estoque) <= Number(p.minimo) : p.validade && p.validade <= em30)));
  return `<div class="card"><div class="ag-barra"><label class="cp" style="flex:1;min-width:200px"><span>Buscar produto</span><input type="search" data-f="ebusca" value="${esc(E.busca)}"></label><label class="cp"><span>Mostrar</span><select data-f="eso"><option value="">Todos</option><option value="baixo" ${E.so === 'baixo' ? 'selected' : ''}>Estoque baixo</option><option value="vence" ${E.so === 'vence' ? 'selected' : ''}>Perto de vencer</option></select></label><button class="bt bt-pri" data-acao="novo-prod">${ico('mais')} Novo produto</button></div>
  <div class="tab-rolagem"><table class="t"><thead><tr><th>Produto</th><th>Área</th><th class="n">Estoque</th><th class="n">Mínimo</th><th>Validade</th><th class="n">Custo</th><th class="n">Preço</th><th></th></tr></thead><tbody>${ps.map((p) => { const baixo = Number(p.estoque) <= Number(p.minimo); const vence = p.validade && p.validade <= em30; return `<tr><td><b>${esc(p.nome)}</b><small class="sub">${esc(p.categoria || '')}</small></td><td>${esc({ loja: 'Loja', banho: 'Banho', clinica: 'Clínica' }[p.area])}</td><td class="n"><span class="rotulo ${baixo ? 'r-verm' : 'r-verde'}">${esc(String(p.estoque))}</span></td><td class="n">${esc(String(p.minimo))}</td><td>${p.validade ? `<span class="rotulo ${p.validade < hj ? 'r-verm' : vence ? 'r-amb' : ''}">${esc(dataBR(p.validade))}</span>` : ''}</td><td class="n">${brl(p.custo)}</td><td class="n">${brl(p.preco)}</td><td class="n"><button class="bt bt-peq" data-acao="entrada" data-id="${esc(p.id)}">${ico('mais')} Entrada</button> <button class="bt bt-peq" data-acao="edita-prod" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.nome)}">${ico('lapis')}</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="vazio">Nenhum produto.</td></tr>'}</tbody></table></div><p class="sub">Se a venda tiver mais itens do que o estoque, o Quíron deixa vender mesmo assim e o estoque fica negativo, para você acertar depois. O caixa nunca trava.</p></div>`;
}
function comissoes() {
  const [a, m] = C.mes.split('-').map(Number); const mesesOpt = [...Array(12)].map((_, i) => { const d = new Date(new Date().getFullYear(), new Date().getMonth() - i, 1); return iso(d).slice(0, 7); });
  const cs = S.D.comissoes.filter((c) => iso(new Date(c.data)).startsWith(C.mes)); const por = {};
  cs.forEach((c) => { const x = (por[c.profissional_id] ||= { base: 0, valor: 0, pend: 0, ids: [] }); x.base += Number(c.base); x.valor += Number(c.valor); if (!c.paga) { x.pend += Number(c.valor); x.ids.push(c.id); } });
  return `<div class="card"><div class="ag-barra"><label class="cp"><span>Mês</span><select data-f="cmes">${mesesOpt.map((v) => `<option value="${v}" ${C.mes === v ? 'selected' : ''}>${MESES[+v.slice(5) - 1]} de ${v.slice(0, 4)}</option>`).join('')}</select></label></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Profissional</th><th>Comissão</th><th class="n">Vendas base</th><th class="n">Comissão do mês</th><th class="n">A pagar</th><th></th></tr></thead><tbody>${Object.entries(por).map(([id, x]) => { const p = prof(id); return `<tr><td><b>${esc(p?.nome)}</b></td><td>${esc(String(p?.comissao_pct ?? ''))}%</td><td class="n">${brl(x.base)}</td><td class="n">${brl(x.valor)}</td><td class="n"><b>${brl(x.pend)}</b></td><td class="n">${x.ids.length ? `<button class="bt bt-peq" data-acao="pagar-com" data-id="${esc(id)}">Marcar como paga</button>` : '<span class="rotulo r-verde">Paga</span>'}</td></tr>`; }).join('') || '<tr><td colspan="6" class="vazio">Sem comissões neste mês.</td></tr>'}</tbody></table></div><p class="sub">A comissão nasce na venda: percentual de cada profissional (Configurações) sobre o valor do item, já com o desconto proporcional.</p></div>`;
}
function caixa() {
  const aberto = S.D.caixas.find((c) => !c.fechado_em); const hj = iso(new Date());
  const desde = aberto ? new Date(aberto.aberto_em) : new Date(hj + 'T00:00:00'); const vs = S.D.vendas.filter((v) => v.status === 'paga' && new Date(v.data) >= desde);
  const por = (f) => vs.filter((v) => v.forma === f).reduce((s, v) => s + Number(v.total), 0);
  return `<div class="g-2"><section class="card"><div class="card-t">${ico('moedas')} Caixa ${aberto ? '<span class="rotulo r-verde">aberto</span>' : '<span class="rotulo r-cinza">fechado</span>'}</div>${aberto ? `<p>Aberto às ${esc(dataHoraBR(aberto.aberto_em))} com ${brl(aberto.valor_abertura)} de troco.</p>` : '<p>Abrir o caixa é opcional: você vende normalmente com ele fechado.</p>'}
  ${FORMAS.map(([f, n]) => `<div class="lin"><span>${n}</span><b>${brl(por(f))}</b></div>`).join('')}<div class="lin"><span>Total vendido</span><b>${brl(vs.reduce((s, v) => s + Number(v.total), 0))}</b></div>${aberto ? `<div class="lin"><span>Dinheiro esperado na gaveta</span><b>${brl(Number(aberto.valor_abertura) + por('dinheiro'))}</b></div>` : ''}
  <p>${aberto ? '<button class="bt bt-pri" data-acao="fechar-caixa">Fechar caixa</button>' : '<button class="bt bt-pri" data-acao="abrir-caixa">Abrir caixa</button>'}</p></section>
  <section class="card"><div class="card-t">${ico('arquivo')} Caixas anteriores</div>${S.D.caixas.filter((c) => c.fechado_em).map((c) => `<div class="lin"><span>${esc(dataHoraBR(c.aberto_em))}</span><b>${brl(c.valor_fechamento)}</b></div>`).join('') || '<p class="vazio">Nenhum fechamento ainda.</p>'}</section></div>`;
}
export default {
  render({ q }) {
    if (q.get('ag')) { aba = 'venda'; carregarAgenda(q.get('ag')); }
    if (q.get('aba') && ['venda', 'estoque', 'comissoes', 'caixa'].includes(q.get('aba'))) aba = q.get('aba');
    const abas = [['venda', 'Venda'], ['estoque', 'Estoque'], ['comissoes', 'Comissões'], ['caixa', 'Caixa']];
    return `<div class="cab"><div><h1>PDV</h1><p>Vendas, estoque, comissões e caixa.</p></div></div><div class="abas" role="tablist">${abas.map(([v, n]) => `<button role="tab" aria-selected="${aba === v}" data-acao="aba" data-v="${v}">${n}</button>`).join('')}</div>${{ venda, estoque, comissoes, caixa }[aba]()}`;
  },
  digita(el) {
    const k = el.dataset.f; if (!['vbusca', 'ebusca', 'vdesc'].includes(k)) return;
    if (k === 'vbusca') V.busca = el.value; else if (k === 'ebusca') E.busca = el.value; else V.desconto = el.value;
    const p = el.selectionStart; refazer(); const n = document.querySelector(`[data-f=${k}]`); n?.focus(); n?.setSelectionRange(p, p);
  },
  muda(el) {
    const k = el.dataset.f; if (!k) return;
    if (k === 'vtutor') { V.tutor = el.value; V.pet = ''; } else if (k === 'vpet') V.pet = el.value; else if (k === 'vforma') V.forma = el.value; else if (k === 'vprof') V.itens[+el.dataset.n].profissional_id = el.value || null;
    else if (k === 'eso') E.so = el.value; else if (k === 'cmes') C.mes = el.value; else return;
    refazer();
  },
  async clique(acao, el) {
    const id = el.dataset.id, n = +el.dataset.n;
    try {
      if (acao === 'aba') { aba = el.dataset.v; refazer(); }
      else if (acao === 'varea') { V.area = el.dataset.v; refazer(); }
      else if (acao === 'add') {
        if (el.dataset.k === 'p') { const p = S.D.produtos.find((x) => x.id === id); const i = V.itens.find((x) => x.produto_id === id); if (i) i.qtd++; else V.itens.push({ tipo: 'produto', produto_id: id, descricao: p.nome, area: p.area, qtd: 1, preco: Number(p.preco), profissional_id: null }); }
        else { const s = servico(id); const x = preco(id, pet(V.pet)); V.itens.push({ tipo: 'servico', servico_id: id, descricao: s.nome + (s.usa_tabela && pet(V.pet) ? ` (${pet(V.pet).nome})` : ''), area: s.area, qtd: 1, preco: x.preco, profissional_id: null }); if (s.usa_tabela && !V.pet) toast('Escolha o pet para o preço sair certo por porte e pelagem.'); }
        refazer();
      }
      else if (acao === 'mais') { V.itens[n].qtd++; refazer(); } else if (acao === 'menos') { if (V.itens[n].qtd > 1) V.itens[n].qtd--; refazer(); } else if (acao === 'tira') { V.itens.splice(n, 1); refazer(); }
      else if (acao === 'limpar') { Object.assign(V, { itens: [], tutor: '', pet: '', desconto: '', ag: null }); refazer(); }
      else if (acao === 'finalizar' || acao === 'orcamento') {
        if (!V.itens.length) return; const t = totais(); const status = acao === 'orcamento' ? 'orcamento' : 'paga';
        el.disabled = true;
        await rpc('quiron_vender', { p_espaco: S.espaco, p_tutor: V.tutor || null, p_pet: V.pet || null, p_forma: V.forma, p_desconto: t.d, p_agenda: V.ag, p_status: status,
          p_itens: V.itens.map((i) => ({ tipo: i.tipo, produto_id: i.produto_id || null, servico_id: i.servico_id || null, descricao: i.descricao, area: i.area, qtd: i.qtd, preco: i.preco, profissional_id: i.profissional_id || null })) });
        await carregar(); toast(status === 'paga' ? `Venda de ${brl(t.tot)} lançada.` : 'Orçamento salvo.'); Object.assign(V, { itens: [], tutor: '', pet: '', desconto: '', ag: null, ultima: status === 'paga' ? t.tot : null }); if (location.hash.includes('ag=')) history.replaceState(null, '', '#/pdv'); refazer();
      }
      else if (acao === 'novo-prod' || acao === 'edita-prod') formProduto(S.D.produtos.find((x) => x.id === id));
      else if (acao === 'entrada') formEntrada(S.D.produtos.find((x) => x.id === id));
      else if (acao === 'pagar-com') { for (const c of S.D.comissoes.filter((x) => x.profissional_id === id && !x.paga && iso(new Date(x.data)).startsWith(C.mes))) await alterar('comissoes', c.id, { paga: true }); toast('Comissões marcadas como pagas.'); refazer(); }
      else if (acao === 'abrir-caixa') janela({ titulo: 'Abrir caixa', salvar: 'Abrir caixa', corpo: campo('Troco inicial (R$)', 'v', '0', { extra: 'inputmode="decimal"' }), onSalvar: async (f) => { await inserir('caixas', { aberto_em: new Date().toISOString(), valor_abertura: numIn(f.v.value) }); refazer(); } });
      else if (acao === 'fechar-caixa') { const c = S.D.caixas.find((x) => !x.fechado_em); janela({ titulo: 'Fechar caixa', salvar: 'Fechar caixa', corpo: campo('Dinheiro contado na gaveta (R$)', 'v', '', { req: 1, extra: 'inputmode="decimal"' }), onSalvar: async (f) => { await alterar('caixas', c.id, { fechado_em: new Date().toISOString(), valor_fechamento: numIn(f.v.value) }); refazer(); toast('Caixa fechado.'); } }); }
    } catch (e) { falha(e); refazer(); }
  },
};
function formProduto(p) {
  const areas = [['loja', 'Loja'], ...(tem('banho') ? [['banho', 'Banho e tosa']] : []), ...(tem('clinica') ? [['clinica', 'Clínica']] : [])];
  janela({ titulo: p ? 'Editar produto' : 'Novo produto', salvar: 'Salvar produto', largura: 600,
    corpo: `${campo('Nome', 'nome', p?.nome, { req: 1, max: 120 })}<div class="grade2">${campo('Categoria', 'cat', p?.categoria, { max: 60 })}${seleciona('Área', 'area', areas, p?.area || 'loja')}</div><div class="grade3">${campo('Custo (R$)', 'custo', p ? String(p.custo).replace('.', ',') : '', { extra: 'inputmode="decimal"' })}${campo('Preço (R$)', 'preco', p ? String(p.preco).replace('.', ',') : '', { req: 1, extra: 'inputmode="decimal"' })}${campo('Mínimo', 'min', p?.minimo ?? 0, { tipo: 'number' })}</div><div class="grade2">${p ? '' : campo('Estoque inicial', 'est', 0, { tipo: 'number' })}${campo('Validade', 'val', p?.validade, { tipo: 'date' })}</div>${p ? `<label class="cp chk"><input type="checkbox" name="ativo" ${p.ativo ? 'checked' : ''}> Produto ativo</label>` : ''}`,
    onSalvar: async (f) => { const d = { nome: f.nome.value.trim(), categoria: f.cat.value.trim() || null, area: f.area.value, custo: numIn(f.custo.value), preco: numIn(f.preco.value), minimo: +f.min.value || 0, validade: f.val.value || null }; if (p) { d.ativo = f.ativo.checked; await alterar('produtos', p.id, d); } else { d.estoque = +f.est.value || 0; await inserir('produtos', d); } refazer(); toast('Produto salvo.'); } });
}
function formEntrada(p) {
  janela({ titulo: `Entrada de estoque · ${p.nome}`, salvar: 'Registrar entrada', corpo: `<p>Estoque agora: <b>${esc(String(p.estoque))}</b></p>${campo('Quantidade que chegou', 'q', '', { tipo: 'number', req: 1, extra: 'min="1" step="any"' })}${campo('Motivo ou nota', 'm', 'Compra', { max: 120 })}`,
    onSalvar: async (f) => { const q = +f.q.value; if (!(q > 0)) { toast('Informe uma quantidade maior que zero.', 'erro'); return false; } await alterar('produtos', p.id, { estoque: Number(p.estoque) + q }); await inserir('estoque_mov', { produto_id: p.id, tipo: 'entrada', qtd: q, motivo: f.m.value.trim() || null }, { cache: false }); refazer(); toast('Entrada registrada.'); } });
}
