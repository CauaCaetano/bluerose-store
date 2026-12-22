// Anshar · refrigeração parte 5 (32-refrigeracao5.sql): o serviço avulso sem contrato no caminho.
// Tela "Avulsos e limpezas": abrir instalação, limpeza, carga de gás ou conserto em poucos toques (ou só o orçamento com link),
// e a lista "Limpezas vencendo" com o botão que abre o WhatsApp com a mensagem pronta.
// Na OS: lançar material quebrado (3,5 m, 0,8 kg), colher a assinatura e o comprovante com garantia (A4, 80 mm e WhatsApp).
// Na agenda: ligar, WhatsApp, mapa e "Estou a caminho" num toque. E a importação do histórico de manutenção de antes do Anshar.
// Regras sem tela em refrigeracao5-regras.js. Quem confere tudo é o banco.
import { marcaCaminho } from './refrigeracao9.js';
import { lerBTU, precoDoAparelho } from './operacao8.js';
import { esc, ico, brl, hoje, maisDias, dataBR, plural, janela, toast, zap, qtdBR, diaDe, num, confirma, baixarCSV } from './util.js';
import { S, por, pode, tem, carregar, nomePessoa, saldo, linkOrcamento, mensagens, alvo } from './ponte.js';
import { papel, linkMapa, enderecoUn } from './extra.js';
import { desenhar } from './app.js';
import { ramo } from './perfil.js';
import { DO_RAMO, MANTER, INICIO } from './perfil-regras.js';
import { cfgRf, lerCfgRf, poeCfgRf } from './refrigeracao-visita.js';
import { lerArquivo } from './importar-ler.js';
import { lembrarLimpeza, lerLembretes, resumoLembrete, textoBotaoLembra } from './refrigeracao6.js'; // parte 6: lembrete com resposta, uma vez por dia
import { AVULSOS, avulso, listaAvulso, tituloAvulso, servicoDoTipo, garantiaDe, tipoDoPedido, proximaLimpeza, MESES_LIMPEZA, quandoVence, textoLembrete, textoCaminho, qtdMaterial, atalhosQtd,
  comprovanteHTML, textoComprovante, CAMPOS_HIST, adivinharHist, montarHist, MODELO_HIST } from './refrigeracao5-regras.js';

// telas do ramo: só aparecem para refrigeração; "Avulsos e limpezas" nunca some do menu e vira atalho no início
Object.assign(DO_RAMO, { 'rf-avulso': 'refrigeracao' });
if (MANTER.refrigeracao && !MANTER.refrigeracao.includes('rf-avulso')) MANTER.refrigeracao.push('rf-avulso');
if (INICIO.refrigeracao && !INICIO.refrigeracao.atalhos.some((x) => x[1] === 'rf-avulso')) INICIO.refrigeracao.atalhos.splice(1, 0, ['Serviço avulso', 'rf-avulso', 'servicos']);

const eRefri = () => ramo() === 'refrigeracao';
const ABERTA = ['fila', 'fazendo', 'pronto'];
const vertudo = () => S.ctx.cargo !== 'tecnico' && !S.ctx.so_meus && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const vende = () => S.ctx.grava && pode('vender');
const soDig = (t) => String(t || '').replace(/\D/g, '');
// listas de conferência que a empresa mudou em Ajustes (as mesmas do refrigeracao.js)
const LS = { l: null, vez: null };
const listasSalvas = () => { if (!LS.l && !LS.vez && S.api && S.espaco) LS.vez = (S.api.quieto || S.api).rpc('rf_listas', { p_espaco: S.espaco }).then((r) => { LS.l = r || {}; }).catch(() => { LS.vez = null; }); return LS.l || {}; };

