// Quíron · PDV e estoque: venda com baixa de estoque, orçamento que vira venda, estoque com mínimo e validade, comissões e caixa. O caixa nunca trava a venda.
import { esc, brl, ico, iso, dataBR, horaBR, idade, normal, numIn, janela, campo, seleciona, toast, MESES, foneBR, FUNCAO_PROF } from './util.js?v=12';
import { S, tem, pet, tutor, servico, prof, inserir, alterar, rpc, falha, carregar, preco, pode } from './dados.js?v=12';
import { refazer, fotoPet, fotoProf } from './forms.js?v=12';
import { pixBloco, acaoPix } from './cobranca.js?v=12';

let aba = 'venda';
const V = { itens: [], tutor: '', pet: '', forma: 'pix', desconto: '', ag: null, cat: '', busca: '' };
const E = { busca: '', so: '' };
const C = { mes: iso(new Date()).slice(0, 7) };
const FORMAS = [['pix', 'Pix', 'zap'], ['credito', 'Crédito', 'cartao'], ['debito', 'Débito', 'cartao'], ['dinheiro', 'Dinheiro', 'moedas']];
const CATS = [['', 'Todos'], ['racoes', 'Rações'], ['higiene', 'Higiene'], ['medicamentos', 'Medicamentos'], ['servicos', 'Serviços']];
const ICONE_CAT = { racoes: 'pata', higiene: 'frasco', medicamentos: 'seringa', servicos: 'esteto', outros: 'caixa' };
const areaOk = (a) => tem(a);
const mesDe = (s) => String(s || '').slice(0, 7); // data pura AAAA-MM-DD
const diaDe = (ts) => iso(new Date(ts)); // timestamp, dia local
const catDe = (p) => { const n = normal(p.categoria); if (/racao/.test(n)) return 'racoes'; if (/higiene|shampoo|condicion|areia/.test(n)) return 'higiene'; if (/medic|antibio|vermi|antiparas|antipulg|vacin/.test(n)) return 'medicamentos'; return 'outros'; };
const temFoto = (f) => /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(String(f || '')) && String(f).length <= 30000;
const saldoEst = (x) => `${Number(x.estoque)} ${Number(x.estoque) === 1 ? 'unidade' : 'unidades'} · mínimo ${Number(x.minimo) || 0}`;
// reposição sugerida: o dobro do mínimo menos o saldo (nunca menos de 1)
const qtdReposicao = (x) => Math.max(1, Math.ceil(2 * Number(x.minimo || 0) - Number(x.estoque || 0)));
const imgOu = (foto, icone) => `<span class="pimg">${temFoto(foto) ? `<img src="${esc(foto)}" alt="" loading="lazy">` : ico(icone || 'caixa')}</span>`;

function carregarAgenda(id) {
  const a = S.D.agenda.find((x) => x.id === id); if (!a || V.ag === id) return; V.ag = id; V.tutor = a.tutor_id; V.pet = a.pet_id;
  const sv = servico(a.servico_id); const pr = a.assinatura_id ? 0 : Number(a.valor);
  V.itens = [{ tipo: 'servico', servico_id: a.servico_id, descricao: (sv?.nome || 'Serviço') + (a.assinatura_id ? ' (pago pelo pacote)' : ''), area: sv?.area || (a.tipo === 'banho' ? 'banho' : 'clinica'), qtd: 1, preco: pr, profissional_id: a.profissional_id, ic: sv?.area === 'banho' || a.tipo === 'banho' ? 'tesoura' : 'esteto' }];
}
const totais = () => { const sub = V.itens.reduce((s, i) => s + i.qtd * i.preco, 0); const d = Math.min(Math.max(numIn(V.desconto), 0), sub); return { sub, d, tot: sub - d }; };

