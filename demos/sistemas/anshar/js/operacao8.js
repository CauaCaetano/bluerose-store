// Anshar · parte 8 (47-operacao8.sql): pedido de compra da equipe, produtividade, custos da OS, abastecimento, mínimo por local,
// equipamentos e EPI, ocorrências, compra recebida em partes, rota do dia e preço por BTU. Contas sem tela: operacao8-regras.js.
import { temposRf9 } from './refrigeracao9.js';
import { esc, ico, brl, hoje, maisDias, dataBR, dataCurta, horaBR, diaDe, janela, confirma, toast, plural, encolhe, qtdBR, num } from './util.js';
import { S, por, pode, tem, amigavel, nomePessoa, carregar } from './ponte.js';
import { desenhar } from './app.js';
import { avisos } from './avisos.js'; import { blocoCuidados } from './geral9.js';
import { ramo } from './perfil.js';
import { pertoPrimeiro } from './certificado-folha.js';
import { FONTES } from './geral6-regras.js';
import { CUSTOS, SIT_COMPRA, SIT_OC, SERVICOS_EQ, PROBLEMAS, repor, abaixoNoDeposito, consumo, consumoGeral, precoFaixa, textoReserva, faltaChegar } from './operacao8-regras.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="operacao8.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'operacao8.css'; document.head.append(l); }
FONTES.extra = 'Custos lançados na OS (pedágio, hora extra e outros) e compras da equipe feitas para ela.';