// ---------------------------------------------------------------- abrir um serviço avulso (ou só o orçamento, com link para o cliente aprovar)
export function novoAvulso(k0 = 'limpeza', { orc = false, cliente = null, aparelho = '' } = {}) {
  if (!vende()) throw new Error('O seu cargo não abre pedido. Peça para quem vende.');
  const cfg = cfgRf(), c0 = cliente ? por('clientes', cliente) : null, clis = (S.D.clientes || []).filter((c) => c.ativo !== false);
  const tecs = (S.ctx.equipe || []).filter((g) => g.cargo === 'tecnico' || (g.areas || []).includes('servicos')), preco = (k) => servicoDoTipo(k, S.D.itens || [])?.preco ?? '';
  const j = janela({ titulo: orc ? 'Orçamento avulso (link para o cliente aprovar)' : 'Novo serviço avulso', botao: orc ? 'Criar o orçamento' : 'Abrir o serviço', corpo: `
    <fieldset class="rf-esc"><legend>Serviço</legend><div class="rf-chips">${AVULSOS.map(([k, n]) => `<label class="rf-chip"><input type="radio" name="k" value="${k}" class="so-leitor" ${k === k0 ? 'checked' : ''}><b>${esc(n)}</b></label>`).join('')}</div></fieldset>
    <label>Cliente<input name="cli" list="rf-clis" required maxlength="120" autocomplete="off" value="${esc(c0?.nome || '')}" placeholder="Nome do cliente"></label><datalist id="rf-clis">${clis.slice(0, 3000).map((c) => `<option value="${esc(c.nome)}">${esc(c.telefone || '')}</option>`).join('')}</datalist>
    <div class="dois"><label>WhatsApp <small>(cliente novo)</small><input name="tel" inputmode="tel" maxlength="30" value="${esc(c0?.telefone || '')}"></label><label>Aparelho <small>(opcional)</small><input name="ap" list="rf-aps" maxlength="160" value="${esc(aparelho)}" placeholder="Ex.: Split 12.000 BTU (Sala)"></label></div><datalist id="rf-aps"></datalist>
    <label>Endereço<input name="end" maxlength="240" value="${esc(c0?.endereco || '')}"></label>
    ${orc ? '' : `<div class="dois"><label>Dia e hora<input type="datetime-local" name="quando"></label><label>Quem faz<select name="quem"><option value="">Escolher depois</option>${tecs.map((g) => `<option value="${g.id}">${esc(g.nome)}</option>`).join('')}</select></label></div>`}
    <div class="dois"><label>Valor do serviço (R$)<input name="valor" inputmode="decimal" value="${esc(String(preco(k0)).replace('.', ','))}"></label><label>Garantia (dias)<input name="gar" type="number" min="0" max="3650" inputmode="numeric" value="${garantiaDe(k0, cfg)}"></label></div>
    <p class="dica">${orc ? 'Depois de criar, toque em "Enviar orçamento": o cliente aprova pelo link, sem conta. Tubulação, gás e suporte entram como itens no pedido.' : 'A lista de conferência do tipo de serviço já vem pronta. Fotos, material, assinatura e o comprovante ficam na OS.'}</p>`,
  aoAbrir(d) {
    const f = d.querySelector('form'), aps = d.querySelector('#rf-aps'), cli = () => clis.find((c) => c.nome.toLowerCase() === f.cli.value.trim().toLowerCase());
    const poeCli = () => { const c = cli(); aps.innerHTML = c ? (S.D.equipamentos || []).filter((e) => e.cliente_id === c.id && !e.desativado).map((e) => `<option value="${esc(e.nome)}"></option>`).join('') : ''; if (c) { if (!f.tel.value) f.tel.value = c.telefone || ''; if (!f.end.value) f.end.value = c.endereco || ''; } };
    f.cli.addEventListener('change', poeCli); f.cli.addEventListener('input', poeCli); poeCli();
    f.querySelectorAll('[name=k]').forEach((r) => r.addEventListener('change', () => { f.valor.value = String(preco(r.value)).replace('.', ','); f.gar.value = garantiaDe(r.value, cfg); }));
  },
  async envia(d) {
    const k = d.k || k0, nome = String(d.cli || '').trim(); if (!nome) throw new Error('Escreva o nome do cliente.');
    let c = clis.find((x) => x.nome.toLowerCase() === nome.toLowerCase());
    if (!c) c = (await S.api.inserir('clientes', { nome, telefone: String(d.tel || '').trim() || null, endereco: String(d.end || '').trim() || null }))[0];
    else if (!c.telefone && String(d.tel || '').trim()) await S.api.alterar('clientes', c.id, { telefone: String(d.tel).trim() }).catch(() => {});
    const it = servicoDoTipo(k, S.D.itens || []), ap = String(d.ap || '').trim(); await lerBTU(); const v = num(d.valor) === Number(it?.preco) ? Number(precoDoAparelho(it.id, c.id, ap, num(d.valor))) : num(d.valor); // valor de catálogo: vale a faixa de BTU do aparelho
    if (v < 0) throw new Error('Confira o valor.');
    const id = await S.api.rpc('salvar_pedido', { p_espaco: S.espaco, p: { ref: crypto.randomUUID?.(), titulo: tituloAvulso(k, ap), tipo: 'servico', etapa: orc ? 'orcamento' : 'fila', unidade_id: S.unidade, cliente_id: c.id, responsavel: d.quem || null,
      agendado: d.quando ? new Date(d.quando).toISOString() : null, endereco: String(d.end || '').trim() || c.endereco || null, objeto: ap || null, duracao: k === 'instalacao' ? 180 : 60, garantia_dias: Math.max(0, Math.min(3650, Math.round(Number(d.gar) || 0))),
      desconto: 0, prioridade: false, lista: listaAvulso(k, listasSalvas()).map((t) => ({ t })), itens: v > 0 || it ? [{ item_id: it?.id || null, descricao: it?.nome || avulso(k)[2], qtd: 1, preco: v }] : [] } });
    await carregar('pedidos', 'clientes'); toast(orc ? 'Orçamento criado. Toque em "Enviar orçamento" para mandar o link.' : 'Serviço aberto'); location.hash = '#/pedido/' + id;
  } });
  return j;
}

// ---------------------------------------------------------------- tela "Avulsos e limpezas"
const A = { l: null, vez: 0, dias: 30, erro: '' };
async function lerLimpezas() { const v = ++A.vez; try { const [r] = await Promise.all([S.api.rpc('rf_limpezas', { p_espaco: S.espaco, p_dias: A.dias }), lerLembretes()]); if (v !== A.vez) return; A.l = r || { lista: [] }; A.erro = ''; } catch (e) { if (v === A.vez) { A.erro = e.message; A.l = { lista: [] }; } } if (location.hash.startsWith('#/rf-avulso')) desenhar(true); }
const linhaLimp = (x) => `<li class="rf-limp"><span><a href="#/cliente/${esc(x.cliente_id)}"><b>${esc(x.cliente)}</b></a><small>${esc(x.aparelho || 'Aparelhos do cliente')}</small><small>Última ${x.servico === 'instalacao' ? 'instalação' : 'limpeza'} em ${dataBR(x.feito)}${x.numero ? `, pedido ${esc(x.numero)}` : ''}</small><small class="${x.dias < 0 ? 'tarde' : ''}">${dataBR(x.vence)}, ${esc(quandoVence(Number(x.dias)))}</small>${x.lembrado_em ? `<small class="rf-lembrou">Lembrado ${plural(Number(x.vezes) || 1, 'vez', 'vezes')}, a última em ${dataBR(x.lembrado_em)}${x.lembrado_por ? ` por ${esc(x.lembrado_por)}` : ''}</small>` : ''}${resumoLembrete(x)}${x.aberto ? `<small><a href="#/pedido/${esc(x.aberto)}">Já tem limpeza aberta para este cliente</a></small>` : ''}</span>
  <span class="rf-limp-bt">${x.telefone && S.ctx.grava ? `<button class="bt bt-mini bt-pri" data-a="rfLembra" data-id="${esc(x.id)}">${ico('zap')}${textoBotaoLembra(x)}</button>` : x.telefone ? '' : '<small class="nada">sem WhatsApp</small>'}${vende() && !x.aberto ? `<button class="bt bt-mini" data-a="rfMarcaLimp" data-id="${esc(x.id)}">Marcar a limpeza</button>` : ''}${S.ctx.grava ? `<button class="link" data-a="rfAdia" data-id="${esc(x.id)}">Adiar</button><button class="link" data-a="rfDesiste" data-id="${esc(x.id)}">Não quer mais</button>` : ''}</span></li>`;
