// Quíron · PDV e estoque: venda com baixa de estoque, orçamento que vira venda, estoque com mínimo e validade, comissões e caixa. O caixa nunca trava a venda.
import { esc, brl, ico, iso, dataBR, dataHoraBR, horaBR, idade, normal, numIn, janela, campo, seleciona, toast, confirma, MESES, foneBR, FUNCAO_PROF } from './util.js?v=14';
import { S, tem, pet, tutor, servico, prof, inserir, alterar, rpc, rpcBruto, buscar, falha, carregar, preco, pode, erroAmigavel, novoId, ehErroDeRede, guardarVenda, filaVendas, enviarFila, mudaVenda, descartarVenda } from './dados.js?v=14';
import { refazer, fotoPet, fotoProf } from './forms.js?v=14';
import { depoisDaVenda, notasDaVenda } from './nota.js?v=14';
import { pixBloco, acaoPix } from './cobranca.js?v=14';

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
  const meio = `${filaCard()}${cliente}<section class="card"><div class="card-t">${ico('carrinho')} Itens da venda (${V.itens.length})${V.itens.length ? '<button type="button" class="lk" data-acao="limpar">Limpar</button>' : ''}</div>${linhas}
    <div class="tot-linha"><label class="cp"><span>Desconto (R$)</span><input class="inp" data-f="vdesc" inputmode="decimal" value="${esc(V.desconto)}"></label><div class="total-v"><span>Total</span><b>${brl(t.tot)}</b></div></div></section>
    <section class="card"><div class="card-t">${ico('cartao')} Forma de pagamento</div><div class="formas" role="radiogroup" aria-label="Forma de pagamento">${FORMAS.map(([v, n, ic]) => `<label><span class="fp-i">${ico(ic)}</span><span class="fp-n"><input type="radio" name="forma" value="${v}" data-f="vforma" ${V.forma === v ? 'checked' : ''}>${esc(n)}</span></label>`).join('')}</div>
    ${V.forma === 'pix' && t.tot > 0 ? pixBloco({ valor: t.tot, acaoRecebi: 'finalizar' }) : ''}<div class="btn-par"><button type="button" class="bt" data-acao="orcamento" ${V.itens.length ? '' : 'disabled'}>${ico('arquivo')} Salvar orçamento</button><button type="button" class="bt bt-pri" data-acao="finalizar" ${V.itens.length ? '' : 'disabled'}>${ico('check')} Finalizar venda</button></div>
    ${orcBloco}</section>`;
  return `<div class="pdv3"><div class="col">${esquerda}</div><div class="col">${meio}</div><div class="col">${lateral()}</div></div>`;
}

// ---------------------------------------------------------------- estoque por lote e validade
const MOVS = [['entrada', 'Entrada'], ['uso', 'Uso interno'], ['perda', 'Perda'], ['ajuste', 'Contagem']];
const MOV_TXT = { entrada: 'Entrada', venda: 'Venda', estorno: 'Venda cancelada', uso: 'Uso interno', perda: 'Perda', ajuste: 'Contagem' };
// lotes com saldo, o que vence antes primeiro (é a ordem em que a baixa acontece)
const lotesDe = (id) => (S.D.lotes || []).filter((l) => l.produto_id === id && Number(l.saldo) > 0).sort((a, b) => (a.validade ? 0 : 1) - (b.validade ? 0 : 1) || String(a.validade || '').localeCompare(String(b.validade || '')) || String(a.criado).localeCompare(String(b.criado)));
const diasAte = (d) => Math.round((new Date(d + 'T12:00:00') - new Date(iso(new Date()) + 'T12:00:00')) / 864e5);
const validadeTxt = (d) => { const n = diasAte(d); return n < 0 ? `vencido há ${-n} ${-n === 1 ? 'dia' : 'dias'}` : n === 0 ? 'vence hoje' : `vence em ${n} ${n === 1 ? 'dia' : 'dias'}`; };
const proxValidade = (id) => lotesDe(id).find((l) => l.validade)?.validade || null;
const pertoDeVencer = (id, em30 = iso(new Date(Date.now() + 30 * 864e5))) => { const v = proxValidade(id); return !!v && v <= em30; };