const aqui = (h) => location.hash.startsWith('#/' + h);
const cab = (t, dica, dir = '') => `<header class="cab"><div><h1>${t}</h1>${dica ? `<p class="dica">${dica}</p>` : ''}</div>${dir ? `<div class="cab-dir">${dir}</div>` : ''}</header>`;
const esperando = (t, st) => `${cab(t)}<p class="vazio">${st.erro ? esc(st.erro) : 'Carregando…'}</p>`;
const ler = (st, rota, f) => async () => { st.erro = ''; try { st.d = await f(); } catch (e) { st.erro = amigavel(e); st.d = null; } if (aqui(rota)) desenhar(true); };
const tabela = (cols, linhas) => `<div class="rola"><table class="tab p8-tab"><thead><tr>${cols.map(([n, d]) => `<th${d ? ' class="d"' : ''}>${n}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((v, i) => `<td${cols[i][1] ? ' class="d"' : ''} ${cols[i][0] ? `data-l="${cols[i][0]}"` : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const rpc = (n, a = {}) => S.api.rpc(n, a);
const emp = (a = {}) => ({ p_espaco: S.espaco, ...a });
const equipe = () => S.ctx.equipe || [];
const opEquipe = (sel, vazio) => `<option value="">${vazio}</option>${equipe().map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}`;
const horas = (min) => { const m = Math.round(Number(min) || 0); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const n2 = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const dec = (v) => String(v ?? '').trim() ? String(num(v)) : '';
const foto = async (f) => (f && f.size ? encolhe(f, 1280, 390000) : null);
const campoFoto = (nome, rotulo, obrig) => `<label>${rotulo}<input name="${nome}" type="file" accept="image/*" ${obrig ? 'required' : ''}></label>`;
function verFoto(url, titulo) {
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(url || ''))) return toast('Sem foto.', 'erro');
  janela({ titulo, botao: '', corpo: `<img class="p8-foto" src="${url}" alt="${esc(titulo)}">` });
}

// ================================================================ 1 · pedido de compra da equipe
const CP = { d: null, erro: '' };
const lerCP = ler(CP, 'compras-equipe', () => rpc('p8_compras', emp()));
function pedirCompra(P, depois) {
  janela({ titulo: P ? `Pedir compra para o pedido ${P.numero}` : 'Pedir uma compra', botao: 'Mandar para a gestão', corpo: `<label>O que precisa<input name="descricao" maxlength="200" required placeholder="Ex.: fita isolante e 2 abraçadeiras" autofocus></label>
    <div class="dois"><label>Quantidade<input name="qtd" inputmode="decimal" required value="1"></label><label>Valor estimado (total)<input name="valor" inputmode="decimal" required placeholder="R$"></label></div>
    <label>Motivo<input name="motivo" maxlength="300" required placeholder="Por que precisa"></label>${campoFoto('foto', 'Foto (se quiser)')}`,
    envia: async (f) => { await rpc('p8_compra_pedir', emp({ p: { pedido_id: P?.id || null, unidade_id: P?.unidade_id || S.unidade || null, descricao: f.descricao, motivo: f.motivo, qtd: dec(f.qtd), valor: dec(f.valor), foto: await foto(f.foto) } })); toast('Pedido mandado para a gestão'); zeraAv(); await depois(); } });
}
function responder(c, aprova, depois) {
  janela({ titulo: aprova ? 'Aprovar a compra' : 'Recusar a compra', botao: aprova ? 'Aprovar' : 'Recusar', perigo: !aprova, corpo: `<p>${esc(c.quem)} pede <b>${esc(c.descricao)}</b> (${brl(c.valor)}). Motivo: ${esc(c.motivo)}</p>
    ${aprova ? `<label>Valor aprovado<input name="valor" inputmode="decimal" required value="${String(c.valor).replace('.', ',')}"></label><p class="dica">Pode aprovar um valor menor.</p><label>Recado (se quiser)<input name="motivo" maxlength="300"></label>` : '<label>Motivo da recusa<input name="motivo" maxlength="300" required></label>'}`,
    envia: async (f) => { await rpc('p8_compra_responder', { p_id: c.id, p: { aprova, valor: aprova ? dec(f.valor) : null, motivo: f.motivo } }); toast(aprova ? 'Compra aprovada' : 'Compra recusada'); zeraAv(); await depois(); } });
}
function comprei(c, depois) {
  janela({ titulo: 'Informar o que comprou', botao: 'Registrar a compra', corpo: `<p><b>${esc(c.descricao)}</b>, aprovado ${brl(c.aprovado)}.</p>
    <div class="dois"><label>Valor pago<input name="valor" inputmode="decimal" required></label><label>Como pagou<select name="forma"><option value="bolso">Do meu bolso (a empresa devolve)</option><option value="pix">Pix da empresa</option><option value="dinheiro">Dinheiro da empresa</option><option value="debito">Débito da empresa</option><option value="credito">Crédito da empresa</option><option value="boleto">Boleto da empresa</option></select></label></div>
    ${campoFoto('foto', 'Foto da nota', true)}<label>Se passou do aprovado, por quê<input name="porque" maxlength="200"></label>
    <p class="dica">Vira uma despesa no Financeiro${c.numero ? ` e entra no custo do pedido ${c.numero}. Não lance o mesmo material de novo nos itens` : ''}.</p>`,
    envia: async (f) => { await rpc('p8_compra_comprei', { p_id: c.id, p: { valor: dec(f.valor), forma: f.forma, porque: f.porque, foto: await foto(f.foto) } }); toast('Compra registrada'); zeraAv(); if (S.D.lancamentos) await carregar('lancamentos').catch(() => {}); await depois(); } });
}
function linhaCompra(c, gestao) {
  const b = [];
  if (gestao && c.situacao === 'pendente') b.push(`<button class="bt bt-mini bt-pri" data-a="p8aprova" data-id="${c.id}">Aprovar</button><button class="bt bt-mini" data-a="p8recusa" data-id="${c.id}">Recusar</button>`);
  if (S.ctx.grava && c.situacao === 'aprovada' && (c.meu || gestao)) b.push(`<button class="bt bt-mini bt-pri" data-a="p8comprei" data-id="${c.id}">Comprei</button>`);
  if (S.ctx.grava && ['pendente', 'aprovada'].includes(c.situacao) && c.meu) b.push(`<button class="link" data-a="p8cancela" data-id="${c.id}">Cancelar</button>`);
  if (c.tem_foto) b.push(`<button class="link" data-a="p8foto" data-id="${c.id}" data-q="pedido">Ver foto</button>`);
  if (c.tem_nota) b.push(`<button class="link" data-a="p8foto" data-id="${c.id}" data-q="nota">Ver nota</button>`);
  return `<li class="p8-item"><div><b>${esc(c.descricao)}</b><small>${esc(qtdBR(c.qtd))} un, estimado ${brl(c.valor)} · ${esc(c.quem)}, ${dataCurta(c.criado)}${c.numero ? ` · <a href="#/pedido/${c.pedido_id}">pedido ${c.numero}</a>` : ''}</small><small>Motivo: ${esc(c.motivo)}</small>
    ${c.aprovado != null && c.situacao !== 'comprada' ? `<small>Aprovado: ${brl(c.aprovado)}${c.por ? ` por ${esc(c.por)}` : ''}</small>` : ''}${c.pago != null ? `<small>Pago: <b>${brl(c.pago)}</b>${c.forma === 'bolso' ? ' do bolso, falta devolver (veja A pagar)' : ''}</small>` : ''}${c.resposta ? `<small>${esc(c.resposta)}</small>` : ''}</div>
    <span class="etq p8-${c.situacao}">${SIT_COMPRA[c.situacao]}</span>${b.length ? `<span class="p8-bts">${b.join('')}</span>` : ''}</li>`;
}
const acoesCompraEq = (lista, depois) => {
  const c = (b) => lista().find((x) => x.id === b.dataset.id);
  return { p8aprova: (b) => responder(c(b), true, depois), p8recusa: (b) => responder(c(b), false, depois), p8comprei: (b) => comprei(c(b), depois),
    async p8cancela(b) { if (!(await confirma('Cancelar este pedido de compra?', c(b).descricao, 'Cancelar pedido'))) return; await rpc('p8_compra_cancelar', { p_id: b.dataset.id }); zeraAv(); await depois(); },
    async p8foto(b) { verFoto(await rpc('p8_compra_foto', { p_id: b.dataset.id, p_qual: b.dataset.q }), b.dataset.q === 'nota' ? 'Foto da nota' : 'Foto do pedido'); } };
};
const comprasEq = {
  entra() { CP.d = null; lerCP(); },
  render() {
    const T = 'Compras pedidas pela equipe';
    if (!CP.d) return esperando(T, CP);
    const d = CP.d, abertas = d.lista.filter((c) => ['pendente', 'aprovada'].includes(c.situacao)), resto = d.lista.filter((c) => !abertas.includes(c));
    return `${cab(T, d.todos ? 'O que a equipe pediu para comprar. Aprove, recuse ou aprove um valor menor. Depois quem pediu informa o valor pago e a foto da nota.' : 'Peça o que precisa. Depois de aprovado, informe o valor pago e a foto da nota.', S.ctx.grava ? `<button class="bt bt-pri" data-a="p8pedir">${ico('mais')}Pedir compra</button>` : '')}
    <section class="bloco-p"><h2>Em andamento <span>${abertas.length}</span></h2>${abertas.length ? `<ul class="p8-lista">${abertas.map((c) => linhaCompra(c, d.aprova)).join('')}</ul>` : '<p class="vazio">Nada esperando. Quando faltar material ou peça, toque em "Pedir compra".</p>'}</section>
    ${resto.length ? `<section class="bloco-p"><h2>Encerradas</h2><ul class="p8-lista">${resto.map((c) => linhaCompra(c, d.aprova)).join('')}</ul></section>` : ''}`;
  },
  acoes: { p8pedir: () => pedirCompra(null, lerCP), ...acoesCompraEq(() => CP.d.lista, () => lerCP()) },
};

// ================================================================ 2 · produtividade
const mesIni = () => hoje().slice(0, 8) + '01';
const PR = { d: null, erro: '', ini: mesIni(), fim: hoje() };
const lerPR = ler(PR, 'produtividade', () => rpc('p8_produtividade', emp({ p_ini: PR.ini, p_fim: PR.fim })));
const produtividade = {
  entra() { PR.d = null; lerPR(); },
  render() {
    const T = 'Produtividade da equipe';
    if (!PR.d) return esperando(T, PR);
    const d = PR.d, cols = [['Pessoa'], ['Horas trabalhadas', 1], ['Serviços concluídos', 1], ['Tempo médio', 1], ['Retornos em garantia', 1], ['Parados agora', 1], ...(d.ve_dinheiro ? [['Recebido', 1]] : [])];
    return `${cab(T, d.todos ? 'Uma linha por pessoa, pelo responsável de cada pedido.' : 'Os seus números no período.')}
    <form class="filtros" data-f="p8per"><label>De <input type="date" name="ini" value="${PR.ini}" required></label><label>Até <input type="date" name="fim" value="${PR.fim}" required></label><button class="bt">Ver</button></form>
    ${d.pessoas.length ? tabela(cols, d.pessoas.map((p) => [esc(p.nome), p.com_tempo ? `${horas(p.minutos)}<small>${p.com_tempo} de ${plural(p.concluidos, 'serviço', 'serviços')} com horário</small>` : '<small>sem horário marcado</small>', p.concluidos, p.media != null ? horas(p.media) : '', p.retornos, p.parados, ...(d.ve_dinheiro ? [brl(p.recebido)] : [])])) : '<p class="vazio">Ninguém com serviço neste período. Os números aparecem quando os pedidos têm responsável e são entregues.</p>'}
    ${temposRf9(PR.ini, PR.fim)}
    <section class="bloco-p p8-fontes"><h2>De onde vem cada número</h2><ul>
    <li><b>Horas trabalhadas:</b> soma do tempo entre "Marcar que cheguei" e "Marcar que saí" dos serviços entregues no período. Sem esses toques, usa o início e o fim do serviço. Só conta de 2 minutos a 3 dias.</li>
    <li><b>Serviços concluídos:</b> pedidos entregues no período em que a pessoa é a responsável. Venda de balcão não entra.</li>
    <li><b>Tempo médio:</b> horas trabalhadas divididas pelos serviços que têm horário.</li>
    <li><b>Retornos em garantia:</b> retornos abertos no período de serviços que essa pessoa fez.</li>
    <li><b>Parados agora:</b> na fila ou em andamento há 3 dias ou mais sem mudar de etapa, e sem data marcada para a frente. Vale para hoje, não para o período.</li>
    ${d.ve_dinheiro ? '<li><b>Recebido:</b> o que já entrou dos serviços entregues no período. Mensalidade de contrato não entra.</li>' : ''}</ul></section>`;
  },
  envia: { p8per: (f) => { PR.ini = f.ini; PR.fim = f.fim; PR.d = null; desenhar(true); return lerPR(); } },
};

// ================================================================ 4 · abastecimento
const AB = { d: null, erro: '' };
const lerAB = ler(AB, 'abastecimento', () => rpc('p8_abast', emp()));
function carroForm(c) {
  janela({ titulo: c ? 'Editar carro' : 'Novo carro', botao: 'Salvar carro', corpo: `<label>Apelido<input name="nome" required maxlength="60" value="${esc(c?.nome || '')}" placeholder="Ex.: Fiorino branca"></label><div class="dois"><label>Placa<input name="placa" maxlength="10" value="${esc(c?.placa || '')}"></label><label>Quem usa<select name="usuario">${opEquipe(c?.usuario, 'Vários ou ninguém')}</select></label></div>
    ${c ? `<label class="caixinha"><input type="checkbox" name="parar" ${c.ativo ? '' : 'checked'}><span>Não usar mais este carro</span></label>` : ''}`,
    envia: async (f) => { await rpc('p8_veiculo_salvar', emp({ p: { id: c?.id || null, nome: f.nome, placa: f.placa, usuario: f.usuario || null, ativo: !f.parar } })); toast('Carro salvo'); await lerAB(); } });
}
function abastecer() {
  const l = AB.d.carros.filter((c) => c.ativo); if (!l.length) throw new Error('Cadastre o carro primeiro.');
  const meu = l.find((c) => c.usuario === S.ctx.eu)?.id;
  janela({ titulo: 'Anotar abastecimento', botao: 'Salvar abastecimento', corpo: `<label>Carro<select name="veiculo">${l.map((c) => `<option value="${c.id}" ${c.id === meu ? 'selected' : ''}>${esc(c.nome)}${c.placa ? ` (${esc(c.placa)})` : ''}</option>`).join('')}</select></label>
    <div class="dois"><label>Litros<input name="litros" inputmode="decimal" required></label><label>Valor pago<input name="valor" inputmode="decimal" required placeholder="R$"></label></div>
    <div class="dois"><label>Hodômetro (km)<input name="hodometro" type="number" min="1" inputmode="numeric" required></label><label>Data<input name="dia" type="date" value="${hoje()}" max="${hoje()}" required></label></div>${campoFoto('foto', 'Foto do cupom (se quiser)')}<p class="dica">A conta do km por litro fica certa quando o tanque é enchido. Isto não lança conta no Financeiro.</p>`,
    envia: async (f) => { await rpc('p8_abastecer', emp({ p: { veiculo_id: f.veiculo, litros: dec(f.litros), valor: dec(f.valor), hodometro: f.hodometro, dia: f.dia, foto: await foto(f.foto) } })); toast('Abastecimento salvo'); await lerAB(); } });
}
const abastecimento = {
  entra() { AB.d = null; lerAB(); },
  render() {
    const T = 'Abastecimento e manutenção';
    if (!AB.d) return esperando(T, AB);
    const d = AB.d, g = consumoGeral(d.carros);
    return `${cab(T, 'Anote cada abastecimento com o hodômetro. O sistema faz o km por litro e o custo por km.', S.ctx.grava ? `${d.cuida ? `<button class="bt" data-a="p8carro">${ico('mais')}Novo carro</button>` : ''}<button class="bt bt-pri" data-a="p8abast">Anotar abastecimento</button>` : '')}
    ${d.ve_custo ? `<section class="bloco-p p8-km"><h2>Custo do km</h2><p>Configurado hoje: <b>${d.valor_km != null ? brl(d.valor_km) : 'nenhum'}</b>. Nos abastecimentos: <b>${g ? `${brl(g.custoKm)} por km` : 'precisa de 2 abastecimentos do mesmo carro'}</b>.</p>
      ${g && d.muda_km ? `<p><button class="bt" data-a="p8usakm" data-v="${g.custoKm}">Usar este valor</button></p><p class="dica">O real é só combustível. Se o seu valor inclui desgaste do carro, some por conta própria.</p>` : ''}</section>` : ''}
    ${d.carros.length ? d.carros.map((c) => { const k = consumo(c.registros); return `<section class="bloco-p${c.ativo ? '' : ' p8-parado'}"><h2>${esc(c.nome)}${c.placa ? ` <span>${esc(c.placa)}</span>` : ''}</h2><p class="dica">${c.pessoa ? `Usa: ${esc(c.pessoa)}. ` : ''}${k ? `${n2(k.kml)} km por litro e ${brl(k.custoKm)} por km, em ${n2(k.km)} km.` : 'Ainda sem média.'} ${d.cuida ? `<button class="link" data-a="p8carro" data-id="${c.id}">Editar</button>` : ''}</p>
      ${c.registros.length ? tabela([['Data'], ['Quem'], ['Litros', 1], ['Valor', 1], ['Hodômetro', 1], ['', 1]], [...c.registros].reverse().slice(0, 15).map((a) => [dataBR(a.dia), esc(a.quem), n2(a.litros), brl(a.valor), n2(a.hodometro), `<span class="p8-bts">${a.tem_foto ? `<button class="link" data-a="p8afoto" data-id="${a.id}">Cupom</button>` : ''}${S.ctx.grava && (a.meu || d.cuida) ? `<button class="link" data-a="p8aapaga" data-id="${a.id}">Apagar</button>` : ''}</span>`])) : '<p class="nada">Nenhum abastecimento.</p>'}${blocoCuidados(c)}</section>`; }).join('') : `<p class="vazio">Nenhum carro ainda. ${d.cuida ? 'Toque em "Novo carro" para começar.' : 'Peça à gestão para cadastrar o seu carro.'}</p>`}`;
  },
  acoes: {
    p8carro(b) { carroForm(AB.d.carros.find((c) => c.id === b.dataset.id)); }, p8abast: () => abastecer(),
    async p8usakm(b) { await rpc('km_valor', emp({ p_valor: Number(b.dataset.v) })); toast('Valor do km atualizado'); await lerAB(); },
    async p8afoto(b) { verFoto(await rpc('p8_abast_foto', { p_id: b.dataset.id }), 'Cupom'); },
    async p8aapaga(b) { if (!(await confirma('Apagar este abastecimento?', 'Ele sai da média do carro.', 'Apagar'))) return; await rpc('p8_abast_apagar', { p_id: b.dataset.id }); await lerAB(); },
  },
};

// ================================================================ 5 · mínimo por local e reposição
const MI = { d: null, erro: '', local: '' };
const lerMI = ler(MI, 'min-local', () => rpc('p8_minimos', emp({ p_unidade: S.unidade })));
function montar(localId) {
  const c = repor(MI.d).find((x) => x.id === localId), l = c.linhas.filter((x) => x.manda > 0);
  if (!l.length) throw new Error('O depósito não tem o que falta neste carro. Compre primeiro.');
  janela({ titulo: `Repor ${c.nome}`, botao: 'Levar para o carro', corpo: `${l.map((x) => `<label>${esc(x.nome)} (${esc(x.unidade)}), faltam ${qtdBR(x.falta)}<input name="q:${x.item_id}" inputmode="decimal" value="${String(x.manda).replace('.', ',')}"></label>`).join('')}<p class="dica">Já vem preenchido com o que falta e o depósito tem. Deixe vazio para não levar.</p>`,
    envia: async (f) => {
      const itens = Object.entries(f).filter(([k, v]) => k.startsWith('q:') && num(v) > 0).map(([k, v]) => ({ item_id: k.slice(2), qtd: num(v) })); if (!itens.length) throw new Error('Preencha pelo menos um produto.');
      await rpc('est_transferir', emp({ p: { local_id: localId, volta: false, itens, obs: 'Reposição pelo mínimo' } })); toast('Levado para o carro'); await lerMI(); } });
}
const minLocal = {
  entra() { MI.d = null; if (tem('estoque') && pode('estoque')) lerMI(); },
  render() {
    const T = 'Mínimo por local';
    if (!tem('estoque') || !pode('estoque')) return `${cab(T)}<p class="vazio">Esta tela é de quem cuida do estoque, nos planos com estoque.</p>`;
    if (!MI.d) return esperando(T, MI);
    const d = MI.d, g = S.ctx.grava, carros = repor(d), falta = carros.filter((c) => c.linhas.length), dep = abaixoNoDeposito(d), l = d.locais.find((x) => x.id === MI.local);
    return `${cab(T, 'Diga o mínimo do depósito e de cada carro. O que ficar abaixo aparece aqui.', `<a class="bt" href="#/estoque-locais">Estoque por local</a>`)}
    <section class="bloco-p"><h2>Repor nos carros</h2>${falta.length ? falta.map((c) => `<div class="p8-repor"><h3>${esc(c.nome)}${c.pessoa ? ` · ${esc(c.pessoa)}` : ''}</h3><ul class="curta">${c.linhas.map((x) => `<li><span>${esc(x.nome)}<small>tem ${qtdBR(x.tem)}, mínimo ${qtdBR(x.minimo)}${x.manda < x.falta ? `; depósito só tem ${qtdBR(x.manda)}` : ''}</small></span><b>faltam ${qtdBR(x.falta)} ${esc(x.unidade)}</b></li>`).join('')}</ul>${g ? `<button class="bt bt-pri" data-a="p8repor" data-id="${c.id}">Montar a transferência</button>` : ''}</div>`).join('') : '<p class="vazio">Nenhum carro abaixo do mínimo. Cadastre os mínimos abaixo.</p>'}</section>
    ${dep.length ? `<section class="bloco-p"><h2>Comprar para o depósito</h2><ul class="curta">${dep.map((x) => `<li><span>${esc(x.nome)}<small>tem ${qtdBR(x.tem)}, mínimo ${qtdBR(x.minimo)}</small></span><b>faltam ${qtdBR(x.falta)} ${esc(x.unidade)}</b></li>`).join('')}</ul></section>` : ''}
    <section class="bloco-p"><h2>Cadastrar os mínimos</h2><div class="filtros"><label>Onde<select data-p8loc><option value="">Depósito</option>${d.locais.map((x) => `<option value="${x.id}" ${x.id === MI.local ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label></div>
    ${d.itens.length ? `<form data-f="p8min"><div class="p8-mins">${d.itens.map((i) => `<label><span>${esc(i.nome)} <small>tem ${qtdBR(l ? i.locais?.[l.id] || 0 : i.deposito)} ${esc(i.unidade)}</small></span><input name="m:${i.id}" inputmode="decimal" value="${esc(String((l ? i.min?.[l.id] : i.min_deposito) ?? '').replace('.', ','))}" placeholder="sem mínimo" ${g ? '' : 'disabled'}></label>`).join('')}</div>${g ? '<button class="bt bt-pri" type="submit">Salvar mínimos</button>' : ''}</form>` : '<p class="vazio">Cadastre produtos com estoque controlado primeiro.</p>'}</section>`;
  },
  depois(t) { const s = t?.querySelector?.('[data-p8loc]'); if (s) s.onchange = () => { MI.local = s.value; desenhar(true); }; },
  envia: { async p8min(f) { await rpc('p8_minimos_salvar', emp({ p: { unidade_id: MI.d.unidade, local_id: MI.local || null, itens: Object.entries(f).filter(([k]) => k.startsWith('m:')).map(([k, v]) => ({ item_id: k.slice(2), minimo: dec(v) })) } })); toast('Mínimos salvos'); await lerMI(); } },
  acoes: { p8repor: (b) => montar(b.dataset.id) },
};

// ================================================================ 7 · equipamentos e EPI
const EQ = { d: null, erro: '', ferr: [] };
const lerEQ = ler(EQ, 'equip-epi', async () => {
  const d = await rpc('p8_equip', emp()); if (d.cuida && ramo() === 'refrigeracao') EQ.ferr = (await rpc('rf_ferramentas', emp()).catch(() => ({}))).lista?.filter((x) => x.ativo) || [];
  return d;
});
function equipForm(x) {
  const tipo = x?.tipo || 'equipamento';
  janela({ titulo: x ? 'Editar' : 'Nova ferramenta ou EPI', botao: 'Salvar', corpo: `<label>É<select name="tipo"><option value="equipamento" ${tipo === 'equipamento' ? 'selected' : ''}>Ferramenta ou instrumento</option><option value="epi" ${tipo === 'epi' ? 'selected' : ''}>EPI de uma pessoa</option></select></label>
    ${EQ.ferr.length ? `<label>Ferramenta já cadastrada<select name="ferramenta"><option value="">Nenhuma, escrever o nome</option>${EQ.ferr.map((f) => `<option value="${f.id}" ${f.id === x?.ferramenta_id ? 'selected' : ''}>${esc(f.nome)}${f.codigo ? ` (${esc(f.codigo)})` : ''}</option>`).join('')}</select></label>` : ''}
    <div class="dois"><label>Nome<input name="nome" maxlength="80" value="${esc(x?.nome || '')}" placeholder="Ex.: bomba de vácuo, luva, máscara"></label><label>Número ou código<input name="codigo" maxlength="40" value="${esc(x?.codigo || '')}"></label></div>
    <div class="dois"><label>Controlar<select name="servico">${Object.entries(SERVICOS_EQ).map(([k, n]) => `<option value="${k}" ${k === (x?.servico || 'manutencao') ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Próxima data<input type="date" name="proxima" required value="${esc(x?.proxima || '')}"></label></div>
    <div class="dois"><label>Repetir a cada (meses)<input name="cada" type="number" min="1" max="120" inputmode="numeric" value="${esc(x?.cada_meses || '')}"></label><label>De quem é<select name="usuario">${opEquipe(x?.usuario, 'Da empresa')}</select></label></div>
    <label>Observação<input name="obs" maxlength="300" value="${esc(x?.obs || '')}"></label>${x ? `<label class="caixinha"><input type="checkbox" name="parar" ${x.ativo ? '' : 'checked'}><span>Não usar mais</span></label>` : ''}`,
    envia: async (f) => { await rpc('p8_equip_salvar', emp({ p: { id: x?.id || null, tipo: f.tipo, ferramenta_id: f.ferramenta || null, nome: f.nome, codigo: f.codigo, servico: f.servico, proxima: f.proxima, cada_meses: f.cada, usuario: f.usuario || null, obs: f.obs, ativo: !f.parar } })); toast('Salvo'); zeraAv(); await lerEQ(); } });
}
function equipFeito(x) {
  janela({ titulo: `Registrar: ${x.nome}`, botao: 'Registrar', corpo: `<div class="dois"><label>Feito em<input type="date" name="feito" value="${hoje()}" max="${hoje()}" required></label><label>Próxima data<input type="date" name="proxima" ${x.cada_meses ? '' : 'required'}></label></div>${x.cada_meses ? `<p class="dica">Sem próxima data, soma ${plural(x.cada_meses, 'mês', 'meses')}.</p>` : ''}<label>O que foi feito<input name="obs" maxlength="300" placeholder="Ex.: calibrado, certificado 123"></label>`,
    envia: async (f) => { await rpc('p8_equip_feito', { p_id: x.id, p: { feito_em: f.feito, proxima: f.proxima, obs: f.obs } }); toast('Registrado'); zeraAv(); await lerEQ(); } });
}
const equipEpi = {
  entra() { EQ.d = null; lerEQ(); },
  render() {
    const T = 'Ferramentas e EPI';
    if (!EQ.d) return esperando(T, EQ);
    const d = EQ.d, lim = maisDias(d.hoje, 30);
    const quando = (x) => (!x.ativo ? '<span class="etq">Fora de uso</span>' : x.proxima < d.hoje ? `<span class="etq e-cancelado">Venceu ${dataBR(x.proxima)}</span>` : x.proxima <= lim ? `<span class="etq p8-pendente">Vence ${dataBR(x.proxima)}</span>` : dataBR(x.proxima));
    const bloco = (tipo, titulo) => { const l = d.lista.filter((x) => x.tipo === tipo); return `<section class="bloco-p"><h2>${titulo} <span>${l.length}</span></h2>${l.length ? tabela([['Item'], ['Controle'], ['De quem'], ['Próxima data'], ['', 1]], l.map((x) => [`${esc(x.nome)}${x.codigo ? `<small>${esc(x.codigo)}</small>` : ''}`, SERVICOS_EQ[x.servico], esc(x.pessoa || 'Empresa'), quando(x), `<span class="p8-bts">${d.cuida && x.ativo ? `<button class="bt bt-mini" data-a="p8feito" data-id="${x.id}">Registrar</button>` : ''}${x.hist.length ? `<button class="link" data-a="p8hist" data-id="${x.id}">Histórico</button>` : ''}${d.cuida ? `<button class="link" data-a="p8equip" data-id="${x.id}">Editar</button>` : ''}</span>`])) : `<p class="vazio">${d.cuida ? 'Nada cadastrado. Toque em "Novo".' : 'Nada no seu nome.'}</p>`}</section>`; };
    return `${cab(T, 'Manutenção, calibração e validade, com aviso no sino 30 dias antes.', d.cuida ? `<button class="bt bt-pri" data-a="p8equip">${ico('mais')}Novo</button>` : '')}${bloco('equipamento', 'Ferramentas e instrumentos')}${bloco('epi', 'EPI por pessoa')}`;
  },
  acoes: {
    p8equip(b) { equipForm(EQ.d.lista.find((x) => x.id === b.dataset.id)); }, p8feito(b) { equipFeito(EQ.d.lista.find((x) => x.id === b.dataset.id)); },
    p8hist(b) { const x = EQ.d.lista.find((y) => y.id === b.dataset.id); janela({ titulo: `Histórico: ${x.nome}`, botao: '', corpo: `<ul class="curta">${x.hist.map((h) => `<li><span>${dataBR(h.em)} · ${esc(h.por)}<small>${esc(h.obs || '')}</small></span><b>próxima ${dataBR(h.proxima)}</b></li>`).join('')}</ul>` }); },
  },
};

// ================================================================ 8 · ocorrências
const OC = { d: null, erro: '' };
const lerOC = ler(OC, 'ocorrencias', () => rpc('p8_ocorrencias', emp()));
// o: a ocorrência (editar) ou {cliente_id, pedido_id} (nova)
function ocForm(o, todas, depois) {
  const nova = !o?.id, edita = nova || todas, clis = (S.D.clientes || []).filter((c) => c.ativo);
  const peds = (cli) => (S.D.pedidos || []).filter((p) => p.cliente_id === cli).sort((a, b) => b.numero - a.numero).slice(0, 40);
  const opPed = (cli) => `<option value="">Nenhum</option>${o?.pedido_id && !peds(cli).some((p) => p.id === o.pedido_id) ? `<option value="${o.pedido_id}" selected>Pedido ${esc(o.numero || '')}</option>` : ''}${peds(cli).map((p) => `<option value="${p.id}" ${p.id === o?.pedido_id ? 'selected' : ''}>${p.numero} ${esc(p.titulo)}</option>`).join('')}`;
  janela({ titulo: nova ? 'Registrar reclamação' : 'Reclamação', botao: 'Salvar', corpo: `${edita ? `<label>Cliente<select name="cliente" required><option value="">Escolha</option>${clis.map((c) => `<option value="${c.id}" ${c.id === o?.cliente_id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
    <label>Pedido ligado<select name="pedido">${opPed(o?.cliente_id)}</select></label><label>O que houve<textarea name="descricao" rows="3" maxlength="1000" required>${esc(o?.descricao || '')}</textarea></label>
    <div class="dois"><label>Responsável<select name="responsavel">${opEquipe(o?.responsavel, 'Ninguém ainda')}</select></label><label>Prazo<input type="date" name="prazo" value="${esc(o?.prazo || '')}"></label></div>` : `<p><b>${esc(o.cliente || '')}</b>: ${esc(o.descricao)}</p>`}
    <label>Situação<select name="situacao">${Object.entries(SIT_OC).map(([k, n]) => `<option value="${k}" ${k === (o?.situacao || 'aberta') ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Solução<textarea name="solucao" rows="2" maxlength="1000" placeholder="Obrigatória para resolver">${esc(o?.solucao || '')}</textarea></label>`,
    aoAbrir: (j) => { const s = j.querySelector('[name=cliente]'); if (s) s.onchange = () => { j.querySelector('[name=pedido]').innerHTML = opPed(s.value); }; },
    envia: async (f) => { await rpc('p8_ocorrencia_salvar', emp({ p: { id: o?.id || null, cliente_id: f.cliente || o?.cliente_id || null, pedido_id: f.pedido || null, descricao: f.descricao || o?.descricao, responsavel: f.responsavel || null, prazo: f.prazo || null, situacao: f.situacao, solucao: f.solucao } })); toast(nova ? 'Reclamação registrada' : 'Salvo'); zeraAv(); await depois(); } });
}
const linhaOc = (o, hj, comCliente = true) => `<li class="p8-item"><div><b>${comCliente && o.cliente_id ? `<a href="#/cliente/${o.cliente_id}">${esc(o.cliente || 'Cliente')}</a>: ` : ''}${esc(o.descricao)}</b><small>${dataCurta(o.criado)}${o.numero ? ` · <a href="#/pedido/${o.pedido_id}">pedido ${o.numero}</a>` : ''} · ${o.responsavel_nome ? esc(o.responsavel_nome) : 'sem responsável'}${o.prazo ? ` · prazo ${dataBR(o.prazo)}` : ''}</small>${o.solucao ? `<small>Solução: ${esc(o.solucao)}</small>` : ''}</div>
  <span class="etq ${o.situacao === 'resolvida' ? 'e-concluido' : o.prazo && o.prazo < hj ? 'e-cancelado' : ''}">${SIT_OC[o.situacao]}</span><span class="p8-bts"><button class="bt bt-mini" data-a="p8oc" data-id="${o.id}">Abrir</button></span></li>`;
const ocorrencias = {
  entra() { OC.d = null; lerOC(); },
  render() {
    const T = 'Ocorrências';
    if (ramo() === 'dedetizacao') return `${cab(T)}<p class="vazio">Na dedetização, as reclamações ficam em <a href="#/dedet-reclamacoes">Reclamações</a>.</p>`;
    if (!OC.d) return esperando(T, OC);
    const d = OC.d, ab = d.lista.filter((o) => o.situacao !== 'resolvida'), ok = d.lista.filter((o) => o.situacao === 'resolvida');
    return `${cab(T, 'Reclamações de clientes, com responsável, prazo e o que foi feito.', d.pode && d.todas ? `<button class="bt bt-pri" data-a="p8ocnova">${ico('mais')}Registrar reclamação</button>` : '')}
    <section class="bloco-p"><h2>Em aberto <span>${ab.length}</span></h2>${ab.length ? `<ul class="p8-lista">${ab.map((o) => linhaOc(o, d.hoje)).join('')}</ul>` : '<p class="vazio">Nenhuma reclamação em aberto. Quando um cliente reclamar, registre aqui, no pedido ou na ficha dele.</p>'}</section>
    ${ok.length ? `<section class="bloco-p"><h2>Resolvidas</h2><ul class="p8-lista">${ok.slice(0, 50).map((o) => linhaOc(o, d.hoje)).join('')}</ul></section>` : ''}`;
  },
  acoes: { p8ocnova: () => ocForm(null, true, lerOC), p8oc(b) { ocForm(OC.d.lista.find((o) => o.id === b.dataset.id), OC.d.todas, lerOC); } },
};
// ficha do cliente
const CL = {};
async function lerCli(id) { CL[id] = null; try { CL[id] = await rpc('p8_ocorrencias', emp({ p_cliente: id })); } catch (e) { console.warn('ocorrências:', e.message); CL[id] = { lista: [] }; } if (aqui('cliente/' + id)) desenhar(true); }
export function blocoOcCli(c) {
  if (ramo() === 'dedetizacao') return '';
  if (CL[c.id] === undefined) lerCli(c.id);
  const d = CL[c.id]; if (!d || (!d.lista.length && !d.pode)) return '';
  return `<section class="bloco"><h2>Ocorrências <span>${d.lista.length}</span></h2>${d.lista.length ? `<ul class="p8-lista">${d.lista.map((o) => linhaOc(o, d.hoje, false)).join('')}</ul>` : '<p class="nada">Nenhuma reclamação deste cliente.</p>'}${d.pode && d.todas ? `<button class="link" data-a="p8ocli" data-id="${c.id}">Registrar reclamação</button>` : ''}</section>`;
}
export const acoesOcCli = {
  p8ocli(b) { ocForm({ cliente_id: b.dataset.id }, true, () => lerCli(b.dataset.id)); },
  p8oc(b) { const [id, d] = Object.entries(CL).find(([, x]) => x?.lista.some((o) => o.id === b.dataset.id)) || []; if (d) ocForm(d.lista.find((o) => o.id === b.dataset.id), d.todas, () => lerCli(id)); },
};

// ================================================================ 11 · preço por BTU e material reservado
let BTU = null, btuDe = null, RES = null, resEm = 0;
export function lerBTU(forca) {
  if (ramo() !== 'refrigeracao' || (!forca && btuDe === S.espaco)) return Promise.resolve();
  btuDe = S.espaco; return rpc('p8_btu', emp()).then((r) => { BTU = r || []; }).catch(() => { btuDe = null; });
}
const btuDoPedido = (P) => { const o = String(P?.objeto || '').toLowerCase(); return o ? (S.D.equipamentos || []).find((e) => e.cliente_id === P.cliente_id && String(e.nome).toLowerCase() === o)?.extra?.btu : null; };
export const precoDoAparelho = (itemId, cliente_id, objeto, atual) => precoFaixa(BTU, itemId, btuDoPedido({ cliente_id, objeto })) ?? atual;
// só mexe no preço que ninguém mudou à mão: o de catálogo ou o que veio da própria tabela
export function precoBtu(P, i) {
  const cat = Number(por('itens', i.item_id)?.preco); if (!i.item_id || (Number(i.preco) !== cat && Number(i.preco) !== i.p8auto)) return i;
  const v = precoFaixa(BTU, i.item_id, btuDoPedido(P));
  if (v != null) { if (v !== Number(i.preco)) toast(`Preço pelo BTU do aparelho: ${brl(v)}`); i.preco = v; i.p8auto = v; } else if (i.p8auto != null) { i.preco = cat; delete i.p8auto; }
  return i;
}
export const aplicaBtu = (P) => (P.itens || []).forEach((i) => precoBtu(P, i));
async function lerReservas(unidade, forca) {
  const k = unidade || S.unidade; if (!forca && RES?.k === k && Date.now() - resEm < 20000) return RES.l;
  RES = { k, l: await rpc('p8_reservado', emp({ p_unidade: k })).catch(() => []) }; resEm = Date.now(); return RES.l;
}
export async function avisaReserva(P, itemId) {
  const i = por('itens', itemId); if (!i || i.tipo !== 'produto' || !i.controla) return;
  const t = textoReserva(await lerReservas(P.unidade_id), itemId, P.id, i.nome, (P.itens || []).filter((x) => x.item_id === itemId).reduce((a, x) => a + Number(x.qtd), 0));
  if (t) toast(t, 'erro');
}
const PB = { d: null, erro: '' };
const lerPB = ler(PB, 'preco-btu', async () => { await lerBTU(true); return BTU; });
const precoBtuTela = {
  entra() { PB.d = null; lerPB(); },
  render() {
    const T = 'Preço por BTU';
    if (ramo() !== 'refrigeracao') return `${cab(T)}<p class="vazio">Esta tela é só da refrigeração.</p>`;
    if (!PB.d) return esperando(T, PB);
    const g = pode('gestao') && S.ctx.grava, serv = (S.D.itens || []).filter((i) => i.ativo && i.tipo === 'servico');
    return `${cab(T, 'O preço de cada serviço conforme o tamanho do aparelho. Entra sozinho no pedido quando o aparelho tem BTU cadastrado.')}
    ${serv.length ? `<div class="p8-grade">${serv.map((s) => { const f = PB.d.filter((x) => x.item_id === s.id); return `<section class="bloco-p"><h2>${esc(s.nome)}</h2><p class="dica">Sem faixa vale o preço do cadastro, ${brl(s.preco)}.</p>${f.length ? `<ul class="curta">${f.map((x) => `<li><span>Até ${n2(x.ate_btu)} BTU</span><b>${brl(x.preco)}</b></li>`).join('')}</ul>` : ''}${g ? `<button class="bt" data-a="p8faixas" data-id="${s.id}">${f.length ? 'Mudar faixas' : 'Pôr faixas'}</button>` : ''}</section>`; }).join('')}</div>` : '<p class="vazio">Cadastre os seus serviços em Produtos e serviços primeiro.</p>'}`;
  },
  acoes: {
    p8faixas(b) {
      const s = por('itens', b.dataset.id), atual = PB.d.filter((x) => x.item_id === s.id), L = atual.length ? [...atual, {}, {}] : [{ ate_btu: 12000 }, { ate_btu: 18000 }, { ate_btu: 24000 }, { ate_btu: 36000 }, {}, {}];
      janela({ titulo: `Faixas de BTU: ${s.nome}`, botao: 'Salvar faixas', corpo: `${L.map((x, i) => `<div class="dois"><label>Até (BTU)<input name="b${i}" type="number" min="1000" max="1000000" inputmode="numeric" value="${x.ate_btu || ''}"></label><label>Preço (R$)<input name="p${i}" inputmode="decimal" value="${x.preco ? String(x.preco).replace('.', ',') : ''}"></label></div>`).join('')}<p class="dica">Só as linhas com preço contam. Aparelho maior que a última faixa fica com o preço do cadastro.</p>`,
        envia: async (f) => { await rpc('p8_btu_salvar', emp({ p_item: s.id, p_faixas: L.map((_, i) => ({ ate_btu: f['b' + i], preco: dec(f['p' + i]) })).filter((x) => x.preco) })); toast('Faixas salvas'); await lerPB(); } });
    },
  },
};

// ================================================================ no pedido: compras da equipe, custos, material reservado, ocorrência
const PD = {};
async function lerPedido(P, k) {
  const d = PD[P.id] = { k, antes: PD[P.id] };
  const tenta = async (n, f) => { try { d[n] = await f(); } catch (e) { console.warn('%s:', n, e.message); } };
  await Promise.all([tenta('custos', () => rpc('p8_custos', { p_pedido: P.id })), tenta('compras', () => rpc('p8_compras', emp({ p_pedido: P.id }))),
    tenta('res', () => lerReservas(P.unidade_id, true)), ramo() !== 'dedetizacao' ? tenta('oc', () => rpc('p8_ocorrencias', emp({ p_pedido: P.id }))) : null, lerBTU()]);
  if (aqui('pedido/' + P.id)) desenhar(true);
}
const relerPedido = (P) => { delete PD[P.id]; desenhar(true); };
export function blocoP8(P) {
  if (!P?.id) return '';
  const k = `${P.id}|${P.etapa}|${P.responsavel}`; if (PD[P.id]?.k !== k) lerPedido(P, k);
  const d = PD[P.id].custos ? PD[P.id] : PD[P.id].antes; if (!d) return '';
  const c = d.custos, l = d.compras?.lista || [], g = S.ctx.grava, aberto = P.etapa !== 'cancelado';
  const avis = ['orcamento', 'fila', 'fazendo', 'pronto'].includes(P.etapa) ? [...new Set((P.itens || []).map((i) => i.item_id).filter(Boolean))].map((id) => textoReserva(d.res, id, P.id, por('itens', id)?.nome || 'Material', (P.itens || []).filter((x) => x.item_id === id).reduce((a, x) => a + Number(x.qtd), 0))).filter(Boolean) : [];
  const total = (c?.lista || []).reduce((a, x) => a + Number(x.valor), 0);
  return `<section class="bloco p8-bloco"><h2>Gastos e pendências</h2>${avis.map((t) => `<p class="aviso-p">${esc(t)}</p>`).join('')}
    ${c?.lista.length ? `<ul class="curta">${c.lista.map((x) => `<li><span>${CUSTOS[x.tipo]} ${brl(x.valor)}<small>${esc([x.obs, x.quem].filter(Boolean).join(' · '))}</small></span>${g && (x.meu || pode('gestao')) ? `<button class="link" data-a="p8custoTira" data-id="${x.id}">Tirar</button>` : ''}</li>`).join('')}</ul>${c.ve && total ? `<p class="dica">Custos deste serviço: ${brl(total)}. Entram no Resultado.</p>` : ''}` : ''}
    ${l.length ? `<ul class="p8-lista">${l.map((x) => linhaCompra(x, d.compras.aprova)).join('')}</ul>` : ''}
    ${(d.oc?.lista || []).length ? `<ul class="p8-lista">${d.oc.lista.map((o) => linhaOc(o, d.oc.hoje, false)).join('')}</ul>` : ''}
    <p class="p8-bts">${c?.pode ? '<button class="link" data-a="p8custo">Lançar custo</button>' : ''}${g && aberto ? '<button class="link" data-a="p8pedirOS">Pedir compra</button>' : ''}${d.oc?.pode && (d.oc.todas || P.responsavel === S.ctx.eu) && P.cliente_id ? '<button class="link" data-a="p8ocOS">Registrar reclamação</button>' : ''}</p></section>`;
}
export const acoesP8 = (getP) => ({
  p8custo() {
    const P = getP();
    janela({ titulo: `Custo do pedido ${P.numero}`, botao: 'Lançar custo', corpo: `<label>O que foi<select name="tipo">${Object.entries(CUSTOS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label>Valor (R$)<input name="valor" inputmode="decimal" required></label><label>Observação<input name="obs" maxlength="200"></label><p class="dica">Se você já anota os km deste serviço, não lance o combustível de novo.</p>`,
      envia: async (f) => { await rpc('p8_custo_salvar', { p_pedido: P.id, p: { tipo: f.tipo, valor: dec(f.valor), obs: f.obs } }); toast('Custo lançado'); relerPedido(P); } });
  },
  async p8custoTira(b) { const P = getP(); await rpc('p8_custo_apagar', { p_id: b.dataset.id }); relerPedido(P); },
  p8pedirOS() { const P = getP(); pedirCompra(P, async () => relerPedido(P)); },
  p8ocOS() { const P = getP(); ocForm({ cliente_id: P.cliente_id, pedido_id: P.id, numero: P.numero }, true, async () => relerPedido(P)); },
  p8oc(b) { const P = getP(), d = PD[P.id]?.oc; ocForm(d.lista.find((o) => o.id === b.dataset.id), d.todas, async () => relerPedido(P)); },
  ...acoesCompraEq(() => PD[getP().id]?.compras?.lista || [], async () => relerPedido(getP())),
});

// ================================================================ 9 · compra recebida em partes
export const botaoParte = (c) => (['aberta', 'enviada'].includes(c.etapa) ? `<button class="link" data-a="p8parte" data-id="${c.id}">Receber em partes</button>` : '')
  + (Object.keys(c.p8_recebido || {}).length ? `<button class="link" data-a="p8falta" data-id="${c.id}">O que veio e o que falta</button>` : '');
const nomeItem = (id) => por('itens', id)?.nome || 'Produto';
export const acoesCompraP8 = (depois) => ({
  p8parte(b) {
    const c = por('compras', b.dataset.id), l = faltaChegar(c);
    janela({ titulo: `Receber o pedido de compra ${c.numero}`, botao: 'Registrar o que chegou', largo: true, corpo: `${l.map((x, i) => `<fieldset class="p8-parte"><legend>${esc(nomeItem(x.item_id))}: pediu ${qtdBR(x.qtd)}, já veio ${qtdBR(x.veio)}, falta ${qtdBR(x.falta)}</legend>
      <label>Chegou bom agora<input name="q${i}" inputmode="decimal" value="${x.falta ? String(x.falta).replace('.', ',') : ''}"></label><div class="dois"><label>Problema<select name="t${i}"><option value="">Nenhum</option>${Object.entries(PROBLEMAS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label>Quantos com problema<input name="d${i}" inputmode="decimal"></label></div><label>Observação<input name="o${i}" maxlength="200"></label></fieldset>`).join('')}
      <label class="caixinha"><input type="checkbox" name="encerrar"><span>Não vem mais o que falta<small>Fecha o pedido de compra.</small></span></label>
      ${tem('financeiro') && pode('financeiro') ? '<label>Vencimento da conta do que chegou (vazio não lança conta)<input type="date" name="venc"></label>' : ''}<p class="dica">Entra no estoque só o que chegou bom.</p>`,
      envia: async (f) => {
        const itens = l.map((x, i) => ({ item_id: x.item_id, qtd: num(f['q' + i]), custo: x.custo || '' })).filter((x) => x.qtd > 0);
        const div = l.map((x, i) => ({ item_id: x.item_id, tipo: f['t' + i], qtd: dec(f['d' + i]), obs: f['o' + i] })).filter((x) => x.tipo);
        await rpc('receber_compra', { p_compra: c.id, p: { parcial: true, encerrar: !!f.encerrar, itens, divergencias: div, ...(f.venc ? { vencimento: f.venc, parcelas: 1 } : {}) } });
        toast('Recebimento registrado'); await depois();
      } });
  },
  async p8falta(b) {
    const c = por('compras', b.dataset.id), dv = await rpc('p8_diverg', { p_compra: c.id });
    janela({ titulo: `Pedido de compra ${c.numero}`, botao: '', corpo: `<ul class="curta">${faltaChegar(c).map((x) => `<li><span>${esc(nomeItem(x.item_id))}<small>pediu ${qtdBR(x.qtd)}, veio ${qtdBR(x.veio)}</small></span><b>${x.falta ? `falta ${qtdBR(x.falta)}` : 'completo'}</b></li>`).join('')}</ul>${dv.length ? `<h3>Problemas anotados</h3><ul class="curta">${dv.map((x) => `<li><span>${esc(x.nome)}: ${PROBLEMAS[x.tipo].toLowerCase()} (${qtdBR(x.qtd)})<small>${esc([x.obs, x.quem, dataBR(x.em)].filter(Boolean).join(' · '))}</small></span></li>`).join('')}</ul>` : ''}` });
  },
});

// ================================================================ 10 · rota do dia por distância (mesma conta da dedetização)
const RT = { dia: hoje(), k: null, erro: '' };
const lerRT = async () => { try { RT.k = await rpc('dedet6_coords', emp()); RT.erro = ''; } catch (e) { RT.k = {}; RT.erro = amigavel(e); } if (aqui('rota-dia')) desenhar(true); };
const ondeDe = (p) => { const c = RT.k?.[p.local_id] || RT.k?.[p.cliente_id]; return c ? [Number(c[0]), Number(c[1])] : null; };
const doDia = () => (S.D.pedidos || []).filter((p) => p.tipo === 'servico' && !['orcamento', 'cancelado'].includes(p.etapa) && p.agendado && diaDe(p.agendado) === RT.dia && (S.ctx.cargo !== 'tecnico' || p.responsavel === S.ctx.eu)).sort((a, b) => (a.agendado < b.agendado ? -1 : 1));
const endDe = (p) => p.endereco || por('clientes', p.cliente_id)?.endereco || '';
const mexeRota = () => S.ctx.grava && pode('mover') && S.ctx.cargo !== 'tecnico';
const rotaDia = {
  entra({ q }) { if (q?.get('d')) RT.dia = q.get('d'); RT.k = null; lerRT(); },
  render() {
    const T = 'Rota do dia';
    if (ramo() === 'dedetizacao') return `${cab(T)}<p class="vazio">A rota das aplicações fica em <a href="#/dedet-rota">Rota do dia da dedetização</a>.</p>`;
    if (!RT.k) return esperando(T, RT);
    const l = doDia(), grupos = [...new Set(l.map((p) => p.responsavel || ''))];
    return `${cab(T, 'Os serviços marcados por pessoa. Ordenar troca os horários entre eles, do mais perto da empresa em diante, em linha reta.')}
    <div class="filtros"><button class="bt" data-a="p8dia" data-v="-1">Dia anterior</button><b>${RT.dia === hoje() ? 'Hoje' : dataBR(RT.dia)}</b><button class="bt" data-a="p8dia" data-v="1">Próximo dia</button></div>
    ${!RT.k[S.espaco] && S.ctx.cargo !== 'tecnico' ? `<p class="aviso-p">Para ordenar, marque onde fica a empresa. ${pode('admin') && S.ctx.grava ? '<button class="link" data-a="p8aqui" data-alvo="empresa">Estou na empresa: marcar aqui</button>' : 'Peça ao dono para marcar.'}</p>` : ''}
    ${grupos.length ? grupos.map((id) => { const x = l.filter((p) => (p.responsavel || '') === id); return `<section class="bloco-p"><h2>${esc(id ? nomePessoa(id) : 'Sem responsável')} <span>${plural(x.length, 'serviço', 'serviços')}</span></h2>
      <p class="p8-bts">${mexeRota() && x.filter((p) => ['fila', 'fazendo'].includes(p.etapa)).length > 1 ? `<button class="bt" data-a="p8ordena" data-pessoa="${id}">Ordenar pela menor distância</button>` : ''}${x.length > 1 && x.every(endDe) ? `<a class="link" target="_blank" rel="noopener" href="${esc('https://www.google.com/maps/dir/' + x.map((p) => encodeURIComponent(endDe(p))).join('/'))}">Abrir o trajeto no mapa</a>` : ''}</p>
      <ol class="p8-rota">${x.map((p) => `<li><b>${horaBR(p.agendado)}</b> <a href="#/pedido/${p.id}">${esc(por('clientes', p.cliente_id)?.nome || p.titulo)}</a><small>${esc(p.titulo)}${endDe(p) ? ` · ${esc(endDe(p))}` : ''}</small>${ondeDe(p) ? '<small>local marcado</small>' : S.ctx.grava && (p.local_id || p.cliente_id) ? `<button class="link" data-a="p8aqui" data-alvo="${p.local_id || p.cliente_id}">Estou aqui: marcar o local</button>` : ''}</li>`).join('')}</ol></section>`; }).join('') : '<p class="vazio">Nenhum serviço marcado neste dia. Marque dia e hora no pedido e ele aparece aqui.</p>'}`;
  },
  acoes: {
    p8dia(b) { RT.dia = maisDias(RT.dia, Number(b.dataset.v)); desenhar(true); },
    async p8ordena(b) {
      const l = doDia().filter((p) => (p.responsavel || '') === b.dataset.pessoa && ['fila', 'fazendo'].includes(p.etapa)), r = pertoPrimeiro(RT.k[S.espaco], l, ondeDe);
      if (!r) throw new Error('Marque primeiro onde fica a empresa.');
      if (r.sem.length === l.length) throw new Error('Nenhum destes clientes tem o local marcado. Na visita, toque em "Estou aqui: marcar o local".');
      const horarios = l.map((p) => p.agendado); let n = 0;
      for (const [i, p] of r.ordem.entries()) if (p.agendado !== horarios[i]) { await rpc('remarcar', { p_pedido: p.id, p_quando: horarios[i], p_responsavel: p.responsavel }); n++; }
      await carregar('pedidos'); desenhar(true); toast(n ? `Rota ordenada. ${r.sem.length ? `${plural(r.sem.length, 'serviço sem local ficou', 'serviços sem local ficaram')} no fim. ` : ''}Avise os clientes se o horário mudou.` : 'A rota já estava na menor distância');
    },
    p8aqui(b) {
      if (!navigator.geolocation) throw new Error('Este aparelho não informa a localização.');
      const alvo = b.dataset.alvo === 'empresa' ? S.espaco : b.dataset.alvo;
      navigator.geolocation.getCurrentPosition(async (g) => { try { await rpc('dedet6_onde', emp({ p_alvo: alvo, p_lat: g.coords.latitude, p_lng: g.coords.longitude })); toast('Local marcado'); await lerRT(); } catch (e) { toast(amigavel(e), 'erro'); } },
        () => toast('Não deu para pegar a localização. Libere a localização para o navegador.', 'erro'), { enableHighAccuracy: true, timeout: 15000 });
    },
  },
};

// ================================================================ sino
let AV = null, avEm = 0, avDe = null;
function zeraAv() { avEm = 0; }
function lerAv() {
  if (!S.api || (avDe === S.espaco + S.ctx.eu && Date.now() - avEm < 60000)) return;
  avDe = S.espaco + S.ctx.eu; avEm = Date.now();
  (S.api.quieto || S.api).rpc('p8_avisos', emp()).then((r) => {
    AV = r; const b = document.querySelector('[data-sino] b'); if (!b) return; const n = avisos().filter((x) => x.novo).length; b.textContent = n > 9 ? '9+' : n; b.hidden = !n;
  }).catch(() => {});
}
(avisos.extra ||= []).push((poe, { h }) => {
  lerAv(); lerBTU(); if (!AV || avDe !== S.espaco + S.ctx.eu) return;
  for (const x of AV.pendentes.slice(0, 5)) poe('p8c' + x.id, `${x.quem} pede uma compra de ${brl(x.valor)}`, x.descricao, '#/compras-equipe', 1);
  for (const x of AV.respostas.slice(0, 3)) poe('p8r' + x.id + x.situacao, x.situacao === 'aprovada' ? `Compra aprovada: ${brl(x.valor)}` : 'Compra recusada', [x.descricao, x.motivo].filter(Boolean).join('. '), '#/compras-equipe', x.situacao === 'aprovada');
  if (AV.vencendo.length) poe('p8e' + h + AV.vencendo.length, plural(AV.vencendo.length, 'ferramenta ou EPI vencendo', 'ferramentas ou EPI vencendo'), AV.vencendo.slice(0, 3).map((x) => `${x.nome} ${dataCurta(x.proxima)}`).join(', '), '#/equip-epi', AV.vencendo.some((x) => x.proxima < h));
  if (AV.ocorrencias.length && ramo() !== 'dedetizacao') poe('p8o' + h + AV.ocorrencias.length, plural(AV.ocorrencias.length, 'reclamação para resolver', 'reclamações para resolver'), AV.ocorrencias.slice(0, 3).map((x) => x.cliente || 'Cliente').join(', '), '#/ocorrencias', AV.ocorrencias.some((x) => x.prazo && x.prazo < h));
});

// ================================================================ rotas, menus e demonstração
export const rotas = { 'compras-equipe': ['Compras da equipe', 'pedidos', comprasEq], produtividade: ['Produtividade', 'resultado', produtividade], 'rota-dia': ['Rota do dia', 'local', rotaDia], ocorrencias: ['Ocorrências', 'urgente', ocorrencias],
  abastecimento: ['Abastecimento', 'contas', abastecimento], 'equip-epi': ['Ferramentas e EPI', 'ajustes', equipEpi], 'min-local': ['Mínimo por local', 'itens', minLocal, 'estoque'], 'preco-btu': ['Preço por BTU', 'contas', precoBtuTela] };
const M = { cp: ['compras-equipe', 'Compras da equipe', 'pedidos'], pr: ['produtividade', 'Produtividade', 'resultado'], rt: ['rota-dia', 'Rota do dia', 'local'], oc: ['ocorrencias', 'Ocorrências', 'urgente'], ab: ['abastecimento', 'Abastecimento', 'contas'], eq: ['equip-epi', 'Ferramentas e EPI', 'ajustes'], mi: ['min-local', 'Mínimo por local', 'itens', 'estoque'], bt: ['preco-btu', 'Preço por BTU', 'contas'] };
export const menu = [M.rt, M.cp, M.oc, M.pr, M.ab, M.eq, M.bt];
export const financeiro = { rotas: {}, menu: [M.cp, M.ab] };
export const estoque = { rotas: {}, menu: [M.mi, M.cp] };
export const admin = { rotas: {}, menu: [] };

export async function demo(api, { ESPACO, id, qtos, db }) {
  const H = hoje(), dono = id(9, 0), T1 = qtos > 3 ? id(9, 3) : id(9, Math.min(1, qtos - 1));
  const como = async (uid, sql, a = []) => { await db.query("select set_config('app.uid', $1, false)", [uid]); try { return (await db.query(sql, a)).rows; } finally { await db.query("select set_config('app.uid', '', false)"); } };
  const parte = async (nome, f) => { try { await f(); } catch (e) { console.warn('Exemplo operação 8, %s:', nome, e.message); } };
  const rm = new URLSearchParams(globalThis.location?.search || '').get('ramo') || (await db.query('select ramo from ans_perfil where espaco = $1', [ESPACO])).rows[0]?.ramo || '';
  const de = (o) => o[rm] || o.outro;
  const os = (await db.query("select id, numero, etapa, cliente_id, responsavel from ans_pedidos where espaco = $1 and tipo = 'servico' and etapa in ('fila','fazendo','concluido') order by (responsavel = $2) desc nulls last, criado desc limit 40", [ESPACO, T1])).rows;
  const aberta = os.find((p) => p.etapa !== 'concluido'), feita = os.find((p) => p.etapa === 'concluido');
  const jpg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4ceLEfwAI/AN4oPdQ9AAAAABJRU5ErkJggg==';
  await parte('compras', async () => {
    const pedir = async (p) => (await como(T1, 'select ans_p8_compra_pedir($1, $2::jsonb) r', [ESPACO, JSON.stringify(p)]))[0].r;
    const [a, b, c] = de({ refrigeracao: [['Fita PVC e abraçadeiras', 62], ['Suporte para condensadora', 95], ['Dreno flexível, 5 metros', 38]], assistencia: [['Álcool isopropílico 1 litro', 42], ['Jogo de pontas para chave de precisão', 89], ['Adesivo para tampa de celular', 25]],
      dedetizacao: [['Luvas nitrílicas, caixa', 48], ['Bico de reposição do pulverizador', 36], ['Sacos para recolher iscas', 22]], outro: [['Fita isolante e abraçadeiras', 40], ['Broca para concreto', 35], ['Silicone de vedação', 28]] });
    await pedir({ pedido_id: aberta?.id || null, descricao: a[0], qtd: 1, valor: a[1], motivo: 'Acabou no carro' });
    const x = await pedir({ pedido_id: aberta?.id || null, descricao: b[0], qtd: 1, valor: b[1], motivo: 'Precisa para terminar o serviço' });
    await como(dono, 'select ans_p8_compra_responder($1, $2::jsonb)', [x, JSON.stringify({ aprova: true, valor: Math.round(b[1] * 0.9) })]);
    const y = await pedir({ pedido_id: feita?.id || null, descricao: c[0], qtd: 1, valor: c[1], motivo: 'Faltou na hora' });
    await como(dono, 'select ans_p8_compra_responder($1, $2::jsonb)', [y, JSON.stringify({ aprova: true })]);
    await como(T1, 'select ans_p8_compra_comprei($1, $2::jsonb)', [y, JSON.stringify({ valor: c[1], forma: 'bolso', foto: jpg })]);
  });
  await parte('custos', async () => {
    if (!feita) return;
    await como(dono, 'select ans_p8_custo_salvar($1, $2::jsonb)', [feita.id, JSON.stringify({ tipo: 'estacionamento', valor: 15 })]);
    await como(dono, 'select ans_p8_custo_salvar($1, $2::jsonb)', [feita.id, JSON.stringify({ tipo: 'pedagio', valor: 11.4 })]);
  });
  await parte('abastecimento', async () => {
    const v = (await como(dono, 'select ans_p8_veiculo_salvar($1, $2::jsonb) r', [ESPACO, JSON.stringify({ nome: 'Fiorino branca', placa: 'RBA4C21', usuario: T1 })]))[0].r;
    for (const [d, l, valor, h] of [[-24, 38, 231.8, 48210], [-13, 36.5, 224.48, 48642], [-3, 37.2, 228.78, 49075]]) await como(T1, 'select ans_p8_abastecer($1, $2::jsonb)', [ESPACO, JSON.stringify({ veiculo_id: v, dia: maisDias(H, d), litros: l, valor, hodometro: h })]);
  });
  await parte('mínimos', async () => {
    const [l] = (await db.query('select id, unidade_id from ans_est_locais where espaco = $1 and ativo order by criado limit 1', [ESPACO])).rows; if (!l) return;
    const its = (await db.query('select s.item_id, s.qtd from ans_est_local_saldos s where s.local_id = $1 order by s.item_id limit 3', [l.id])).rows;
    if (its.length) await como(dono, 'select ans_p8_minimos_salvar($1, $2::jsonb)', [ESPACO, JSON.stringify({ unidade_id: l.unidade_id, local_id: l.id, itens: its.map((x, i) => ({ item_id: x.item_id, minimo: Number(x.qtd) + (i < 2 ? 2 : 0) })) })]);
  });
  await parte('equipamentos', async () => {
    const eq = de({ refrigeracao: [['Bomba de vácuo', 'manutencao', 12, 18], ['Manifold digital', 'calibracao', 12, 90], ['Balança de gás', 'calibracao', 12, -4]], dedetizacao: [['Pulverizador costal 20 L', 'manutencao', 6, 12], ['Atomizador', 'manutencao', 6, 75]], assistencia: [['Estação de solda', 'manutencao', 6, 21], ['Multímetro de bancada', 'calibracao', 12, 120]], outro: [['Furadeira', 'manutencao', 12, 20], ['Escada de fibra', 'validade', 12, 140]] });
    const salva = (p) => como(dono, 'select ans_p8_equip_salvar($1, $2::jsonb)', [ESPACO, JSON.stringify(p)]);
    for (const [nome, servico, cada_meses, em] of eq) await salva({ tipo: 'equipamento', nome, servico, cada_meses, proxima: maisDias(H, em) });
    for (const [nome, em] of [['Luva de proteção', 25], [rm === 'dedetizacao' ? 'Respirador com filtro químico' : 'Óculos de proteção', 160]]) await salva({ tipo: 'epi', nome, servico: 'validade', usuario: T1, proxima: maisDias(H, em) });
  });
  if (rm !== 'dedetizacao') await parte('ocorrências', async () => {
    if (!feita?.cliente_id) return;
    await como(dono, 'select ans_p8_ocorrencia_salvar($1, $2::jsonb)', [ESPACO, JSON.stringify({ cliente_id: feita.cliente_id, pedido_id: feita.id, responsavel: T1, prazo: maisDias(H, 2),
      descricao: de({ refrigeracao: 'Cliente diz que o aparelho voltou a pingar dentro da sala.', assistencia: 'Cliente diz que o aparelho voltou a desligar sozinho.', outro: 'Cliente reclamou que o serviço ficou com um detalhe para acertar.' }) })]);
  });
  if (rm === 'refrigeracao') await parte('preço por BTU', async () => {
    const [s] = (await db.query("select id, preco from ans_itens where espaco = $1 and tipo = 'servico' and ativo and nome ilike '%limpeza%' order by nome limit 1", [ESPACO])).rows; if (!s) return;
    const p = Number(s.preco) || 200;
    await como(dono, 'select ans_p8_btu_salvar($1, $2, $3::jsonb)', [ESPACO, s.id, JSON.stringify([[12000, p], [24000, p + 60], [36000, p + 140], [60000, p + 260]].map(([ate_btu, preco]) => ({ ate_btu, preco })))]);
  });
}