const telaAvulso = {
  entra(arg) { A.ver = arg?.q?.get('ver') || ''; if (A.ver === 'historico') return; A.l = null; A.erro = ''; listasSalvas(); if (vertudo()) lerLimpezas(); if (S.api && S.espaco) lerCfgRf().catch(() => {}); },
  render() {
    if (A.ver === 'historico') return telaHist.render(); // a importação do histórico mora aqui dentro: abre para quem abre os avulsos
    const cfg = cfgRf(), m = Number(cfg.limpeza_meses) || 6;
    const cab = `<header class="cab"><div><h1>Avulsos e limpezas</h1><p>Instalação, limpeza, carga de gás e conserto sem contrato no caminho. E as limpezas para lembrar o cliente.</p></div><div class="cab-dir">${pode('gestao') ? '<button class="bt" data-a="rfCfgAv">Prazos e garantias</button>' : ''}${S.ctx.grava && (pode('vendas') || pode('servicos') || pode('financeiro')) ? '<a class="bt" href="#/rf-avulso?ver=historico">Importar histórico</a>' : ''}</div></header>`;
    const novo = vende() ? `<section class="bloco-p rf-av-novo"><h2>Abrir serviço avulso</h2><div class="rf-av-bts">${AVULSOS.map(([k, n]) => `<button class="bt" data-a="rfNovo" data-k="${k}">${ico('mais')}${esc(n)}</button>`).join('')}<button class="bt bt-pri" data-a="rfNovo" data-k="instalacao" data-orc="1">${ico('zap')}Só orçamento, com link</button></div>
      <p class="dica">Garantia que já vem: instalação ${plural(Number(cfg.garantia_inst ?? 90), 'dia', 'dias')}, outros serviços ${plural(Number(cfg.garantia_serv ?? 90), 'dia', 'dias')}. Limpeza e instalação entregues marcam a próxima limpeza para ${plural(m, 'mês', 'meses')} depois.</p></section>` : '';
    if (!vertudo()) return `${cab}${novo}<p class="vazio">As suas visitas estão na agenda. A lista de limpezas é de quem cuida dos clientes.</p>`;
    const l = A.l?.lista || [], venc = l.filter((x) => Number(x.dias) < 0).length;
    const lista = !A.l ? '<p class="nada">Buscando as limpezas…</p>' : A.erro ? `<p class="erro">${esc(A.erro)}</p>` : l.length ? `<ul class="curta rf-limps">${l.map(linhaLimp).join('')}</ul>` : `<p class="vazio">Nenhuma limpeza vencendo ${A.dias ? `nos próximos ${A.dias} dias` : 'hoje'}. Ao entregar uma limpeza ou instalação avulsa, a próxima entra aqui sozinha.</p>`;
    return `${cab}${novo}<div class="tres-n"><div><b class="${venc ? 'deve' : ''}">${venc}</b><span>limpezas vencidas</span></div><div><b>${l.length - venc}</b><span>vencem ${A.dias ? `em até ${A.dias} dias` : 'hoje'}</span></div><div><b>${plural(m, 'mês', 'meses')}</b><span>entre uma limpeza e outra</span></div></div>
      <section class="bloco-p"><h2>Limpezas vencendo <span>${l.length}</span></h2><div class="troca" role="group" aria-label="Até quando">${[[0, 'Só vencidas e hoje'], [30, '30 dias'], [60, '60 dias'], [90, '90 dias']].map(([d, t]) => `<button data-a="rfDias" data-d="${d}" aria-pressed="${A.dias === d}">${t}</button>`).join('')}</div>${lista}</section>`;
  },
  acoes: {
    rfNovo(b) { novoAvulso(b.dataset.k, { orc: !!b.dataset.orc }); },
    rfDias(b) { A.dias = Number(b.dataset.d); A.l = null; desenhar(true); return lerLimpezas(); },
    rfLembra(b) { const x = (A.l?.lista || []).find((y) => y.id === b.dataset.id); if (x) return lembrarLimpeza(x, { depois: lerLimpezas, aoQuerer: () => { if (vende() && !x.aberto) novoAvulso('limpeza', { cliente: x.cliente_id, aparelho: x.aparelho || '' }); } }); },
    rfMarcaLimp(b) { const x = (A.l?.lista || []).find((y) => y.id === b.dataset.id); if (x) novoAvulso('limpeza', { cliente: x.cliente_id, aparelho: x.aparelho || '' }); },
    rfAdia(b) { const x = (A.l?.lista || []).find((y) => y.id === b.dataset.id); if (!x) return; janela({ titulo: `Adiar a limpeza de ${x.cliente}`, botao: 'Adiar', corpo: `<label>Lembrar de novo em<input type="date" name="data" required min="${hoje()}" max="${maisDias(hoje(), 400)}" value="${maisDias(x.vence > hoje() ? x.vence : hoje(), 30)}"></label>`, async envia(d) { await S.api.rpc('rf_limpeza_acao', { p_id: x.id, p: { acao: 'adiar', data: d.data } }); toast(`Fica para ${dataBR(d.data)}`); await lerLimpezas(); } }); },
    async rfDesiste(b) { const x = (A.l?.lista || []).find((y) => y.id === b.dataset.id); if (!x || !(await confirma(`${x.cliente} não quer mais o lembrete?`, 'Sai da lista. Volta sozinho quando entregar outra limpeza ou instalação para este cliente.', 'Tirar da lista'))) return; await S.api.rpc('rf_limpeza_acao', { p_id: x.id, p: { acao: 'desistiu' } }); toast('Tirado da lista'); await lerLimpezas(); },
    rfCfgAv() { editarPrazos(); },
  },
  muda(t) { if (A.ver === 'historico') telaHist.muda(t); },
};