// coluna da direita: comissões do mês, estoque em atenção (baixo ou perto de vencer) e movimento do caixa de hoje
function lateral() {
  const mes = iso(new Date()).slice(0, 7), hj = iso(new Date()), em30 = iso(new Date(Date.now() + 30 * 864e5));
  const com = {}; S.D.comissoes.filter((c) => mesDe(c.data) === mes).forEach((c) => { com[c.profissional_id] = (com[c.profissional_id] || 0) + Number(c.valor); });
  const top = Object.entries(com).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const atencao = S.D.produtos.filter((x) => x.ativo && areaOk(x.area) && (Number(x.estoque) <= Number(x.minimo) || pertoDeVencer(x.id, em30))).sort((a, b) => Number(a.estoque) - Number(b.estoque)).slice(0, 4);
  const vh = S.D.vendas.filter((v) => v.status === 'paga' && diaDe(v.data) === hj); const fat = vh.reduce((s, v) => s + Number(v.total), 0);
  const ab = S.D.caixas.find((c) => !c.fechado_em);
  return `<section class="card"><div class="card-t">${ico('pessoas')} Comissões do mês<button type="button" class="lk" data-acao="aba" data-v="comissoes">Ver detalhes ${ico('seta')}</button></div>
    ${top.map(([id, v]) => { const pr = prof(id); return `<div class="lin rc-l">${fotoProf(pr, 'p')}<span class="rc-n"><b>${esc(pr?.nome || '')}</b><small>${esc(FUNCAO_PROF[pr?.funcao] || '')}</small></span><b>${brl(v)}</b></div>`; }).join('') || '<p class="vazio">Sem comissões neste mês.</p>'}</section>
  <section class="card"><div class="card-t">${ico('alerta')} Estoque em atenção<button type="button" class="lk" data-acao="aba" data-v="estoque">Ver estoque ${ico('seta')}</button></div>
    ${atencao.map((x) => { const falta = Number(x.estoque) <= Number(x.minimo); const v = proxValidade(x.id); const vence = pertoDeVencer(x.id, em30); return `<div class="lin rc-l">${imgOu(x.foto, ICONE_CAT[catDe(x)])}<span class="rc-n"><b>${esc(x.nome)}</b>${vence ? `<small class="vence-perto">${esc(validadeTxt(v))}</small>` : ''}</span>${falta ? `<b class="vermelho">${esc(saldoEst(x))}</b>` : ''}<button type="button" class="bt bt-peq" data-acao="${falta ? 'repor' : 'ver-prod'}" data-id="${esc(x.id)}">${falta ? ico('mais') + ' Repor' : 'Ver lotes'}</button></div>`; }).join('') || '<p class="vazio">Nada abaixo do mínimo nem perto de vencer.</p>'}</section>
  <section class="card"><div class="card-t">${ico('caixa')} Movimento do caixa (hoje)</div>
    <div class="lin"><span>Vendas realizadas</span><b>${vh.length}</b></div><div class="lin"><span>Faturamento</span><b>${brl(fat)}</b></div><div class="lin"><span>Ticket médio</span><b>${brl(vh.length ? fat / vh.length : 0)}</b></div>
    <p class="caixa-st ${ab ? 'ok' : ''}">${ico(ab ? 'check' : 'i')} ${ab ? `Caixa aberto desde ${esc(horaBR(ab.aberto_em))}` : 'Caixa fechado: a venda segue normalmente'}</p></section>`;
}

