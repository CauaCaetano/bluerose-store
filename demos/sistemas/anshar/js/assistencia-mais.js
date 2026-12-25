// Anshar · assistência técnica, parte 5 (33-assistencia5.sql): histórico do aparelho pelo IMEI, troca de peça com o fornecedor (RMA),
// parados (aguardando peça e prontos não retirados), termos e garantias da empresa, quem pode retirar e a garantia das peças na folha da OS.
// Textos e contas sem tela: assistencia-regras.js. A senha do aparelho não passa por aqui.
import { esc, ico, brl, hoje, dataBR, dataCurta, janela, toast, plural, zap, baixarCSV, diaDe } from './util.js';
import { pecasTexto } from './assistencia8-regras.js';
import { S, por, pode, nomePessoa } from './ponte.js';
import { desenhar } from './app.js';
import { botaoTroca, trocaRapida } from './campo10.js';
import { rotuloSerie, garantias, garantiaForn, garantiaFornTexto, garantiaPecaCliente, RMA_SITS, rmaNome, rmaAberta, atrasoPeca, faixaParado, msgAbandonado, autorizadosTexto, serieLimpa, diasDesde } from './assistencia-regras.js';
import { comPix } from './geral8-regras.js';

const erro = (e) => toast(e.message, 'erro');
const ETAPA = { orcamento: 'Na bancada', fila: 'Na bancada', fazendo: 'Na bancada', pronto: 'Pronto', concluido: 'Entregue', cancelado: 'Cancelado' };
const aqui = (h) => location.hash.startsWith('#/' + h);
const dias = (n) => plural(n, 'dia', 'dias');

// ---------------------------------------------------------------- histórico do aparelho: busca por IMEI ou número de série (todas as OS, abertas e fechadas)
const H = { q: '', d: null, busy: false };
const buscaH = async (q) => { H.q = q; H.d = null; H.busy = true; desenhar(true);
  try { H.d = serieLimpa(q).length >= 4 ? await S.api.rpc('os_aparelho', { p_espaco: S.espaco, p_texto: q }) : []; } finally { H.busy = false; if (aqui('os-aparelho')) desenhar(true); } };
export const historico = {
  entra({ q }) { const t = q?.get('q'); if (t && t !== H.q) buscaH(t).catch(erro); },
  render() {
    const L = H.d || [], fecha = L.filter((x) => x.etapa === 'concluido');
    return `<header class="cab"><div><h1>Histórico do aparelho</h1><p class="dica">Digite o IMEI (celular e tablet: disque *#06#) ou o número de série do notebook. Aparece toda OS desse aparelho, aberta ou já entregue.</p></div></header>
    <form class="filtros" data-f="hiBusca"><label class="so-leitor" for="hiq">IMEI ou série</label><input id="hiq" name="q" type="search" inputmode="search" autocomplete="off" placeholder="IMEI ou número de série (pode ser só uma parte)" value="${esc(H.q)}"><button class="bt bt-pri">${ico('busca')}Buscar</button></form>
    ${H.busy ? '<p class="nada">Buscando…</p>' : !H.q ? '' : !L.length ? `<p class="vazio">Nenhuma OS com “${esc(H.q)}”. Confira os números ou busque por uma parte deles.</p>`
      : `<p class="maior">${plural(L.length, 'passagem', 'passagens')} deste aparelho${fecha.length ? `, ${plural(fecha.length, 'entregue', 'entregues')}` : ''}.</p>
      <div class="rola"><table class="tab"><thead><tr><th>OS</th><th>Aparelho e cliente</th><th>Defeito</th><th>Situação</th><th>Entrada</th><th class="d">Total</th></tr></thead><tbody>${L.map((x) => `<tr>
        <td><a href="#/pedido/${x.pedido_id}">${x.numero}</a></td><td>${esc(x.objeto || '')}<small>${esc(x.cliente || 'Sem cliente')} · ${esc(rotuloSerie(x))} ${esc(x.serie || '')}</small></td>
        <td data-l="Defeito">${esc(x.defeito || '')}${x.garantia_de ? '<small>Voltou na garantia</small>' : ''}${x.fim ? '<small>Devolvido sem conserto</small>' : ''}${pecasTexto(x.pecas)}</td>
        <td data-l="Situação">${esc(ETAPA[x.etapa] || x.etapa)}${x.concluido_em ? `<small>${dataBR(x.concluido_em)}</small>` : ''}</td><td data-l="Entrada">${dataBR(x.criado)}</td><td class="d" data-l="Total">${brl(x.total)}</td></tr>`).join('')}</tbody></table></div>`}`;
  },
  envia: { hiBusca: (d) => buscaH(String(d.q || '').trim()) },
};
// para a tela de receber: este IMEI já passou por aqui?
const ECO = new Map();
export async function jaVeio(serie) { const k = serieLimpa(serie); if (k.length < 8) return null; if (ECO.has(k)) return ECO.get(k);
  const l = await S.api.rpc('os_aparelho', { p_espaco: S.espaco, p_texto: serie }).catch(() => []); ECO.set(k, l || []); return l || []; }