// prazos: próxima limpeza e garantias (só a gestão)
export async function editarPrazos() {
  const c = await lerCfgRf(), m = Number(c.limpeza_meses) || 6;
  janela({ titulo: 'Prazos e garantias do serviço avulso', botao: 'Salvar', corpo: `<fieldset class="rf-esc"><legend>Próxima limpeza depois de uma limpeza ou instalação</legend><div class="rf-chips">${[...new Set([...MESES_LIMPEZA, m])].sort((a, b) => a - b).map((n) => `<label class="rf-chip"><input type="radio" name="meses" value="${n}" class="so-leitor" ${n === m ? 'checked' : ''}><b>${plural(n, 'mês', 'meses')}</b></label>`).join('')}</div></fieldset>
    <div class="dois"><label>Garantia da instalação (dias)<input name="gi" type="number" min="0" max="3650" required value="${Number(c.garantia_inst ?? 90)}"></label><label>Garantia dos outros serviços (dias)<input name="gs" type="number" min="0" max="3650" required value="${Number(c.garantia_serv ?? 90)}"></label></div>
    <p class="dica">A garantia já vem preenchida no serviço avulso novo e sai no comprovante. Pedido já aberto não muda.</p>`,
  async envia(d) { const r = await S.api.rpc('rf_config_salvar', { p_espaco: S.espaco, p: { limpeza_meses: Number(d.meses), garantia_inst: Number(d.gi), garantia_serv: Number(d.gs) } }); poeCfgRf(r); toast('Prazos salvos'); desenhar(true); } });
}

// ---------------------------------------------------------------- na OS (folha do pedido): bloco do serviço avulso
export function blocoAvulso(P) {
  if (!eRefri() || !P?.id || P.contrato_id || P.tipo !== 'servico') return '';
  const c = por('clientes', P.cliente_id), ab = ABERTA.includes(P.etapa), t = tipoDoPedido(P, P.itens || []), m = Number(cfgRf().limpeza_meses) || 6;
  const lanca = ab && S.ctx.grava && pode('mover') && (pode('vender') || P.responsavel === S.ctx.eu) && !(P.garantia_de && !P.garantia_cobra); // garantia sem cobrar: o material entra pelo bloco da garantia (parte 6)
  return `<section class="bloco rf-av"><h2>Serviço avulso</h2>${t ? `<p class="dica">${P.etapa === 'concluido' ? `Próxima limpeza: ${dataBR(proximaLimpeza(diaDe(P.concluido_em || hoje()), m))}.` : `Ao entregar, a próxima limpeza fica marcada para ${plural(m, 'mês', 'meses')} depois.`}</p>` : ''}<div class="pilha">
    ${lanca ? `<button class="bt" data-a="rfMaterial">${ico('mais')}Lançar material (m, kg)</button>` : ''}
    ${S.ctx.grava && P.etapa !== 'cancelado' ? `<button class="bt" data-a="assina">${ico('ok')}Colher a assinatura do cliente</button>` : ''}
    ${P.etapa !== 'orcamento' && P.etapa !== 'cancelado' ? `<button class="bt" data-a="rfComp">${ico('imprimir')}Comprovante com garantia</button>` : ''}
    ${c?.telefone ? `<button class="bt" data-a="rfLigaP">Ligar para o cliente</button>` : ''}</div></section>`;
}
export const acoesAvulso = (P) => ({ rfMaterial: () => material(P()), rfComp: () => comprovante(P()), rfLigaP: () => ligar(por('clientes', P().cliente_id)) });

// lançar o material usado: entra no pedido com o preço do cadastro e baixa do estoque quando o serviço é entregue
function material(p) {
  const mats = (S.D.itens || []).filter((i) => i.ativo && i.tipo === 'produto').sort((a, b) => a.nome.localeCompare(b.nome));
  if (!mats.length) throw new Error('Cadastre o material primeiro (Estoque, Produtos), com a unidade: m, kg, un.');
  const op = (i) => `<option value="${i.id}" data-un="${esc(i.unidade || 'un')}">${esc(i.nome)} (${esc(i.unidade || 'un')})${tem('estoque') && i.controla ? `, tem ${qtdBR(saldo(i.id, p.unidade_id))}` : ''}</option>`;
  janela({ titulo: 'Lançar material usado', botao: 'Lançar no pedido', corpo: `<p class="dica">Entra no pedido com o preço do cadastro e sai do estoque quando o serviço for entregue. Pode usar vírgula: 3,5 m de tubulação, 0,8 kg de gás.</p>
    <label>Material<select name="item" required>${mats.map(op).join('')}</select></label><label>Quantidade em <b data-un>${esc(mats[0].unidade || 'un')}</b><input name="qtd" inputmode="decimal" required maxlength="9" autocomplete="off" placeholder="Ex.: 3,5"></label><div class="rf-chips" data-at></div>`,
  aoAbrir(d) { const f = d.querySelector('form'), un = d.querySelector('[data-un]'), at = d.querySelector('[data-at]');
    const poe = () => { const u = f.item.selectedOptions[0]?.dataset.un || 'un'; un.textContent = u; at.innerHTML = atalhosQtd(u).map((q) => `<button type="button" class="rf-chip" data-q="${q}">${q} ${esc(u)}</button>`).join(''); at.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { f.qtd.value = b.dataset.q; }; }); };
    f.item.addEventListener('change', poe); poe(); },
  async envia(d) { const q = qtdMaterial(d.qtd); if (!q) throw new Error('Confira a quantidade: até 3 casas depois da vírgula, maior que zero.'); const it = por('itens', d.item);
    await S.api.rpc('rf_material', { p_pedido: p.id, p_itens: [{ item_id: d.item, qtd: q }] }); toast(`${qtdBR(q)} ${it?.unidade || ''} de ${it?.nome || 'material'} lançado`); await carregar('pedidos'); desenhar(); } });
}