function estoque() {
  const q = normal(E.busca); const em30 = iso(new Date(Date.now() + 30 * 864e5));
  const ps = S.D.produtos.filter((p) => areaOk(p.area) && (!q || normal(p.nome).includes(q)) && (!E.so || (E.so === 'baixo' ? Number(p.estoque) <= Number(p.minimo) : pertoDeVencer(p.id, em30))));
  const linha = (p) => { const baixo = Number(p.estoque) <= Number(p.minimo); const v = proxValidade(p.id); const perto = pertoDeVencer(p.id, em30);
    return `<tr><td><button type="button" class="lk-n" data-acao="ver-prod" data-id="${esc(p.id)}"><b>${esc(p.nome)}</b></button><small class="sub">${esc(p.categoria || '')}</small></td><td>${esc({ loja: 'Loja', banho: 'Banho', clinica: 'Clínica' }[p.area])}</td><td class="n"><span class="rotulo ${baixo ? 'r-verm' : 'r-verde'}">${esc(saldoEst(p))}</span></td><td class="n">${Number(p.minimo) || 0}</td><td>${v ? `${esc(dataBR(v))}<small class="sub ${perto ? 'vence-perto' : ''}" style="display:block">${esc(validadeTxt(v))}</small>` : '<small class="sub">Sem validade</small>'}</td><td class="n">${brl(p.custo)}</td><td class="n">${brl(p.preco)}</td><td><div class="acoes-linha">${MOVS.map(([t, n]) => `<button type="button" class="bt bt-peq" data-acao="mov" data-tipo="${t}" data-id="${esc(p.id)}">${n}</button>`).join('')}<button type="button" class="bt bt-peq bt-ic" data-acao="edita-prod" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.nome)}">${ico('lapis')}</button></div></td></tr>`; };
  return `<div class="card"><div class="ag-barra"><label class="cp" style="flex:1;min-width:200px"><span>Buscar produto</span><input type="search" data-f="ebusca" value="${esc(E.busca)}"></label><label class="cp"><span>Mostrar</span><select data-f="eso"><option value="">Todos</option><option value="baixo" ${E.so === 'baixo' ? 'selected' : ''}>Estoque baixo</option><option value="vence" ${E.so === 'vence' ? 'selected' : ''}>Perto de vencer (30 dias)</option></select></label><button type="button" class="bt bt-pri" data-acao="novo-prod">${ico('mais')} Novo produto</button></div>
  <div class="tab-rolagem"><table class="t est-t"><thead><tr><th>Produto</th><th>Área</th><th class="n">Estoque</th><th class="n">Mínimo</th><th>Validade</th><th class="n">Custo</th><th class="n">Preço</th><th>Movimentar</th></tr></thead><tbody>${ps.map(linha).join('') || '<tr><td colspan="8" class="vazio">Nenhum produto neste filtro.</td></tr>'}</tbody></table></div></div>`;
}
// ficha do produto: lotes com saldo (na ordem da baixa) e o histórico de movimentos
async function verProduto(p) {
  if (!p) return; let movs = []; try { movs = await buscar('estoque_mov', (q) => q.eq('produto_id', p.id).order('criado', { ascending: false })); } catch (e) { falha(e); }
  const ls = lotesDe(p.id); const v0 = proxValidade(p.id);
  janela({ titulo: p.nome, semRodape: true, largura: 640, corpo: `<p>Estoque agora: <b>${esc(saldoEst(p))}</b>${v0 ? ` · próxima validade ${esc(dataBR(v0))}` : ''}</p>
    <div class="card-t">Lotes (o que vence antes sai primeiro)</div>
    <div class="tab-rolagem"><table class="t"><thead><tr><th>Lote</th><th>Validade</th><th class="n">Saldo</th></tr></thead><tbody>${ls.map((l) => `<tr><td>${esc(l.lote || 'Sem nome')}</td><td>${l.validade ? `${esc(dataBR(l.validade))} <small class="sub">${esc(validadeTxt(l.validade))}</small>` : '<small class="sub">Sem validade</small>'}</td><td class="n"><b>${Number(l.saldo)}</b></td></tr>`).join('') || '<tr><td colspan="3" class="vazio">Sem lotes com saldo.</td></tr>'}</tbody></table></div>
    <div class="card-t" style="margin-top:12px">Movimentos</div>
    <div class="tab-rolagem"><table class="t"><thead><tr><th>Quando</th><th>Tipo</th><th class="n">Quantidade</th><th>Motivo</th></tr></thead><tbody>${movs.slice(0, 60).map((m) => `<tr><td>${esc(dataHoraBR(m.criado))}</td><td>${esc(MOV_TXT[m.tipo] || m.tipo)}</td><td class="n">${Number(m.qtd) > 0 ? '+' : ''}${esc(Number(m.qtd))}</td><td>${esc(m.motivo || '')}</td></tr>`).join('') || '<tr><td colspan="4" class="vazio">Nenhum movimento.</td></tr>'}</tbody></table></div>
    <div class="btn-par" style="margin-top:12px"><button type="button" class="bt" data-fechar>Fechar</button></div>` });
}
// entrada, uso interno, perda e contagem: tudo pelo quiron_movimentar (o banco baixa pelos lotes que vencem antes)
const TIPO_MOV = {
  entrada: { t: 'Entrada no estoque', s: 'Registrar entrada', r: 'Quantidade que chegou', m: ['Motivo ou nota (opcional)', 'Compra', false], lote: true },
  uso: { t: 'Uso interno', s: 'Registrar uso', r: 'Quantidade usada', m: ['Para quê (opcional)', 'Uso interno', false], lote: false },
  perda: { t: 'Perda', s: 'Registrar perda', r: 'Quantidade perdida', m: ['Motivo da perda', '', true], lote: false },
  ajuste: { t: 'Contagem (ajuste)', s: 'Ajustar estoque', r: 'Quantidade contada agora', m: ['Motivo do ajuste', '', true], lote: true },
};
function formMov(p, tipo, sugerida = '') {
  if (!p || !TIPO_MOV[tipo]) return; const c = TIPO_MOV[tipo];
  janela({ titulo: `${c.t} · ${p.nome}`, salvar: c.s, corpo: `<p>Estoque agora: <b>${esc(saldoEst(p))}</b></p>${campo(c.r, 'q', sugerida, { tipo: 'number', req: 1, extra: 'min="0" step="any"', dica: tipo === 'ajuste' ? 'Conte na prateleira e informe o total. O sistema ajusta a diferença.' : sugerida ? 'Sugestão: o dobro do mínimo menos o saldo. Pode mudar.' : '' })}${c.lote ? `<div class="grade2">${campo('Lote (opcional)', 'lote', '', { max: 60 })}${campo('Validade (opcional)', 'val', '', { tipo: 'date' })}</div>` : ''}${campo(c.m[0], 'm', c.m[1], { max: 160, req: c.m[2] })}`,
    onSalvar: async (f) => {
      const q = numIn(f.q.value), motivo = f.m.value.trim();
      if (tipo === 'ajuste' ? !(q >= 0) : !(q > 0)) { toast(tipo === 'ajuste' ? 'Informe a quantidade contada.' : 'Informe uma quantidade maior que zero.', 'erro'); return false; }
      if (c.m[2] && !motivo) { toast('Escreva o motivo.', 'erro'); return false; }
      await rpc('quiron_movimentar', { p_produto: p.id, p_tipo: tipo, p_qtd: q, p_motivo: motivo || null, p_lote: f.lote?.value.trim() || null, p_validade: f.val?.value || null });
      await carregar(); refazer(); toast(`${c.t} registrada.`);
    } });
}