export const jaVeioHTML = (l, serie) => (l?.length ? `<p class="aviso-p rc-javeio">Este aparelho já passou aqui ${plural(l.length, 'vez', 'vezes')}: última OS ${l[0].numero}, ${dataBR(l[0].criado)}${l[0].cliente ? `, de ${esc(l[0].cliente)}` : ''}. <a class="link" href="#/os-aparelho?q=${encodeURIComponent(serie)}">Ver o histórico</a></p>` : '');

// ---------------------------------------------------------------- troca com o fornecedor (RMA)
const RM = { d: null, so: 'abertas' };
const lerRM = () => S.api.rpc('os_rma_lista', { p_espaco: S.espaco }).then((d) => { RM.d = d || []; if (aqui('os-rma')) desenhar(true); });
const podeRma = () => S.ctx.grava && (pode('vender') || pode('estoque') || pode('gestao'));
export const rma = {
  entra() { RM.d = null; lerRM().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Troca com fornecedor</h1><p class="dica">Peça que deu defeito e volta para quem vendeu. Peça: abra pela folha da OS, em “Peças e garantia do fornecedor”.</p></div><div class="cab-dir">${botaoTroca()}${RM.d?.length ? `<button class="bt" data-a="rmCsv">${ico('baixar')}Baixar planilha</button>` : ''}</div></header>`;
    if (!RM.d) return `${cab}<p class="nada">Buscando as trocas…</p>`;
    const ab = RM.d.filter((x) => rmaAberta(x.situacao)), L = RM.so === 'abertas' ? ab : RM.d;
    return `${cab}<div class="rc-sits" role="group" aria-label="Mostrar"><button data-a="rmSo" data-v="abertas" aria-pressed="${RM.so === 'abertas'}">Em andamento <b>${ab.length}</b></button><button data-a="rmSo" data-v="todas" aria-pressed="${RM.so === 'todas'}">Todas <b>${RM.d.length}</b></button></div>
    <div class="rola"><table class="tab"><thead><tr><th>Peça</th><th>Fornecedor</th><th>OS</th><th>Garantia do fornecedor</th><th>Situação</th><th></th></tr></thead><tbody>${L.map((x) => { const fora = !!x.vence_forn && x.vence_forn < diaDe(x.em); return `<tr>
      <td><b>${esc(x.descricao)}</b><small>${esc(x.motivo)}</small></td><td data-l="Fornecedor">${esc(x.fornecedor || 'Não anotado')}${x.comprado_em ? `<small>comprada em ${dataBR(x.comprado_em)}</small>` : ''}</td>
      <td data-l="OS">${x.pedido_id ? `<a href="#/pedido/${x.pedido_id}">${x.numero}</a>` : 'Balcão'}${x.retorno ? `<small>retorno: <a href="#/pedido/${x.retorno_id}">${x.retorno}</a></small>` : ''}</td>
      <td data-l="Garantia do fornecedor" class="${fora ? 'deve' : ''}">${x.vence_forn ? `${fora ? 'Fora' : 'Dentro'}: até ${dataBR(x.vence_forn)}` : '<span class="dica">Não anotada</span>'}<small>aberta ${dataCurta(x.em)}</small></td>
      <td data-l="Situação"><span class="etq">${esc(rmaNome(x.situacao))}</span>${x.obs ? `<small>${esc(x.obs)}</small>` : ''}</td>
      <td>${podeRma() ? `<button class="link" data-a="rmMuda" data-id="${x.id}">Mudar situação</button>` : ''}</td></tr>`; }).join('') || `<tr><td colspan="6" class="nada">${RM.d.length ? 'Nenhuma troca em andamento.' : 'Nenhuma troca com fornecedor ainda.'}</td></tr>`}</tbody></table></div>`;
  },
  acoes: {
    rmSo(b) { RM.so = b.dataset.v; desenhar(true); },
    c10Troca() { trocaRapida(lerRM); },
    rmMuda(b) { const x = RM.d.find((y) => y.id === b.dataset.id); if (!x) return;
      janela({ titulo: `Troca: ${x.descricao}`, botao: 'Salvar', corpo: `<label>Situação<select name="s">${RMA_SITS.map(([k, n]) => `<option value="${k}" ${k === x.situacao ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Observação<input name="obs" maxlength="300" placeholder="Ex.: enviada pelo motoboy, nota 1234"></label>`,
        async envia(d) { await S.api.rpc('os_rma_mudar', { p_rma: x.id, p: { situacao: d.s, obs: d.obs } }); await lerRM(); toast(`Troca: ${rmaNome(d.s)}`); } }); },
    rmCsv() { baixarCSV('trocas-fornecedor.csv', (RM.d || []).map((x) => ({ peca: x.descricao, fornecedor: x.fornecedor, comprada_em: dataBR(x.comprado_em), garantia_ate: dataBR(x.vence_forn), os: x.numero, retorno: x.retorno || '', defeito: x.motivo, situacao: rmaNome(x.situacao), obs: x.obs || '', aberta_em: dataBR(x.em) }))); },
  },
};