// comprovante do serviço, com garantia: vê antes, imprime em A4 ou na bobina de 80 mm, ou manda o resumo pelo WhatsApp
async function dadosComp(p) {
  const c = por('clientes', p.cliente_id), itens = p.itens?.length ? p.itens : await S.api.listar('pedido_itens', { eq: { pedido_id: p.id }, ordem: [['ordem']] }).catch(() => []);
  const fs = await S.api.listar('fotos', { eq: { pedido_id: p.id }, cols: 'id,legenda', ordem: [['criado']] }).catch(() => []), as = [...fs].reverse().find((f) => f.legenda?.startsWith('Assinatura de '));
  const img = as ? (await S.api.listar('fotos', { eq: { id: as.id }, cols: 'id,foto' }).catch(() => []))[0]?.foto : null, t = tipoDoPedido(p, itens), base = diaDe(p.concluido_em || p.agendado || hoje());
  return { empresa: S.cfg.nome, documento: S.cfg.documento, logo: S.cfg.logo, ...enderecoUn(p.unidade_id), p, itens, cliente: c, tecnico: p.responsavel ? nomePessoa(p.responsavel) : '', lista: p.lista || [], base,
    proxima: t ? proximaLimpeza(base, Number(cfgRf().limpeza_meses) || 6) : '', assinatura: img, assinou: as?.legenda.slice(14) || '', unidades: Object.fromEntries(itens.map((i) => [i.item_id, por('itens', i.item_id)?.unidade || ''])), link: S.demo ? '' : linkOrcamento(p) };
}
const imprimir = (html, pp) => { document.getElementById('pg-rf-bobina')?.remove(); if (pp === '80') document.head.insertAdjacentHTML('beforeend', '<style id="pg-rf-bobina">@page { size: 80mm auto; margin: 3mm; }</style>'); window.addEventListener('afterprint', () => document.getElementById('pg-rf-bobina')?.remove(), { once: true }); papel(html); };
export async function comprovante(p) {
  const o = await dadosComp(p), tel = o.cliente?.telefone;
  const j = janela({ titulo: `Comprovante do serviço ${p.numero}`, largo: true, botao: '', corpo: `<div class="rf-acoes"><button type="button" class="bt bt-pri" data-cp="a4">${ico('imprimir')}A4 ou PDF</button><button type="button" class="bt" data-cp="80">${ico('imprimir')}Bobina 80 mm</button>${tel ? `<button type="button" class="bt" data-cp="zap">${ico('zap')}Mandar pelo WhatsApp</button>` : ''}<span class="dica">${o.assinatura ? `Assinado por ${esc(o.assinou)}.` : 'Sem assinatura ainda: colha na OS antes de imprimir.'} Não é nota fiscal.</span></div><div class="rf-previa">${comprovanteHTML(o)}</div>` });
  j.d.querySelectorAll('[data-cp]').forEach((b) => { b.onclick = () => { if (b.dataset.cp === 'zap') zap(tel, textoComprovante(o)); else imprimir(comprovanteHTML(o, { papel: b.dataset.cp }), b.dataset.cp); }; });
}