function comissoes() {
  const mesesOpt = [...Array(12)].map((_, i) => iso(new Date(new Date().getFullYear(), new Date().getMonth() - i, 1)).slice(0, 7));
  const cs = S.D.comissoes.filter((c) => mesDe(c.data) === C.mes); const por = {};
  cs.forEach((c) => { const x = (por[c.profissional_id] ||= { base: 0, valor: 0, pend: 0, ids: [] }); x.base += Number(c.base); x.valor += Number(c.valor); if (!c.paga) { x.pend += Number(c.valor); x.ids.push(c.id); } });
  return `<div class="card"><div class="ag-barra"><label class="cp"><span>Mês</span><select data-f="cmes">${mesesOpt.map((v) => `<option value="${v}" ${C.mes === v ? 'selected' : ''}>${MESES[+v.slice(5) - 1]} de ${v.slice(0, 4)}</option>`).join('')}</select></label></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Profissional</th><th>Comissão</th><th class="n">Vendas base</th><th class="n">Comissão do mês</th><th class="n">A pagar</th><th></th></tr></thead><tbody>${Object.entries(por).map(([id, x]) => { const p = prof(id); return `<tr><td><b>${esc(p?.nome)}</b></td><td>${esc(String(p?.comissao_pct ?? ''))}%</td><td class="n">${brl(x.base)}</td><td class="n">${brl(x.valor)}</td><td class="n"><b>${brl(x.pend)}</b></td><td class="n">${x.ids.length ? (pode('equipe') ? `<button type="button" class="bt bt-peq" data-acao="pagar-com" data-id="${esc(id)}">Marcar como paga</button>` : '<span class="rotulo r-amb">Pendente</span>') : '<span class="rotulo r-verde">Paga</span>'}</td></tr>`; }).join('') || '<tr><td colspan="6" class="vazio">Sem comissões neste mês.</td></tr>'}</tbody></table></div><p class="sub">A comissão nasce na venda: percentual de cada profissional (Configurações) sobre o valor do item, já com o desconto proporcional.</p></div>`;
}
function descontosDia() { const hj = iso(new Date()); const vs = S.D.vendas.filter((v) => v.status === 'paga' && diaDe(v.data) === hj && Number(v.desconto) > 0); return { n: vs.length, total: vs.reduce((t, v) => t + Number(v.desconto), 0) }; }
// cobranças de pacote ainda não confirmadas pelo recebedor
function pendentesConfirmacao() { const cs = S.D.cobrancas.filter((c) => c.status === 'pendente'); return { n: cs.length, total: cs.reduce((t, c) => t + Number(c.valor), 0) }; }
function resumoFechamento() { const pe = pendentesConfirmacao(), d = descontosDia(); return `<div class="lin"><span>Descontos dados hoje (${d.n} ${d.n === 1 ? 'venda' : 'vendas'})</span><b>${brl(d.total)}</b></div><div class="lin"><span>Pendente de confirmação</span><b>${brl(pe.total)}${pe.n ? ` · ${pe.n} ${pe.n === 1 ? 'cobrança' : 'cobranças'}` : ''}</b></div><p class="sub">Confira estes valores antes de fechar a gaveta.</p>`; }
function caixa() {
  const aberto = S.D.caixas.find((c) => !c.fechado_em); const hj = iso(new Date());
  const desde = aberto ? new Date(aberto.aberto_em) : new Date(hj + 'T00:00:00'); const vs = S.D.vendas.filter((v) => v.status === 'paga' && new Date(v.data) >= desde);
  const por = (f) => vs.filter((v) => v.forma === f).reduce((s, v) => s + Number(v.total), 0);
  const pe = pendentesConfirmacao(), desc = descontosDia();
  return `<div class="g-2"><section class="card"><div class="card-t">${ico('moedas')} Caixa ${aberto ? '<span class="rotulo r-verde">aberto</span>' : '<span class="rotulo r-cinza">fechado</span>'}</div>${aberto ? `<p>Aberto às ${esc(dataBR(aberto.aberto_em))} ${esc(horaBR(aberto.aberto_em))} com ${brl(aberto.valor_abertura)} de troco.</p>` : '<p>Abrir o caixa é opcional: você vende normalmente com ele fechado.</p>'}
  ${FORMAS.map(([f, n]) => `<div class="lin"><span>${n}</span><b>${brl(por(f))}</b></div>`).join('')}<div class="lin"><span>Total vendido</span><b>${brl(vs.reduce((t, v) => t + Number(v.total), 0))}</b></div>${aberto ? `<div class="lin"><span>Dinheiro esperado na gaveta</span><b>${brl(Number(aberto.valor_abertura) + por('dinheiro'))}</b></div>` : ''}
  <div class="lin"><span>Descontos dados hoje (${desc.n})</span><b>${brl(desc.total)}</b></div><div class="lin"><span>Pendente de confirmação</span><b>${brl(pe.total)}${pe.n ? ` · ${pe.n}` : ''}</b></div>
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
        const ref = novoId(), quando = new Date().toISOString(); // a mesma ref vale para a tentativa online e para o envio depois: não duplica
        const itensP = V.itens.map((i) => ({ tipo: i.tipo, produto_id: i.produto_id || null, servico_id: i.servico_id || null, descricao: i.descricao, area: i.area, qtd: i.qtd, preco: i.preco, profissional_id: i.profissional_id || null }));
        const args = { p_espaco: S.espaco, p_tutor: V.tutor || null, p_pet: V.pet || null, p_forma: V.forma, p_desconto: t.d, p_agenda: V.ag, p_status: status, p_ref: ref, p_quando: quando, p_itens: itensP };
        const r = navigator.onLine === false ? { error: { message: 'Failed to fetch' } } : await rpcBruto('quiron_vender', args);
        if (r.error && status === 'paga' && ehErroDeRede(r.error)) {
          guardarVenda({ ref, quando, tutor: V.tutor || null, pet: V.pet || null, forma: V.forma, desconto: t.d, agenda: V.ag || null, status, total: t.tot, itens: itensP.map((i) => ({ tipo: i.tipo, produto_id: i.produto_id, servico_id: i.servico_id, qtd: i.qtd, preco: i.preco, profissional_id: i.profissional_id })) });
          toast('Sem internet: a venda ficou guardada neste aparelho e vai para o banco quando a rede voltar.', 'erro');
          refazer();
        } else if (r.error) throw new Error(erroAmigavel(r.error));
        else { await carregar(); toast(status === 'paga' ? `Venda de ${brl(t.tot)} lançada.` : 'Orçamento salvo.'); if (status === 'paga') depoisDaVenda(typeof r.data === 'string' ? r.data : r.data?.id, t.tot); }
        Object.assign(V, { itens: [], tutor: '', pet: '', desconto: '', ag: null }); if (location.hash.includes('ag=')) history.replaceState(null, '', '#/pdv'); refazer();
      }
      else if (acao === 'virar') { el.disabled = true; await rpc('quiron_orcamento_vender', { p_venda: id, p_forma: V.forma }); await carregar(); toast('Orçamento virou venda.'); refazer(); }
      else if (acao === 'novo-prod' || acao === 'edita-prod') formProduto(S.D.produtos.find((x) => x.id === id));
      else if (acao === 'mov') formMov(S.D.produtos.find((x) => x.id === id), el.dataset.tipo);
      else if (acao === 'ver-prod') verProduto(S.D.produtos.find((x) => x.id === id));
      else if (acao === 'repor') { const p = S.D.produtos.find((x) => x.id === id); if (p) formMov(p, 'entrada', qtdReposicao(p)); }
      else if (acao === 'fila-tentar') { mudaVenda(id, { estado: 'espera', motivo: null }); const r = await enviarFila(); await carregar(); toast(resumoEnvio(r)); refazer(); }
      else if (acao === 'fila-descartar') { if (await confirma('Descartar esta venda? Ela não vai para o banco: o estoque e o caixa não mudam.', 'Descartar venda', true)) { descartarVenda(id); toast('Venda descartada.'); refazer(); } }
      else if (acao === 'pagar-com') { for (const c of S.D.comissoes.filter((x) => x.profissional_id === id && !x.paga && mesDe(x.data) === C.mes)) await alterar('comissoes', c.id, { paga: true }); toast('Comissões marcadas como pagas.'); refazer(); }
      else if (acao === 'cancelar-venda') { const v = S.D.vendas.find((x) => x.id === id); if (!v) return; janela({ titulo: 'Cancelar venda', salvar: 'Cancelar venda', corpo: `<p>Venda de ${brl(v.total)} às ${esc(horaBR(v.data))}. Ela fica no histórico como cancelada, o estoque volta e a comissão sai.</p>${notasDaVenda(v.id).some((n) => n.status === 'autorizada' && n.ambiente === 'producao') ? '<p class="aviso verm">Esta venda tem nota fiscal valendo. Cancele a nota antes, em Financeiro › Vendas.</p>' : ''}${campo('Motivo do cancelamento', 'motivo', '', { req: 1, max: 200 })}`, onSalvar: async (f) => { const m = f.motivo.value.trim(); if (!m) { toast('Escreva o motivo.', 'erro'); return false; } await rpc('quiron_cancelar_venda', { p_venda: v.id, p_motivo: m }); await carregar(); refazer(); toast('Venda cancelada. Estoque e comissão ajustados.'); } }); }
  else if (acao === 'abrir-caixa') janela({ titulo: 'Abrir caixa', salvar: 'Abrir caixa', corpo: campo('Troco inicial (R$)', 'v', '0', { extra: 'inputmode="decimal"' }), onSalvar: async (f) => { await inserir('caixas', { aberto_em: new Date().toISOString(), valor_abertura: numIn(f.v.value) }); refazer(); toast('Caixa aberto.'); } });
      else if (acao === 'fechar-caixa') { const c = S.D.caixas.find((x) => !x.fechado_em); if (!c) return; janela({ titulo: 'Fechar caixa', salvar: 'Fechar caixa', corpo: resumoFechamento() + campo('Dinheiro contado na gaveta (R$)', 'v', '', { req: 1, extra: 'inputmode="decimal"' }), onSalvar: async (f) => { await alterar('caixas', c.id, { fechado_em: new Date().toISOString(), valor_fechamento: numIn(f.v.value) }); refazer(); toast('Caixa fechado.'); } }); }
    } catch (e) { falha(e); refazer(); }
  },
};
function formProduto(p) {
  const areas = [['loja', 'Loja'], ...(tem('banho') ? [['banho', 'Banho e tosa']] : []), ...(tem('clinica') ? [['clinica', 'Clínica']] : [])];
  janela({ titulo: p ? 'Editar produto' : 'Novo produto', salvar: 'Salvar produto', largura: 600,
    corpo: `${campo('Nome', 'nome', p?.nome, { req: 1, max: 120 })}<div class="grade2">${campo('Categoria', 'cat', p?.categoria, { max: 60 })}${seleciona('Área', 'area', areas, p?.area || 'loja')}</div><div class="grade3">${campo('Custo (R$)', 'custo', p ? String(p.custo).replace('.', ',') : '', { extra: 'inputmode="decimal"' })}${campo('Preço (R$)', 'preco', p ? String(p.preco).replace('.', ',') : '', { req: 1, extra: 'inputmode="decimal"' })}${campo('Mínimo', 'min', p?.minimo ?? 0, { tipo: 'number' })}</div><div class="grade2">${p ? '' : campo('Estoque inicial', 'est', 0, { tipo: 'number' })}${campo('Validade', 'val', p?.validade, { tipo: 'date' })}</div>${p ? `<label class="cp chk"><input type="checkbox" name="ativo" ${p.ativo ? 'checked' : ''}> Produto ativo</label>` : ''}`,
    onSalvar: async (f) => { const d = { nome: f.nome.value.trim(), categoria: f.cat.value.trim() || null, area: f.area.value, custo: numIn(f.custo.value), preco: numIn(f.preco.value), minimo: +f.min.value || 0, validade: f.val.value || null }; if (p) { d.ativo = f.ativo.checked; await alterar('produtos', p.id, d); } else { const est = numIn(f.est.value); d.estoque = 0; const novo = await inserir('produtos', d); if (est > 0) await rpc('quiron_movimentar', { p_produto: novo.id, p_tipo: 'entrada', p_qtd: est, p_motivo: 'Estoque inicial' }); await carregar(); } refazer(); toast('Produto salvo.'); } });
}
// ---------------------------------------------------------------- venda sem internet: fila e resultado do envio
export function resumoEnvio(r) {
  const resta = filaVendas().length;
  const partes = [r.enviadas ? `${r.enviadas} ${r.enviadas === 1 ? 'venda enviada' : 'vendas enviadas'} ao banco.` : '', r.recusadas ? `${r.recusadas} ${r.recusadas === 1 ? 'recusada' : 'recusadas'} pelo banco: veja na lista.` : '', resta ? `${resta} ${resta === 1 ? 'continua guardada' : 'continuam guardadas'} neste aparelho.` : ''];
  return partes.filter(Boolean).join(' ') || 'Nada para enviar.';
}
function filaCard() {
  const f = filaVendas(); if (!f.length) return '';
  const total = f.reduce((t, v) => t + Number(v.total || 0), 0); const offline = navigator.onLine === false;
  return `<section class="card fila-card" role="status"><div class="card-t">${ico('caixa')} Vendas guardadas neste aparelho (${f.length})</div>
    <p class="sub">${offline ? 'Sem internet agora. ' : ''}Elas vão para o banco uma por vez quando a rede voltar. Total: ${esc(brl(total))}.</p>
    ${f.map((v) => `<div class="lin fila-l"><span><b>${esc(brl(v.total))}</b><small class="sub"> · ${esc(horaBR(v.quando))} · ${esc(FORMAS.find(([x]) => x === v.forma)?.[1] || v.forma)}</small>${v.estado === 'recusada' ? `<small class="fila-erro">Banco recusou: ${esc(v.motivo)}</small>` : '<small class="sub" style="display:block">Esperando a rede</small>'}</span><span class="cob-acoes">${v.estado === 'recusada' ? `<button type="button" class="bt bt-peq bt-pri" data-acao="fila-tentar" data-id="${esc(v.ref)}">Tentar de novo</button>` : ''}<button type="button" class="bt bt-peq" data-acao="fila-descartar" data-id="${esc(v.ref)}">Descartar</button></span></div>`).join('')}
  </section>`;
}