// ---------------------------------------------------------------- parados: aguardando peça (previsão e atraso) e prontos não retirados (30, 60, 90 dias)
const PA = { d: null, aba: 'prontos', faixa: 30 };
const lerPA = () => S.api.rpc('os_paradas', { p_espaco: S.espaco }).then((d) => { PA.d = d || { peca: [], prontos: [] }; if (aqui('os-paradas')) desenhar(true); });
const diasPronto = (x) => diasDesde(x.desde);
export const paradas = {
  entra({ q }) { PA.aba = q?.get('aba') || PA.aba; PA.d = null; lerPA().catch(erro); },
  render() {
    const cab = '<header class="cab"><div><h1>Aparelhos parados</h1><p class="dica">O que espera peça e o que está pronto e ninguém buscou.</p></div></header>';
    if (!PA.d) return `${cab}<p class="nada">Buscando…</p>`;
    const pr = PA.d.prontos.map((x) => ({ ...x, dias: diasPronto(x) })), pc = PA.d.peca, atr = pc.filter((x) => atrasoPeca(x.previsao) > 0).length;
    const conta = (f) => pr.filter((x) => x.dias >= f).length;
    const abas = `<div class="abas" role="group" aria-label="Lista"><button data-a="paAba" data-v="prontos" aria-pressed="${PA.aba === 'prontos'}">Prontos e não retirados <b>${conta(30)}</b></button><button data-a="paAba" data-v="peca" aria-pressed="${PA.aba === 'peca'}">Aguardando peça <b>${pc.length}</b>${atr ? ` <span class="deve">${atr} atrasada${atr > 1 ? 's' : ''}</span>` : ''}</button></div>`;
    if (PA.aba === 'peca') return `${cab}${abas}<div class="rola"><table class="tab"><thead><tr><th>OS</th><th>Peça</th><th>Fornecedor</th><th>Previsão</th><th>Técnico</th></tr></thead><tbody>${pc.map((x) => { const a = atrasoPeca(x.previsao); return `<tr>
      <td><a href="#/pedido/${x.pedido_id}">${x.numero}</a><small>${esc(x.objeto || '')} · ${esc(por('clientes', x.cliente_id)?.nome || '')}</small></td><td data-l="Peça">${x.peca ? esc(x.peca) : '<span class="deve">Não anotada</span>'}${x.pedido_em ? `<small>pedida ${dataCurta(x.pedido_em)}</small>` : ''}</td>
      <td data-l="Fornecedor">${esc(x.fornecedor || '')}</td><td data-l="Previsão" class="${a ? 'deve' : ''}">${x.previsao ? `${dataBR(x.previsao)}${a ? `<small>atrasada ${dias(a)}</small>` : ''}` : '<span class="dica">Sem previsão</span>'}</td>
      <td data-l="Técnico">${x.responsavel ? esc(nomePessoa(x.responsavel).split(' ')[0]) : ''}</td></tr>`; }).join('') || '<tr><td colspan="5" class="nada">Nenhum aparelho esperando peça.</td></tr>'}</tbody></table></div>`;
    const L = pr.filter((x) => x.dias >= PA.faixa);
    return `${cab}${abas}<div class="rc-sits" role="group" aria-label="Há quanto tempo">${[30, 60, 90, 0].map((f) => `<button data-a="paFaixa" data-v="${f}" aria-pressed="${PA.faixa === f}">${f ? `Há ${f} dias ou mais` : 'Todos os prontos'} <b>${conta(f)}</b></button>`).join('')}</div>
    <div class="rola"><table class="tab"><thead><tr><th>OS</th><th>Cliente</th><th>Pronto há</th><th>Último aviso</th><th class="d">Falta pagar</th><th></th></tr></thead><tbody>${L.map((x) => { const c = por('clientes', x.cliente_id), fx = faixaParado(x.dias), falta = Math.max(0, Number(x.total) - Number(x.pago)); return `<tr>
      <td><a href="#/pedido/${x.pedido_id}">${x.numero}</a><small>${esc(x.objeto || '')}${x.fim ? ' · sem conserto' : ''}</small></td><td data-l="Cliente">${esc(c?.nome || 'Sem cliente')}${c?.telefone ? `<small>${esc(c.telefone)}</small>` : ''}</td>
      <td data-l="Pronto há" class="${fx >= 60 ? 'deve' : ''}"><b>${dias(x.dias)}</b>${fx ? `<small>passou de ${fx}</small>` : ''}</td><td data-l="Último aviso">${x.avisado_em ? `${dataCurta(x.avisado_em)}<small>${plural(Number(x.avisos), 'aviso', 'avisos')}</small>` : '<span class="deve">Nunca avisado</span>'}</td>
      <td class="d" data-l="Falta pagar">${falta > 0 ? brl(falta) : '—'}</td><td>${pode('vender') && S.ctx.grava && c?.telefone ? `<button class="bt bt-mini" data-a="paAvisa" data-id="${x.pedido_id}">${ico('zap')}Avisar o cliente</button>` : ''}</td></tr>`; }).join('') || `<tr><td colspan="6" class="nada">${pr.length ? 'Nenhum aparelho nessa faixa.' : 'Nenhum aparelho pronto esperando retirada.'}</td></tr>`}</tbody></table></div>
    <p class="dica">O prazo para retirar que sai no comprovante é de ${dias(garantias(S.cfg).retirada)}. Muda em Bancada, “Termos e garantias”.</p>`;
  },
  acoes: {
    paAba(b) { PA.aba = b.dataset.v; desenhar(true); }, paFaixa(b) { PA.faixa = Number(b.dataset.v); desenhar(true); },
    paAvisa(b) { const x = PA.d.prontos.find((y) => y.pedido_id === b.dataset.id), c = por('clientes', x?.cliente_id); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
      zap(c.telefone, comPix(msgAbandonado(x, c, S.cfg.nome, diasPronto(x), { retirada: garantias(S.cfg).retirada, pix: S.cfg.pix }), S.cfg, Math.max(0, Number(x.total || 0) - Number(x.pago || 0))));
      setTimeout(() => janela({ titulo: 'Conseguiu enviar?', botao: 'Sim, enviei', corpo: `<p>Abrimos o WhatsApp com o aviso para ${esc(c.nome)}. Só fica marcado na OS ${x.numero} se você enviou.</p>`,
        async envia() { await S.api.rpc('os_avisou', { p_pedido: x.pedido_id, p_tipo: 'pronto' }); await lerPA(); toast('Aviso marcado na OS'); } }), 1200); },
  },
};