// ---------------------------------------------------------------- agenda e OS: 1 toque para ligar, WhatsApp, mapa e "Estou a caminho"
function ligar(c) { const n = soDig(c?.telefone); if (!n) throw new Error('Cadastre o telefone do cliente primeiro.'); location.href = 'tel:' + n; }
export function botoesToque(p) {
  if (!eRefri() || !ABERTA.includes(p.etapa) || p.tipo === 'balcao') return '';
  const c = por('clientes', p.cliente_id), end = p.endereco || c?.endereco, l = [];
  if (c?.telefone) l.push(`<button class="bt bt-mini" data-a="rfLiga" data-id="${esc(p.id)}" aria-label="Ligar para ${esc(c.nome)}">Ligar</button>`, `<button class="bt bt-mini" data-a="rfZap" data-id="${esc(p.id)}" aria-label="WhatsApp de ${esc(c.nome)}">${ico('zap')}WhatsApp</button>`);
  if (end) l.push(`<button class="bt bt-mini" data-a="rfMapa" data-id="${esc(p.id)}" aria-label="Abrir no mapa: ${esc(end)}">${ico('local')}Mapa</button>`);
  if (c?.telefone && S.ctx.grava && pode('mover')) l.push(`<button class="bt bt-mini bt-pri" data-a="rfCaminho" data-id="${esc(p.id)}">Estou a caminho</button>`);
  return l.length ? `<span class="rf-toque">${l.join('')}</span>` : '';
}
const pedidoDe = (b) => { const p = por('pedidos', b.dataset.id); if (!p) throw new Error('Pedido não encontrado.'); return p; };
export const acoesToque = {
  rfLiga: (b) => ligar(por('clientes', pedidoDe(b).cliente_id)),
  rfZap(b) { const p = pedidoDe(b), c = por('clientes', p.cliente_id); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.'); zap(c.telefone, `Olá, ${String(c.nome).split(' ')[0]}! Aqui é da ${S.cfg.nome}, sobre o serviço ${p.numero} (${p.titulo}).`); },
  rfMapa(b) { const p = pedidoDe(b), e = p.endereco || por('clientes', p.cliente_id)?.endereco; if (!e) throw new Error('Este serviço não tem endereço.'); open(linkMapa(e), '_blank', 'noopener'); },
  rfCaminho(b) { const p = pedidoDe(b), c = alvo(por('clientes', p.cliente_id), 'caminho'); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.'); let t = ''; try { t = mensagens(p).caminho; } catch { t = ''; } zap(c.telefone, t || textoCaminho({ cliente: c.nome, tecnico: p.responsavel ? nomePessoa(p.responsavel) : '', empresa: S.cfg.nome })); toast('WhatsApp aberto com a mensagem pronta'); marcaCaminho(p); },
};

// ---------------------------------------------------------------- importar o histórico de manutenção (planilha com data, aparelho e serviço)
const H = { nome: '', tab: null, temCab: true, mapa: {}, lendo: false, erro: '', indo: '', fim: null };
const zeraH = () => Object.assign(H, { nome: '', tab: null, temCab: true, mapa: {}, lendo: false, erro: '', indo: '', fim: null });
const podeImp = () => S.ctx.grava && (pode('vendas') || pode('servicos') || pode('financeiro'));
const dadosH = () => (H.temCab ? H.tab.slice(1) : H.tab), prontasH = () => montarHist(dadosH(), H.mapa, H.temCab ? 2 : 1);
async function abrirH(f) {
  if (f.size > 8 * 1024 * 1024) { toast('Arquivo grande demais (mais de 8 MB). Divida a planilha em partes.', 'erro'); return; }
  Object.assign(H, { nome: f.name, tab: null, erro: '', fim: null, lendo: true }); desenhar(true);
  try { const r = await lerArquivo(f.name, await f.arrayBuffer()); if (!r.linhas.length) throw new Error('A planilha está vazia.'); if (r.linhas.length > 20001) throw new Error('Mande até 20000 linhas por vez.'); H.tab = r.linhas; H.mapa = adivinharHist(r.linhas[0]); H.temCab = Object.keys(H.mapa).length > 0; if (!H.temCab) H.mapa = {}; } catch (e) { H.erro = e.message || String(e); }
  H.lendo = false; desenhar(true);
}
const telaHist = {
  render() {
    const cab = `<header class="cab"><div><h1>Importar histórico de manutenção</h1><p>As manutenções de antes do Anshar (data, cliente, aparelho e serviço). A ficha do aparelho já começa com o passado, e a última limpeza já marca a próxima.</p></div><div class="cab-dir"><a class="bt" href="#/rf-avulso">Avulsos e limpezas</a></div></header>`;
    if (!podeImp()) return `${cab}<p class="vazio">A sua conta não cadastra clientes. Quem libera é o administrador.</p>`;
    if (H.fim) { const r = H.fim; return `${cab}<section class="bloco-p imp-bloco" role="status"><h2>Pronto: confira o que entrou</h2><ul class="imp-conta grande"><li><b>${r.entraram}</b> ${r.entraram === 1 ? 'manutenção no histórico' : 'manutenções no histórico'}</li><li><b>${r.clientes}</b> ${r.clientes === 1 ? 'cliente novo' : 'clientes novos'}</li><li><b>${r.aparelhos}</b> ${r.aparelhos === 1 ? 'aparelho novo' : 'aparelhos novos'}</li><li><b>${r.repetidos}</b> já estavam (não entraram de novo)</li><li><b class="${r.pulados ? 'deve' : ''}">${r.pulados}</b> ${r.pulados === 1 ? 'linha ignorada' : 'linhas ignoradas'}</li></ul>
      ${r.motivos.length ? `<h3>Por que não entraram</h3><div class="rola"><table class="tab"><thead><tr><th>Linha</th><th>Por quê</th></tr></thead><tbody>${r.motivos.slice(0, 50).map((x) => `<tr><td data-l="Linha">${x.linha}</td><td data-l="Por quê">${esc(x.motivo)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="imp-bts"><a class="bt bt-pri" href="#/rf-avulso">Ver as limpezas vencendo</a>${r.motivos.length ? `<button class="bt" data-a="rfHistPuladas">${ico('baixar')}Baixar o que não entrou</button>` : ''}<button class="bt" data-a="rfHistTroca">Importar outra planilha</button></div></section>`; }
    if (!H.tab) return `${cab}<section class="bloco-p imp-bloco"><h2>Escolha o arquivo</h2><p>Excel (.xlsx) ou CSV, uma linha para cada manutenção. Precisa de: data, cliente (nome, telefone ou CPF/CNPJ) e o serviço feito. Aparelho, técnico, valor e observação são opcionais.</p>
      <div class="imp-bts"><label class="bt bt-pri">${ico('chegou')}${H.lendo ? 'Lendo o arquivo…' : 'Escolher arquivo'}<input type="file" accept=".csv,.xlsx,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-arq-h class="so-leitor" ${H.lendo ? 'disabled' : ''}></label><button class="bt" data-a="rfHistModelo">${ico('baixar')}Baixar o modelo</button></div>
      ${H.erro ? `<p class="deve" role="alert">${esc(H.erro)}</p>` : ''}<p class="dica">Cliente com o mesmo telefone ou CPF/CNPJ de um já cadastrado não entra de novo: o histórico vai para ele. A mesma manutenção (cliente, aparelho, data e serviço) não entra duas vezes.</p></section>`;
    const d = dadosH(), h = H.temCab ? H.tab[0] : [], nc = Math.max(...H.tab.slice(0, 50).map((l) => l.length)), us = new Set(Object.values(H.mapa)), l = prontasH();
    const ok = us.has('data') && us.has('servico') && ['nome', 'telefone', 'documento'].some((k) => us.has(k)) && l.length > 0;
    const ex = (i) => d.map((x) => x[i]).filter(Boolean).slice(0, 2).map((v) => esc(String(v).slice(0, 38))).join(', ');
    return `${cab}<section class="bloco-p imp-bloco"><h2>Ligue cada coluna ao campo <button class="link" data-a="rfHistTroca">Trocar arquivo</button></h2><p><b>${esc(H.nome)}</b>: ${plural(d.length, 'linha', 'linhas')}.</p>
      <label class="caixinha"><input type="checkbox" data-cab-h ${H.temCab ? 'checked' : ''}><span>A primeira linha tem o título das colunas</span></label>
      <div class="rola"><table class="tab imp-cols"><thead><tr><th>Coluna</th><th>Exemplo</th><th>Vai para</th></tr></thead><tbody>${Array.from({ length: nc }, (_, i) => `<tr><td data-l="Coluna"><b>${esc(h[i] || `Coluna ${i + 1}`)}</b></td><td data-l="Exemplo" class="imp-ex">${ex(i) || '<span class="nada">vazia</span>'}</td><td data-l="Vai para"><label class="so-leitor" for="rh-c${i}">Campo da coluna ${i + 1}</label><select id="rh-c${i}" data-col-h="${i}"><option value="">Não importar</option>${CAMPOS_HIST.map(([k, n]) => `<option value="${k}" ${H.mapa[i] === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
      ${ok ? '' : '<p class="deve">Ligue a data, o serviço feito e o cliente (nome, telefone ou CPF/CNPJ).</p>'}</section>
      <section class="bloco-p imp-bloco"><h2>Como vai entrar</h2><ul class="curta">${l.slice(0, 5).map((o) => `<li><span><b>${o.data && /^\d{4}-/.test(o.data) ? dataBR(o.data) : `<span class="deve">data ${esc(o.data || 'vazia')}</span>`}: ${esc(o.servico || 'sem serviço')}</b><small>${esc(o.nome || o.telefone || o.documento || 'sem cliente')}${o.aparelho ? `, ${esc(o.aparelho)}` : ''}${o.tecnico ? `, ${esc(o.tecnico)}` : ''}${o.valor ? `, ${brl(o.valor)}` : ''}</small></span></li>`).join('')}</ul>
      <div class="imp-bts"><button class="bt bt-pri" data-a="rfHistVai" ${ok && !H.indo ? '' : 'disabled'}>${H.indo ? esc(H.indo) : `Importar ${plural(l.length, 'linha', 'linhas')}`}</button></div></section>`;
  },
  muda(t) {
    if (t.matches('[data-arq-h]') && t.files?.[0]) { const f = t.files[0]; t.value = ''; abrirH(f); }
    else if (t.matches('[data-cab-h]')) { H.temCab = t.checked; H.mapa = H.temCab ? adivinharHist(H.tab[0]) : {}; desenhar(true); }
    else if (t.matches('[data-col-h]')) { const i = t.dataset.colH, k = t.value; for (const [c, v] of Object.entries(H.mapa)) if (v === k && c !== i) delete H.mapa[c]; if (k) H.mapa[i] = k; else delete H.mapa[i]; desenhar(true); }
  },
  acoes: {
    rfHistModelo() { baixarCSV('modelo-historico-de-manutencao.csv', MODELO_HIST.slice(1).map((l) => Object.fromEntries(MODELO_HIST[0].map((k, i) => [k, l[i]])))); },
    rfHistTroca() { zeraH(); desenhar(true); },
    rfHistPuladas() { baixarCSV('historico-nao-entrou.csv', H.fim.motivos.map((x) => ({ linha: x.linha, motivo: x.motivo }))); },
    async rfHistVai() {
      const l = prontasH(); if (!l.length) return; const tot = { entraram: 0, repetidos: 0, clientes: 0, aparelhos: 0, pulados: 0, motivos: [] };
      try { for (let i = 0; i < l.length; i += 1000) { H.indo = l.length > 1000 ? `Importando ${Math.min(i + 1000, l.length)} de ${l.length}…` : 'Importando…'; desenhar(true); const r = await S.api.rpc('rf_importar_historico', { p_espaco: S.espaco, p_linhas: l.slice(i, i + 1000) }); for (const k of ['entraram', 'repetidos', 'clientes', 'aparelhos', 'pulados']) tot[k] += Number(r?.[k] || 0); tot.motivos.push(...(r?.motivos || [])); } }
      catch (e) { H.indo = ''; if (!tot.entraram) { desenhar(true); throw e; } toast(`Parou no meio: ${e.message}`, 'erro'); }
      H.indo = ''; H.fim = tot; await carregar('clientes', 'equipamentos'); desenhar(true); toast(`${plural(tot.entraram, 'manutenção importada', 'manutenções importadas')}`);
    },
  },
};

// rota lida por refrigeracao.js na hora em que o app monta o menu (o histórico abre em #/rf-avulso?ver=historico, com o mesmo acesso)
Object.assign(telaAvulso.acoes, telaHist.acoes);
export const rotasAvulso = { 'rf-avulso': ['Avulsos e limpezas', 'pedidos', telaAvulso] };

// ---------------------------------------------------------------- histórico importado na tela do histórico do aparelho (refrigeracao-visita.js)
export const histAntigo = (cliente) => (cliente ? S.api.rpc('rf_hist_antigo', { p_cliente: cliente }).catch(() => []) : Promise.resolve([]));
export const linhaAntiga = (x) => `<li class="rf-antigo"><b>${dataBR(x.data)}</b><span>${esc(x.servico)}</span><small>Antes do Anshar (importado)${x.tecnico ? `, ${esc(x.tecnico)}` : ''}${x.valor != null ? `, ${brl(x.valor)}` : ''}${x.obs ? `. ${esc(x.obs)}` : ''}</small></li>`;

// ---------------------------------------------------------------- dados de exemplo (?ramo=refrigeracao): material por metro e kg, limpezas vencendo, histórico antigo e um orçamento avulso
export async function demo5(api, { ESPACO, H: H0, em, T1, T2, sql }) {
  const Hd = H0 || hoje();
  // o lembrete automático só vale para empresa do ramo: o questionário grava o ramo depois; aqui fica só enquanto monta o exemplo
  const tinha = (await sql('select 1 from ans_perfil where espaco = $1', [ESPACO]).catch(() => ({ rows: [1] }))).rows.length;
  if (!tinha) await sql("insert into ans_perfil (espaco, ramo) values ($1, 'refrigeracao')", [ESPACO]).catch(() => {});
  try {
  await sql('insert into ans_rf_config (espaco, limpeza_meses, garantia_inst, garantia_serv) values ($1, 6, 90, 90) on conflict (espaco) do update set limpeza_meses = 6', [ESPACO]);
  const [u] = await api.listar('unidades');
  const mats = [['Tubulação de cobre 1/4 + 3/8 (metro)', 'm', 85, 42, 30], ['Gás R-410A (kg)', 'kg', 160, 70, 12.5], ['Gás R-32 (kg)', 'kg', 150, 65, 8], ['Cabo PP 4 x 1,5 mm (metro)', 'm', 12, 5, 50], ['Mangueira de dreno (metro)', 'm', 6, 2.5, 40]];
  for (const [nome, unidade, preco, custo, q] of mats) { const [it] = await api.inserir('itens', { tipo: 'produto', nome, unidade, preco, custo, minimo: unidade === 'kg' ? 3 : 10, categoria: 'Materiais', codigo: 'M' + (100 + mats.findIndex((m) => m[0] === nome)) }); await api.rpc('mover_estoque', { p_item: it.id, p_unidade: u.id, p_tipo: 'compra', p_qtd: q, p_motivo: 'Estoque inicial' }).catch(() => {}); }
  await api.inserir('itens', { tipo: 'servico', nome: 'Instalação split 12.000 BTU', preco: 650, custo: 140, categoria: 'Mão de obra', codigo: 'SV05' }).catch(() => {});
  const C = Object.fromEntries((await api.listar('clientes')).map((c) => [c.nome, c.id])), I = Object.fromEntries((await api.listar('itens')).map((i) => [i.nome, i]));
  const li = (n, q = 1) => ({ item_id: I[n].id, descricao: n, qtd: q, preco: Number(I[n].preco) });
  // histórico de antes do Anshar: a última limpeza já marca a próxima (algumas vencidas, outras chegando)
  const hist = [['Otávio Brandão', '(11) 98000-0007', 'Split 9.000 BTU (Escritório)', -200, 'Limpeza', 'Seu Zé'], ['Otávio Brandão', '(11) 98000-0007', 'Split 9.000 BTU (Escritório)', -560, 'Instalação', 'Seu Zé'],
    ['Rosana Teles', '(11) 98000-0004', 'Split 12.000 BTU do quarto', -175, 'Higienização completa', 'Davi'], ['Padaria Dois Irmãos', '(11) 98000-0001', 'Split 18.000 BTU da loja', -190, 'Limpeza e carga de gás', 'Jonas'],
    ['Lúcia Andrade', '(11) 98000-0021', 'Split 12.000 BTU (Sala)', -168, 'Limpeza', 'Jonas'], ['Lúcia Andrade', '(11) 98000-0021', 'Split 12.000 BTU (Sala)', -420, 'Carga de gás', 'Jonas'], ['Fernando Rocha', '(11) 98000-0022', 'Split 18.000 BTU (Quarto)', -186, 'Instalação', 'Davi']];
  await api.rpc('rf_importar_historico', { p_espaco: ESPACO, p_linhas: hist.map(([nome, telefone, aparelho, d, servico, tecnico], i) => ({ linha: i + 2, nome, telefone, aparelho, data: maisDias(Hd, d), servico, tecnico, valor: servico.startsWith('Instala') ? '650' : '180' })) });
  await sql("update ans_rf_limpezas set lembrado_em = now() - interval '3 days', lembrado_por = $2, vezes = 1 where espaco = $1 and cliente_id = $3", [ESPACO, T1, C['Otávio Brandão']]).catch(() => {});
  // uma limpeza avulsa entregue hoje (a próxima já fica para daqui a 6 meses) e um orçamento de instalação com tubulação por metro
  if (C['Academia Pulso']) { const p = await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { titulo: 'Limpeza de split (Split 30.000 BTU do salão)', tipo: 'servico', etapa: 'fila', cliente_id: C['Academia Pulso'], responsavel: T2, objeto: 'Split 30.000 BTU do salão', agendado: em(0, '07:30'), garantia_dias: 90, itens: [li('Limpeza de split')], lista: listaAvulso('limpeza').map((t) => ({ t, ok: true })) } }); for (const e of ['fazendo', 'pronto', 'concluido']) await api.rpc('mover_pedido', { p_pedido: p, p_etapa: e }).catch(() => {}); }
  if (C['Rosana Teles']) await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { titulo: 'Instalação de split (Split 12.000 BTU da sala)', tipo: 'servico', etapa: 'orcamento', cliente_id: C['Rosana Teles'], objeto: 'Split 12.000 BTU da sala', garantia_dias: 90, duracao: 180, lista: listaAvulso('instalacao').map((t) => ({ t })), itens: [li('Instalação split 12.000 BTU'), li('Tubulação de cobre 1/4 + 3/8 (metro)', 3.5), li('Cabo PP 4 x 1,5 mm (metro)', 4), li('Suporte para condensadora')] } });
  // carga de gás avulsa hoje para o Jonas: o material (0,8 kg de gás) já lançado pelo técnico
  if (C['Mercado Bom Dia']) { const p = await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { titulo: 'Carga de gás (Split do caixa)', tipo: 'servico', etapa: 'fila', cliente_id: C['Mercado Bom Dia'], objeto: 'Split do caixa', responsavel: T1, agendado: em(0, '16:00'), endereco: 'Av. Brasil, 85', garantia_dias: 90, itens: [li('Recarga de gás')], lista: listaAvulso('gas').map((t, i) => ({ t, ok: i < 2 })) } });
    await api.rpc('rf_material', { p_pedido: p, p_itens: [{ item_id: I['Gás R-410A (kg)'].id, qtd: 0.8 }] }); }
  } finally { if (!tinha) await sql('delete from ans_perfil where espaco = $1', [ESPACO]).catch(() => {}); }
}