// coluna do meio e da esquerda da venda
function venda() {
  const p = pet(V.pet); const t = totais(); const q = normal(V.busca);
  const itens = [
    ...S.D.produtos.filter((x) => x.ativo && areaOk(x.area)).map((x) => ({ k: 'p', id: x.id, nome: x.nome, cat: catDe(x), preco: Number(x.preco), info: `Estoque: ${x.estoque}`, foto: x.foto, ic: ICONE_CAT[catDe(x)] })),
    ...S.D.servicos.filter((x) => x.ativo && areaOk(x.area)).map((x) => ({ k: 's', id: x.id, nome: x.nome, cat: 'servicos', preco: x.usa_tabela ? (p ? preco(x.id, p).preco : null) : Number(x.preco), info: x.usa_tabela ? (p ? `Preço de ${p.nome}` : 'Preço por porte') : `${x.duracao_min} min`, ic: x.area === 'banho' ? 'tesoura' : 'esteto' })),
  ].filter((x) => (!V.cat || x.cat === V.cat) && (!q || normal(x.nome).includes(q)));
  const cartoes = itens.map((x) => `<button class="pc" type="button" data-acao="add" data-k="${x.k}" data-id="${esc(x.id)}" aria-label="Adicionar ${esc(x.nome)}">${imgOu(x.foto, x.ic)}<span class="pc-t"><b>${esc(x.nome)}</b><span class="pc-pr"><span class="pr">${x.preco == null ? 'por porte' : brl(x.preco)}</span><span class="mais">${ico('mais')}</span></span><small>${esc(x.info)}</small></span></button>`).join('');
  const esquerda = `<section class="card"><div class="card-t">${ico('tag')} Produtos e serviços</div>
    <input class="inp" type="search" data-f="vbusca" placeholder="Buscar produto ou serviço…" value="${esc(V.busca)}" aria-label="Buscar produto ou serviço">
    <div class="chips">${CATS.map(([v, n]) => `<button type="button" aria-pressed="${V.cat === v}" data-acao="cat" data-v="${v}">${esc(n)}</button>`).join('')}</div>
    <div class="pcs">${cartoes || '<p class="vazio">Nada encontrado.</p>'}</div></section>`;

  const tu = tutor(V.tutor); const petsDoTutor = V.tutor ? S.D.pets.filter((x) => x.tutor_id === V.tutor && x.ativo) : [];
  const detalhe = p ? [p.raca, p.nascimento ? idade(p.nascimento) : '', p.peso_atual ? `${String(p.peso_atual).replace('.', ',')} kg` : ''].filter(Boolean).join(' · ') : '';
  const cliente = `<section class="card"><div class="card-t">${ico('pessoas')} Cliente e pet</div>
    <div class="cli-g">
      <label class="cp"><span>Tutor</span><select data-f="vtutor"><option value="">Sem cadastro (venda de balcão)</option>${S.D.tutores.filter((x) => x.ativo || x.id === V.tutor).map((x) => `<option value="${esc(x.id)}" ${V.tutor === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
      <label class="cp"><span>Pet</span><select data-f="vpet" ${V.tutor ? '' : 'disabled'}><option value="">${V.tutor ? 'Nenhum' : 'Escolha o tutor'}</option>${petsDoTutor.map((x) => `<option value="${esc(x.id)}" ${V.pet === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
    </div>
    ${p ? `<div class="pet-res">${fotoPet(p, 'm')}<span><b>${esc(p.nome)}</b><small>${esc(detalhe)}</small>${tu?.telefone ? `<small>${ico('fone')} ${esc(foneBR(tu.telefone))}</small>` : ''}</span></div>` : tu?.telefone ? `<p class="sub">${ico('fone')} ${esc(foneBR(tu.telefone))}</p>` : ''}
  </section>`;

  const profs = S.D.profissionais.filter((x) => x.ativo);
  const linhas = V.itens.map((i, n) => `<div class="item-v">${imgOu(i.foto, i.ic)}<span class="it-t"><b>${esc(i.descricao)}</b><small>${i.qtd} un. × ${brl(i.preco)}</small>${profs.length && i.tipo === 'servico' ? `<select class="inp it-prof" data-f="vprof" data-n="${n}" aria-label="Quem atendeu ${esc(i.descricao)}"><option value="">Sem comissão</option>${profs.map((x) => `<option value="${esc(x.id)}" ${i.profissional_id === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>` : ''}</span><span class="qt"><button type="button" data-acao="menos" data-n="${n}" aria-label="Diminuir">−</button><b>${i.qtd}</b><button type="button" data-acao="mais" data-n="${n}" aria-label="Aumentar">+</button></span><b class="lt">${brl(i.qtd * i.preco)}</b><button type="button" class="bt bt-ic" data-acao="tira" data-n="${n}" aria-label="Tirar ${esc(i.descricao)}">${ico('lixo')}</button></div>`).join('') || '<p class="vazio">Toque em um produto ou serviço para começar.</p>';
  const orc = S.D.vendas.filter((x) => x.status === 'orcamento');
  const orcBloco = `<div class="orc"><b>Orçamentos em aberto (${orc.length})</b>${orc.map((x) => `<div class="lin"><span><b>${esc(tutor(x.tutor_id)?.nome || 'Balcão')}${x.pet_id ? ` · ${esc(pet(x.pet_id)?.nome || '')}` : ''}</b><small class="sub">${esc(dataBR(x.data))} · ${brl(x.total)}</small></span><button type="button" class="bt bt-peq bt-pri" data-acao="virar" data-id="${esc(x.id)}">Virar venda</button></div>`).join('') || '<p class="sub">Nenhum orçamento salvo.</p>'}${orc.length ? '<p class="sub">Vira venda com a forma de pagamento escolhida acima.</p>' : ''}</div>`;
  const meio = `${cliente}<section class="card"><div class="card-t">${ico('carrinho')} Itens da venda (${V.itens.length})${V.itens.length ? '<button type="button" class="lk" data-acao="limpar">Limpar</button>' : ''}</div>${linhas}
    <div class="tot-linha"><label class="cp"><span>Desconto (R$)</span><input class="inp" data-f="vdesc" inputmode="decimal" value="${esc(V.desconto)}"></label><div class="total-v"><span>Total</span><b>${brl(t.tot)}</b></div></div></section>
    <section class="card"><div class="card-t">${ico('cartao')} Forma de pagamento</div><div class="formas" role="radiogroup" aria-label="Forma de pagamento">${FORMAS.map(([v, n, ic]) => `<label><span class="fp-i">${ico(ic)}</span><span class="fp-n"><input type="radio" name="forma" value="${v}" data-f="vforma" ${V.forma === v ? 'checked' : ''}>${esc(n)}</span></label>`).join('')}</div>
    ${V.forma === 'pix' && t.tot > 0 ? pixBloco({ valor: t.tot, acaoRecebi: 'finalizar' }) : ''}<div class="btn-par"><button type="button" class="bt" data-acao="orcamento" ${V.itens.length ? '' : 'disabled'}>${ico('arquivo')} Salvar orçamento</button><button type="button" class="bt bt-pri" data-acao="finalizar" ${V.itens.length ? '' : 'disabled'}>${ico('check')} Finalizar venda</button></div>
    ${orcBloco}</section>`;
  return `<div class="pdv3"><div class="col">${esquerda}</div><div class="col">${meio}</div><div class="col">${lateral()}</div></div>`;
}

// coluna da direita: comissões do mês, estoque em atenção e movimento do caixa de hoje
function lateral() {
  const mes = iso(new Date()).slice(0, 7), hj = iso(new Date());
  const com = {}; S.D.comissoes.filter((c) => mesDe(c.data) === mes).forEach((c) => { com[c.profissional_id] = (com[c.profissional_id] || 0) + Number(c.valor); });
  const top = Object.entries(com).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const baixo = S.D.produtos.filter((x) => x.ativo && areaOk(x.area) && Number(x.estoque) <= Number(x.minimo)).sort((a, b) => Number(a.estoque) - Number(b.estoque)).slice(0, 3);
  const vh = S.D.vendas.filter((v) => v.status === 'paga' && diaDe(v.data) === hj); const fat = vh.reduce((s, v) => s + Number(v.total), 0);
  const ab = S.D.caixas.find((c) => !c.fechado_em);
  return `<section class="card"><div class="card-t">${ico('pessoas')} Comissões do mês<button type="button" class="lk" data-acao="aba" data-v="comissoes">Ver detalhes ${ico('seta')}</button></div>
    ${top.map(([id, v]) => { const pr = prof(id); return `<div class="lin rc-l">${fotoProf(pr, 'p')}<span class="rc-n"><b>${esc(pr?.nome || '')}</b><small>${esc(FUNCAO_PROF[pr?.funcao] || '')}</small></span><b>${brl(v)}</b></div>`; }).join('') || '<p class="vazio">Sem comissões neste mês.</p>'}</section>
  <section class="card"><div class="card-t">${ico('alerta')} Estoque em atenção<button type="button" class="lk" data-acao="aba" data-v="estoque">Ver estoque ${ico('seta')}</button></div>
    ${baixo.map((x) => `<div class="lin rc-l">${imgOu(x.foto, ICONE_CAT[catDe(x)])}<span class="rc-n"><b>${esc(x.nome)}</b></span><b class="vermelho">${esc(saldoEst(x))}</b><button type="button" class="bt bt-peq" data-acao="repor" data-id="${esc(x.id)}">${ico('mais')} Repor</button></div>`).join('') || '<p class="vazio">Nenhum produto abaixo do mínimo.</p>'}</section>
  <section class="card"><div class="card-t">${ico('caixa')} Movimento do caixa (hoje)</div>
    <div class="lin"><span>Vendas realizadas</span><b>${vh.length}</b></div><div class="lin"><span>Faturamento</span><b>${brl(fat)}</b></div><div class="lin"><span>Ticket médio</span><b>${brl(vh.length ? fat / vh.length : 0)}</b></div>
    <p class="caixa-st ${ab ? 'ok' : ''}">${ico(ab ? 'check' : 'i')} ${ab ? `Caixa aberto desde ${esc(horaBR(ab.aberto_em))}` : 'Caixa fechado: a venda segue normalmente'}</p></section>`;
}

function estoque() {
  const q = normal(E.busca); const hj = iso(new Date()), em30 = iso(new Date(Date.now() + 30 * 864e5));
  const ps = S.D.produtos.filter((p) => areaOk(p.area) && (!q || normal(p.nome).includes(q)) && (!E.so || (E.so === 'baixo' ? Number(p.estoque) <= Number(p.minimo) : p.validade && p.validade <= em30)));
  return `<div class="card"><div class="ag-barra"><label class="cp" style="flex:1;min-width:200px"><span>Buscar produto</span><input type="search" data-f="ebusca" value="${esc(E.busca)}"></label><label class="cp"><span>Mostrar</span><select data-f="eso"><option value="">Todos</option><option value="baixo" ${E.so === 'baixo' ? 'selected' : ''}>Estoque baixo</option><option value="vence" ${E.so === 'vence' ? 'selected' : ''}>Perto de vencer</option></select></label><button type="button" class="bt bt-pri" data-acao="novo-prod">${ico('mais')} Novo produto</button></div>
  <div class="tab-rolagem"><table class="t"><thead><tr><th>Produto</th><th>Área</th><th class="n">Estoque</th><th class="n">Mínimo</th><th>Validade</th><th class="n">Custo</th><th class="n">Preço</th><th></th></tr></thead><tbody>${ps.map((p) => { const baixo = Number(p.estoque) <= Number(p.minimo); const vence = p.validade && p.validade <= em30; return `<tr><td><b>${esc(p.nome)}</b><small class="sub">${esc(p.categoria || '')}</small></td><td>${esc({ loja: 'Loja', banho: 'Banho', clinica: 'Clínica' }[p.area])}</td><td><span class="rotulo ${baixo ? 'r-verm' : 'r-verde'}">${esc(saldoEst(p))}</span></td><td class="n">${esc(String(p.minimo))}</td><td>${p.validade ? `<span class="rotulo ${p.validade < hj ? 'r-verm' : vence ? 'r-amb' : ''}">${esc(dataBR(p.validade))}</span>` : ''}</td><td class="n">${brl(p.custo)}</td><td class="n">${brl(p.preco)}</td><td class="n"><button type="button" class="bt bt-peq" data-acao="repor" data-id="${esc(p.id)}">${ico('mais')} Repor</button> <button type="button" class="bt bt-peq" data-acao="entrada" data-id="${esc(p.id)}">${ico('mais')} Entrada</button> <button type="button" class="bt bt-peq" data-acao="edita-prod" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.nome)}">${ico('lapis')}</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="vazio">Nenhum produto.</td></tr>'}</tbody></table></div><p class="sub">Se a venda tiver mais itens do que o estoque, o Quíron deixa vender mesmo assim e o estoque fica negativo, para você acertar depois. O caixa nunca trava.</p></div>`;
}
function comissoes() {
  const mesesOpt = [...Array(12)].map((_, i) => iso(new Date(new Date().getFullYear(), new Date().getMonth() - i, 1)).slice(0, 7));
  const cs = S.D.comissoes.filter((c) => mesDe(c.data) === C.mes); const por = {};
  cs.forEach((c) => { const x = (por[c.profissional_id] ||= { base: 0, valor: 0, pend: 0, ids: [] }); x.base += Number(c.base); x.valor += Number(c.valor); if (!c.paga) { x.pend += Number(c.valor); x.ids.push(c.id); } });
  return `<div class="card"><div class="ag-barra"><label class="cp"><span>Mês</span><select data-f="cmes">${mesesOpt.map((v) => `<option value="${v}" ${C.mes === v ? 'selected' : ''}>${MESES[+v.slice(5) - 1]} de ${v.slice(0, 4)}</option>`).join('')}</select></label></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Profissional</th><th>Comissão</th><th class="n">Vendas base</th><th class="n">Comissão do mês</th><th class="n">A pagar</th><th></th></tr></thead><tbody>${Object.entries(por).map(([id, x]) => { const p = prof(id); return `<tr><td><b>${esc(p?.nome)}</b></td><td>${esc(String(p?.comissao_pct ?? ''))}%</td><td class="n">${brl(x.base)}</td><td class="n">${brl(x.valor)}</td><td class="n"><b>${brl(x.pend)}</b></td><td class="n">${x.ids.length ? (pode('equipe') ? `<button type="button" class="bt bt-peq" data-acao="pagar-com" data-id="${esc(id)}">Marcar como paga</button>` : '<span class="rotulo r-amb">Pendente</span>') : '<span class="rotulo r-verde">Paga</span>'}</td></tr>`; }).join('') || '<tr><td colspan="6" class="vazio">Sem comissões neste mês.</td></tr>'}</tbody></table></div><p class="sub">A comissão nasce na venda: percentual de cada profissional (Configurações) sobre o valor do item, já com o desconto proporcional.</p></div>`;
}
function caixa() {
  const aberto = S.D.caixas.find((c) => !c.fechado_em); const hj = iso(new Date());
  const desde = aberto ? new Date(aberto.aberto_em) : new Date(hj + 'T00:00:00'); const vs = S.D.vendas.filter((v) => v.status === 'paga' && new Date(v.data) >= desde);
  const por = (f) => vs.filter((v) => v.forma === f).reduce((s, v) => s + Number(v.total), 0);
  return `<div class="g-2"><section class="card"><div class="card-t">${ico('moedas')} Caixa ${aberto ? '<span class="rotulo r-verde">aberto</span>' : '<span class="rotulo r-cinza">fechado</span>'}</div>${aberto ? `<p>Aberto às ${esc(dataBR(aberto.aberto_em))} ${esc(horaBR(aberto.aberto_em))} com ${brl(aberto.valor_abertura)} de troco.</p>` : '<p>Abrir o caixa é opcional: você vende normalmente com ele fechado.</p>'}
  ${FORMAS.map(([f, n]) => `<div class="lin"><span>${n}</span><b>${brl(por(f))}</b></div>`).join('')}<div class="lin"><span>Total vendido</span><b>${brl(vs.reduce((s, v) => s + Number(v.total), 0))}</b></div>${aberto ? `<div class="lin"><span>Dinheiro esperado na gaveta</span><b>${brl(Number(aberto.valor_abertura) + por('dinheiro'))}</b></div>` : ''}
  <p>${aberto ? '<button type="button" class="bt bt-pri" data-acao="fechar-caixa">Fechar caixa</button>' : '<button type="button" class="bt bt-pri" data-acao="abrir-caixa">Abrir caixa</button>'}</p></section>
  <section class="card"><div class="card-t">${ico('arquivo')} Caixas anteriores</div>${S.D.caixas.filter((c) => c.fechado_em).map((c) => `<div class="lin"><span>${esc(dataBR(c.aberto_em))} ${esc(horaBR(c.aberto_em))}</span><b>${brl(c.valor_fechamento)}</b></div>`).join('') || '<p class="vazio">Nenhum fechamento ainda.</p>'}</section></div>${vendasCaixa(vs)}`;
}
// vendas pagas desde a abertura do caixa; só o dono cancela (com motivo), e o cancelamento devolve o estoque e tira a comissão
function vendasCaixa(vs) {
  const lista = [...vs].sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, 40);
  return `<section class="card" style="margin-top:16px"><div class="card-t">${ico('carrinho')} Vendas do caixa (${vs.length})</div>${lista.length ? lista.map((v) => `<div class="lin"><span>${esc(horaBR(v.data))} · ${esc(tutor(v.tutor_id)?.nome || 'Balcão')} · ${esc(FORMAS.find(([f]) => f === v.forma)?.[1] || v.forma)}</span><span><b>${brl(v.total)}</b>${pode('equipe') ? ` <button type="button" class="bt bt-peq" data-acao="cancelar-venda" data-id="${esc(v.id)}">Cancelar venda</button>` : ''}</span></div>`).join('') : '<p class="vazio">Nenhuma venda no caixa.</p>'}${pode('equipe') ? '' : '<p class="sub">Só o dono cancela venda paga.</p>'}</section>`;
}
export default {
  render({ q }) {
    if (q.get('ag')) { aba = 'venda'; carregarAgenda(q.get('ag')); }
    if (q.get('aba') && ['venda', 'estoque', 'comissoes', 'caixa'].includes(q.get('aba'))) aba = q.get('aba');
    const ab = S.D.caixas.find((c) => !c.fechado_em);
    const abas = [['venda', 'Venda', 'carrinho'], ['estoque', 'Estoque', 'caixa'], ['comissoes', 'Comissões', 'pessoas'], ['caixa', 'Caixa', 'moedas']];
    return `<div class="cab"><div><h1>PDV e estoque</h1><p>Vendas, controle de estoque e comissões.</p></div><div class="dir">
      <button type="button" class="bt" data-acao="abrir-caixa" ${ab ? 'disabled' : ''}>${ico('caixa')} Abrir caixa</button>
      <button type="button" class="bt" data-acao="fechar-caixa" ${ab ? '' : 'disabled'}>${ico('cadeado')} Fechar caixa</button>
      <button type="button" class="bt bt-pri" data-acao="novo-prod">${ico('mais')} Cadastrar produto</button></div></div>
      <div class="abas" role="tablist" aria-label="Seções do PDV">${abas.map(([v, n, icn]) => `<button type="button" role="tab" aria-selected="${aba === v}" data-acao="aba" data-v="${v}">${ico(icn)} ${esc(n)}</button>`).join('')}</div>${{ venda, estoque, comissoes, caixa }[aba]()}`;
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
    if (acaoPix(acao, el)) return;
    try {
      if (acao === 'aba') { aba = el.dataset.v; refazer(); }
      else if (acao === 'cat') { V.cat = el.dataset.v; refazer(); }
      else if (acao === 'add') {
        if (el.dataset.k === 'p') {
          const p = S.D.produtos.find((x) => x.id === id); const i = V.itens.find((x) => x.produto_id === id);
          if (Number(p.estoque) < (i ? i.qtd : 0) + 1) toast(`Sem estoque de ${p.nome}: a venda sai assim mesmo e o estoque fica negativo para ajustar depois.`);
          if (i) i.qtd++; else V.itens.push({ tipo: 'produto', produto_id: id, descricao: p.nome, area: p.area, qtd: 1, preco: Number(p.preco), profissional_id: null, foto: p.foto, ic: ICONE_CAT[catDe(p)] });
        } else {
          const s = servico(id); const x = preco(id, pet(V.pet));
          V.itens.push({ tipo: 'servico', servico_id: id, descricao: s.nome + (s.usa_tabela && pet(V.pet) ? ` (${pet(V.pet).nome})` : ''), area: s.area, qtd: 1, preco: x.preco, profissional_id: null, ic: s.area === 'banho' ? 'tesoura' : 'esteto' });
          if (s.usa_tabela && !V.pet) toast('Escolha o pet para o preço sair certo por porte e pelagem.');
        }
        refazer();
      }
      else if (acao === 'mais') {
        const i = V.itens[n]; const p = i.produto_id ? S.D.produtos.find((x) => x.id === i.produto_id) : null;
        if (p && Number(p.estoque) < i.qtd + 1) toast(`Sem estoque de ${p.nome}: a venda sai assim mesmo e o estoque fica negativo para ajustar depois.`);
        i.qtd++; refazer();
      }
      else if (acao === 'menos') { if (V.itens[n].qtd > 1) V.itens[n].qtd--; refazer(); }
      else if (acao === 'tira') { V.itens.splice(n, 1); refazer(); }
      else if (acao === 'limpar') { Object.assign(V, { itens: [], tutor: '', pet: '', desconto: '', ag: null }); refazer(); }
      else if (acao === 'finalizar' || acao === 'orcamento') {
        if (!V.itens.length) return; const t = totais(); const status = acao === 'orcamento' ? 'orcamento' : 'paga';
        el.disabled = true;
        await rpc('quiron_vender', { p_espaco: S.espaco, p_tutor: V.tutor || null, p_pet: V.pet || null, p_forma: V.forma, p_desconto: t.d, p_agenda: V.ag, p_status: status,
          p_itens: V.itens.map((i) => ({ tipo: i.tipo, produto_id: i.produto_id || null, servico_id: i.servico_id || null, descricao: i.descricao, area: i.area, qtd: i.qtd, preco: i.preco, profissional_id: i.profissional_id || null })) });
        await carregar(); toast(status === 'paga' ? `Venda de ${brl(t.tot)} lançada.` : 'Orçamento salvo.');
        Object.assign(V, { itens: [], tutor: '', pet: '', desconto: '', ag: null }); if (location.hash.includes('ag=')) history.replaceState(null, '', '#/pdv'); refazer();
      }
      else if (acao === 'virar') { el.disabled = true; await rpc('quiron_orcamento_vender', { p_venda: id, p_forma: V.forma }); await carregar(); toast('Orçamento virou venda.'); refazer(); }
      else if (acao === 'novo-prod' || acao === 'edita-prod') formProduto(S.D.produtos.find((x) => x.id === id));
      else if (acao === 'entrada') formEntrada(S.D.produtos.find((x) => x.id === id));
      else if (acao === 'repor') { const p = S.D.produtos.find((x) => x.id === id); if (p) formEntrada(p, qtdReposicao(p)); }
      else if (acao === 'pagar-com') { for (const c of S.D.comissoes.filter((x) => x.profissional_id === id && !x.paga && mesDe(x.data) === C.mes)) await alterar('comissoes', c.id, { paga: true }); toast('Comissões marcadas como pagas.'); refazer(); }
      else if (acao === 'cancelar-venda') { const v = S.D.vendas.find((x) => x.id === id); if (!v) return; janela({ titulo: 'Cancelar venda', salvar: 'Cancelar venda', corpo: `<p>Venda de ${brl(v.total)} às ${esc(horaBR(v.data))}. Ela fica no histórico como cancelada, o estoque volta e a comissão sai.</p>${campo('Motivo do cancelamento', 'motivo', '', { req: 1, max: 200 })}`, onSalvar: async (f) => { const m = f.motivo.value.trim(); if (!m) { toast('Escreva o motivo.', 'erro'); return false; } await rpc('quiron_cancelar_venda', { p_venda: v.id, p_motivo: m }); await carregar(); refazer(); toast('Venda cancelada. Estoque e comissão ajustados.'); } }); }
  else if (acao === 'abrir-caixa') janela({ titulo: 'Abrir caixa', salvar: 'Abrir caixa', corpo: campo('Troco inicial (R$)', 'v', '0', { extra: 'inputmode="decimal"' }), onSalvar: async (f) => { await inserir('caixas', { aberto_em: new Date().toISOString(), valor_abertura: numIn(f.v.value) }); refazer(); toast('Caixa aberto.'); } });
      else if (acao === 'fechar-caixa') { const c = S.D.caixas.find((x) => !x.fechado_em); if (!c) return; janela({ titulo: 'Fechar caixa', salvar: 'Fechar caixa', corpo: campo('Dinheiro contado na gaveta (R$)', 'v', '', { req: 1, extra: 'inputmode="decimal"' }), onSalvar: async (f) => { await alterar('caixas', c.id, { fechado_em: new Date().toISOString(), valor_fechamento: numIn(f.v.value) }); refazer(); toast('Caixa fechado.'); } }); }
    } catch (e) { falha(e); refazer(); }
  },
};
function formProduto(p) {
  const areas = [['loja', 'Loja'], ...(tem('banho') ? [['banho', 'Banho e tosa']] : []), ...(tem('clinica') ? [['clinica', 'Clínica']] : [])];
  janela({ titulo: p ? 'Editar produto' : 'Novo produto', salvar: 'Salvar produto', largura: 600,
    corpo: `${campo('Nome', 'nome', p?.nome, { req: 1, max: 120 })}<div class="grade2">${campo('Categoria', 'cat', p?.categoria, { max: 60 })}${seleciona('Área', 'area', areas, p?.area || 'loja')}</div><div class="grade3">${campo('Custo (R$)', 'custo', p ? String(p.custo).replace('.', ',') : '', { extra: 'inputmode="decimal"' })}${campo('Preço (R$)', 'preco', p ? String(p.preco).replace('.', ',') : '', { req: 1, extra: 'inputmode="decimal"' })}${campo('Mínimo', 'min', p?.minimo ?? 0, { tipo: 'number' })}</div><div class="grade2">${p ? '' : campo('Estoque inicial', 'est', 0, { tipo: 'number' })}${campo('Validade', 'val', p?.validade, { tipo: 'date' })}</div>${p ? `<label class="cp chk"><input type="checkbox" name="ativo" ${p.ativo ? 'checked' : ''}> Produto ativo</label>` : ''}`,
    onSalvar: async (f) => { const d = { nome: f.nome.value.trim(), categoria: f.cat.value.trim() || null, area: f.area.value, custo: numIn(f.custo.value), preco: numIn(f.preco.value), minimo: +f.min.value || 0, validade: f.val.value || null }; if (p) { d.ativo = f.ativo.checked; await alterar('produtos', p.id, d); } else { d.estoque = +f.est.value || 0; await inserir('produtos', d); } refazer(); toast('Produto salvo.'); } });
}
function formEntrada(p, sugerida = '') {
  janela({ titulo: `Entrada de estoque · ${p.nome}`, salvar: 'Registrar entrada', corpo: `<p>Estoque agora: <b>${esc(saldoEst(p))}</b></p>${campo('Quantidade que chegou', 'q', sugerida, { tipo: 'number', req: 1, extra: 'min="1" step="any"', dica: sugerida ? 'Sugestão: o dobro do mínimo menos o saldo. Pode mudar.' : '' })}${campo('Motivo ou nota', 'm', 'Compra', { max: 120 })}`,
    onSalvar: async (f) => { const q = +f.q.value; if (!(q > 0)) { toast('Informe uma quantidade maior que zero.', 'erro'); return false; } await alterar('produtos', p.id, { estoque: Number(p.estoque) + q }); await inserir('estoque_mov', { produto_id: p.id, tipo: 'entrada', qtd: q, motivo: f.m.value.trim() || null }, { cache: false }); refazer(); toast('Entrada registrada.'); } });
}