// ---------------------------------------------------------------- termos e garantias da empresa (gestão)
export function janelaTermos() {
  const c = S.cfg, g = garantias(c);
  janela({ titulo: 'Termos e garantias', botao: 'Salvar', largo: true, corpo: `<p>Os prazos saem no comprovante de entrada e no de entrega. Garantia de serviço vale para as OS abertas daqui em diante.</p>
    <div class="dois"><label>Garantia do serviço (dias)<input name="gs" type="number" min="0" max="3650" inputmode="numeric" value="${esc(c.os_garantia_servico ?? '')}" placeholder="${g.servico}"></label><label>Garantia das peças (dias)<input name="gp" type="number" min="0" max="3650" inputmode="numeric" value="${esc(c.os_garantia_peca ?? '')}" placeholder="${g.peca}"></label></div>
    <label>Prazo para retirar depois do aviso (dias)<input name="rd" type="number" min="1" max="3650" inputmode="numeric" value="${esc(c.os_retirada_dias ?? '')}" placeholder="${g.retirada}"></label>
    <label>Termos do comprovante de entrada <small>um por linha. Em branco: os de sempre, com os prazos acima. A taxa de diagnóstico entra sozinha.</small><textarea name="t" rows="6" maxlength="2000" placeholder="Ex.: Depois de 90 dias do aviso, a guarda custa R$ 1,00 por dia, até o valor do serviço.">${esc(c.os_termos || '')}</textarea></label>
    <p class="dica">Cada peça pode ter a garantia dela em Peças e reservas, “Dados da peça”.</p>`,
  async envia(d) { const p = { garantia_servico: d.gs, garantia_peca: d.gp, retirada_dias: d.rd, termos: d.t };
    await S.api.rpc('os_config', { p_espaco: S.espaco, p }); const n = (v) => (String(v).trim() === '' ? null : Number(v));
    S.cfg = { ...S.cfg, os_garantia_servico: n(d.gs), os_garantia_peca: n(d.gp), os_retirada_dias: n(d.rd), os_termos: String(d.t || '').trim() || null }; desenhar(true); toast('Termos e garantias salvos'); } });
}

// ---------------------------------------------------------------- aguardando peça: o que falta, de quem e quando chega
export function janelaPeca(P, x, depois) {
  const e = x?.espera_peca || {};
  janela({ titulo: `Aguardando peça, OS ${P.numero}`, botao: 'Marcar aguardando peça', corpo: `<label>Qual peça<input name="peca" required minlength="2" maxlength="160" value="${esc(e.peca || '')}" placeholder="Ex.: Tela Galaxy A54"></label>
    <div class="dois"><label>Fornecedor<input name="forn" maxlength="80" value="${esc(e.fornecedor || '')}" placeholder="De quem pediu"></label><label>Previsão de chegada<input name="prev" type="date" min="${hoje()}" value="${esc(e.previsao || '')}"></label></div>
    <p class="dica">Aparece em Aparelhos parados, com atraso quando passar da previsão.</p>`,
  async envia(d) { await S.api.rpc('os_aguardar_peca', { p_pedido: P.id, p: { peca: d.peca, fornecedor: d.forn, previsao: d.prev || null } }); await depois(); toast('Aguardando peça'); } });
}
export const esperaHTML = (x) => { const e = x?.espera_peca; if (!e || x?.ficha?.situacao !== 'peca') return ''; const a = atrasoPeca(e.previsao);
  return `<p class="${a ? 'deve' : ''}">Aguardando <b>${esc(e.peca)}</b>${e.fornecedor ? ` de ${esc(e.fornecedor)}` : ''}${e.previsao ? `, previsão ${dataBR(e.previsao)}${a ? ` (atrasada ${dias(a)})` : ''}` : ', sem previsão'}.</p>`; };

// ---------------------------------------------------------------- na folha da OS: quem pode retirar
export function blocoAutorizados(P, x) {
  const l = x?.ficha?.autorizados || [], aberto = ['orcamento', 'fila', 'fazendo', 'pronto'].includes(P.etapa), muda = aberto && pode('vender') && S.ctx.grava;
  if (!l.length && !muda) return '';
  return `<section class="bloco"><h2>Quem pode retirar</h2><p>${l.length ? `Além do cliente: ${esc(autorizadosTexto(l))}.` : 'Só o próprio cliente.'}</p>${muda ? '<button class="bt" data-a="osAut">Mudar quem pode retirar</button>' : ''}</section>`;
}
export const autorizadosCampos = (l = [], n = 0) => `${[0, 1, 2, 3, 4].slice(0, Math.max(n, 1, Math.min(5, l.filter((y) => y?.nome || y?.documento).length + 1))).map((i) => `<div class="dois rc-aut"><label>Nome<input name="an${i}" data-aut="nome" data-n="${i}" maxlength="120" value="${esc(l[i]?.nome || '')}" autocomplete="off"></label><label>Documento (RG ou CPF)<input name="ad${i}" data-aut="documento" data-n="${i}" maxlength="30" value="${esc(l[i]?.documento || '')}" autocomplete="off"></label></div>`).join('')}`;
export function janelaAutorizados(P, x, depois) {
  janela({ titulo: `Quem pode retirar, OS ${P.numero}`, botao: 'Salvar', corpo: `<p>Na entrega, o balcão confere o nome e o documento.</p>${autorizadosCampos(x?.ficha?.autorizados || [])}`,
    async envia(d) { const l = [0, 1, 2, 3, 4].map((i) => ({ nome: d['an' + i] || '', documento: d['ad' + i] || '' })).filter((y) => y.nome.trim() || y.documento.trim());
      await S.api.rpc('os_autorizar', { p_pedido: P.id, p_lista: l }); await depois(); toast('Lista de quem pode retirar salva'); } });
}

// ---------------------------------------------------------------- na folha da OS: peças e garantia do fornecedor (no retorno, as peças da OS original)
const PG = new Map();
export function pecasGarantia(P, redesenha) {
  if (!P?.id) return null; if (PG.has(P.id)) return PG.get(P.id);
  PG.set(P.id, null); S.api.rpc('os_pecas_garantia', { p_pedido: P.id }).then((l) => { PG.set(P.id, l || []); if (location.hash.includes(P.id)) redesenha(); }).catch(() => PG.set(P.id, []));
  return null;
}
export const esqueceGarantia = (id) => PG.delete(id);
export function blocoPecasForn(P, redesenha) {
  const l = pecasGarantia(P, redesenha); if (!l?.length) return '';
  const pode1 = S.ctx.grava && (pode('vender') || pode('estoque') || pode('mover')), podeR = podeRma();
  return `<section class="bloco"><h2>Peças e garantia do fornecedor</h2>${P.garantia_de && l.some((y) => !y.desta) ? '<p class="dica">Este aparelho voltou na garantia. As peças da OS original aparecem aqui: se a peça falhou, abra a troca com o fornecedor.</p>' : ''}
    <ul class="curta">${l.map((y, n) => { const gf = garantiaForn(y.comprado_em, y.garantia_forn_dias), gc = y.etapa === 'concluido' ? garantiaPecaCliente(y.concluido_em, y.garantia_cliente_dias) : null, r = y.rma;
      return `<li><span><b>${esc(y.descricao)}</b>${y.desta ? '' : ` <small>da OS ${y.numero}</small>`}<small>${esc(y.fornecedor || 'Fornecedor não anotado')}${y.comprado_em ? `, comprada em ${dataBR(y.comprado_em)}` : ''}</small>
        <small class="${gf && gf.resta < 0 ? 'deve' : gf ? 'pago' : ''}">${esc(garantiaFornTexto(gf))}</small>${gc ? `<small>Garantia para o cliente: ${gc.resta >= 0 ? `até ${dataBR(gc.ate)}` : `venceu em ${dataBR(gc.ate)}`}</small>` : y.garantia_cliente_dias != null ? `<small>Garantia para o cliente: ${dias(Number(y.garantia_cliente_dias))} da entrega</small>` : ''}
        ${r ? `<small>Troca com fornecedor: <b>${esc(rmaNome(r.situacao))}</b> (${dataCurta(r.em)})</small>` : ''}</span>
        <span class="pilha">${pode1 && y.desta ? `<button class="link" data-a="osOrigem" data-n="${n}">Anotar fornecedor</button>` : ''}${podeR && !(r && rmaAberta(r.situacao)) ? `<button class="link" data-a="osRma" data-n="${n}">Troca com fornecedor</button>` : ''}</span></li>`; }).join('')}</ul>
    ${l.some((y) => y.rma) ? '<a class="link" href="#/os-rma">Ver as trocas com fornecedor</a>' : ''}</section>`;
}
export function acoesPecas(get, depois) {
  const linha = (b) => PG.get(get().id)?.[Number(b.dataset.n)];
  return {
    osOrigem(b) { const P = get(), y = linha(b); if (!y) return;
      janela({ titulo: y.descricao, botao: 'Salvar', corpo: `<p>De quem a loja comprou esta peça. Serve para pedir a troca se ela falhar na garantia.</p><label>Fornecedor<input name="f" maxlength="80" value="${esc(y.fornecedor || '')}"></label>
        <div class="dois"><label>Data da compra<input name="d" type="date" max="${hoje()}" value="${esc(y.comprado_em || '')}"></label><label>Garantia do fornecedor (dias)<input name="g" type="number" min="0" max="3650" inputmode="numeric" value="${esc(y.garantia_forn_dias ?? '')}" placeholder="Ex.: 90"></label></div>`,
      async envia(d) { await S.api.rpc('os_peca_origem', { p_pedido: P.id, p_item: y.item_id, p: { fornecedor: d.f, comprado_em: d.d || null, garantia_forn_dias: d.g === '' ? null : Number(d.g) } }); PG.delete(P.id); await depois(); toast('Fornecedor anotado'); } }); },
    osRma(b) { const P = get(), y = linha(b); if (!y) return; const gf = garantiaForn(y.comprado_em, y.garantia_forn_dias);
      janela({ titulo: `Troca com fornecedor: ${y.descricao}`, botao: 'Abrir a troca', corpo: `<p>${esc(y.fornecedor || 'Fornecedor não anotado')}. <span class="${gf && gf.resta < 0 ? 'deve' : ''}">${esc(garantiaFornTexto(gf))}.</span></p>
        <label>Defeito da peça<input name="m" required minlength="3" maxlength="300" placeholder="Ex.: tela com listras depois de 20 dias"></label><p class="dica">A troca fica em “Troca com fornecedor”, com a situação: separada, enviada, trocada, crédito ou recusada.</p>`,
      async envia(d) { await S.api.rpc('os_rma_abrir', { p_pedido: P.id, p: { de_pedido: y.pedido_id, item_id: y.item_id, motivo: d.m } }); PG.delete(P.id); await depois(); toast('Troca com o fornecedor aberta'); } }); },
  };
}

export const rotas = { 'os-aparelho': ['Histórico do aparelho', 'busca', historico], 'os-paradas': ['Aparelhos parados', 'agenda', paradas], 'os-rma': ['Troca com fornecedor', 'repete', rma] };
export const menu = [['os-paradas', 'Aparelhos parados', 'agenda'], ['os-rma', 'Troca com fornecedor', 'repete'], ['os-aparelho', 'Histórico por IMEI', 'busca']];
