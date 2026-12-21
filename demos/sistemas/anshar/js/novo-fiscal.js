// Anshar · nota fiscal pelo emissor da PRÓPRIA empresa (21/12/2026). Item nº 1 do plano (simulacao-rodada-2.md): NFC-e e NF-e no Simples Nacional.
// A empresa cria a conta dela no emissor (Focus NFe nesta etapa), sobe o certificado lá e cola o token aqui. O token fica só no servidor.
// Telas: Notas fiscais (lista), Nota fiscal: emissor (Administração), Dados fiscais dos produtos (edição em massa), Arquivo do mês para o contador.
// E fora delas: "Emitir nota" na venda rápida e no pedido. Na demonstração a emissão é simulada (sem rede), sempre em homologação.
import { esc, $$, ico, brl, dataBR, horaBR, hoje, plural, janela, confirma, toast, baixarCSV } from './util.js';
import { S, por, pode } from './dados.js';
import { desenhar } from './app.js';
import { executar, PROVEDORES } from './fiscal-nucleo.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="novo-fiscal.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'novo-fiscal.css'; document.head.append(l); }

const CONTADOR = 'A regra fiscal de cada produto (NCM, CFOP, CSOSN) vem do seu contador. O Anshar não calcula imposto: manda ao emissor o que está aqui, e o emissor confere com a SEFAZ.';
const TIPO = { nfce: 'NFC-e', nfe: 'NF-e', nfse: 'NFS-e' };
const SIT = { pendente: 'Esperando a SEFAZ', autorizada: 'Autorizada', rejeitada: 'Rejeitada', cancelada: 'Cancelada' };
const SITC = { pendente: 'e-fazendo', autorizada: 'e-pronto', rejeitada: 'e-cancelado', cancelada: '' };
const CSOSN = { 102: '102 sem crédito', 103: '103 isenção', 300: '300 imune', 400: '400 não tributada', 500: '500 ST já cobrado' };
const ORIGEM = ['0 · Nacional', '1 · Importado direto', '2 · Importado comprado aqui', '3 · Nacional, 40% a 70% importado', '4 · Nacional, processo básico', '5 · Nacional, até 40% importado', '6 · Importado direto, sem similar', '7 · Importado comprado aqui, sem similar', '8 · Nacional, mais de 70% importado'];
const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
const so = (t) => String(t ?? '').replace(/\D/g, '');
const fmtDoc = (d) => { d = so(d); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d; };
const fmtChave = (c) => (c ? c.replace(/(\d{4})(?=\d)/g, '$1 ') : '');
const mesAgora = () => hoje().slice(0, 7);
const semCargo = (t) => `<header class="cab"><h1>${t}</h1></header><p class="vazio">A sua conta não abre esta tela. Quem libera é o administrador.</p>`;
const veNota = () => pode('vender') || pode('receber') || pode('financeiro') || pode('admin');
export const podeEmitir = () => S.ctx.grava && (pode('vender') || pode('receber') || pode('admin'));
const etq = (s) => `<span class="etq ${SITC[s] || ''}">${SIT[s] || esc(s)}</span>`;

// ============================================================ falar com o emissor: na conta real, pela função anshar-fiscal; na demonstração, aqui mesmo e sem rede
let DB = null; // banco local da demonstração (vem do demo())
const servicoDemo = async (n, a) => { const k = Object.keys(a); const r = await DB.query(`select to_jsonb(ans_${n}(${k.map((x, i) => `${x} => $${i + 1}`)})) r`, k.map((x) => (a[x] && typeof a[x] === 'object' ? JSON.stringify(a[x]) : a[x]))); return r.rows[0]?.r ?? null; };
export async function fiscal(p) {
  if (S.demo) { if (!DB) throw new Error('A demonstração ainda está abrindo. Tente de novo.'); return executar(p, { usuario: (n, a) => S.api.rpc(n, a), servico: servicoDemo, provedor: () => PROVEDORES.falso }); }
  const { data, error } = await S.sb.functions.invoke('anshar-fiscal', { body: p });
  if (error) { let m = ''; try { m = (await error.context?.json())?.erro; } catch { m = ''; } throw new Error(m || 'Não deu para falar com o emissor agora. Confira a internet e tente de novo.'); }
  return data;
}

// estado fiscal da empresa (sem segredo nenhum)
const FS = { est: null, quando: 0 };
export async function estado(forca) { if (forca || !FS.est || Date.now() - FS.quando > 60000) { FS.est = await S.api.rpc('fiscal_estado', { p_espaco: S.espaco }); FS.quando = Date.now(); } return FS.est; }
const faixaAmb = (e) => (S.demo ? '<p class="nf-amb">Demonstração: a nota é simulada aqui no aparelho, sem internet e sem valor fiscal (como no ambiente de teste do emissor).</p>'
  : e?.ambiente === 'producao' ? '' : '<p class="nf-amb">Ambiente de teste (homologação): as notas vão ao emissor, mas não valem para a SEFAZ.</p>');
const desligado = (e) => `<section class="bloco-p nf-liga"><h2>Ligue o emissor da sua empresa</h2><ol class="nf-passos"><li>Crie a conta da empresa num emissor de nota (começamos pelo Focus NFe; o plano é pago pela empresa, direto a ele).</li><li>No painel do emissor, suba o certificado digital A1 e, para NFC-e, o CSC da SEFAZ.</li><li>Copie o token da conta e cole em Administração, Nota fiscal.</li><li>Emita uma nota de teste (homologação), mostre ao contador e passe para produção.</li></ol><p class="dica">O Anshar não guarda o seu certificado e a Blue Rose não cobra pela nota: a conta do emissor é da empresa.</p>${e?.pode?.config ? '<a class="bt bt-pri" href="#/fiscal-config">Ligar o emissor</a>' : '<p class="dica">Quem liga é o administrador da conta.</p>'}</section>`;

// ============================================================ ver uma nota (janela)
async function abrir(url) { if (!url) return; window.open(url, '_blank', 'noopener'); }
function cupomDemo(n) {
  const it = n.enviado?.items || [];
  return `<div class="nf-cupom" id="nf-cupom"><p class="nf-c-t">${esc(S.cfg.nome || '')}<br>CNPJ ${fmtDoc(n.enviado?.cnpj_emitente)}</p><p class="nf-c-h">${TIPO[n.tipo]} nº ${n.numero || '—'} · série ${n.serie || '—'}</p><p class="nf-c-a">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO · SEM VALOR FISCAL${S.demo ? ' · SIMULAÇÃO DA DEMONSTRAÇÃO' : ''}</p>
  <table><tbody>${it.map((x) => `<tr><td>${esc(x.descricao)}<small>${x.quantidade_comercial} ${esc(x.unidade_comercial)} × ${brl(x.valor_unitario_comercial)}</small></td><td class="d">${brl(x.valor_bruto - (x.valor_desconto || 0))}</td></tr>`).join('')}</tbody></table>
  <p class="nf-c-tot">Total <b>${brl(n.valor)}</b></p><p class="nf-c-ch">Chave de acesso<br>${fmtChave(n.chave)}</p><p class="nf-c-p">Protocolo ${esc(n.protocolo || '')} · ${dataBR(n.autorizada_em)} ${horaBR(n.autorizada_em)}</p></div>`;
}
export async function verNota(id, aoMudar) {
  const st = await estado().catch(() => null), n = (await S.api.rpc('fiscal_notas_lista', { p_espaco: S.espaco, f: { id } })).linhas[0]; if (!n) throw new Error('Nota não encontrada.');
  const pc = st?.pode?.cancelar && S.ctx.grava && n.situacao === 'autorizada', d = n.destinatario || {};
  const j = janela({ titulo: `${TIPO[n.tipo]}${n.numero ? ` nº ${n.numero}` : ''}`, largo: true, botao: '', corpo: `<p>${etq(n.situacao)} ${n.ambiente === 'homologacao' ? '<span class="etq nf-teste">Teste (homologação)</span>' : ''}</p>
    ${n.motivo && n.situacao !== 'autorizada' ? `<p class="nf-motivo ${n.situacao === 'rejeitada' ? 'tarde' : ''}">${esc(n.motivo)}</p>` : ''}
    <dl class="fatos">${[['Venda', `<a href="#/pedido/${n.pedido_id}">${n.pedido_numero}</a>`], ['Valor', brl(n.valor)], ['Cliente', esc(d.nome || n.cliente || 'Consumidor')], d.documento && ['CPF/CNPJ', fmtDoc(d.documento)],
      n.serie && ['Série', n.serie], n.chave && ['Chave', `<span class="nf-chave">${fmtChave(n.chave)}</span>`], ['Pedida em', `${dataBR(n.criado)} ${horaBR(n.criado)}`], n.autorizada_em && ['Autorizada em', `${dataBR(n.autorizada_em)} ${horaBR(n.autorizada_em)}`],
      n.cancelada_em && ['Cancelada em', `${dataBR(n.cancelada_em)}: ${esc(n.cancel_motivo || '')}`]].filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="pilha nf-bts">${n.situacao === 'autorizada' ? `<button type="button" class="bt" data-nf="imp">${ico('imprimir')}${n.tipo === 'nfce' ? 'Imprimir cupom' : 'Abrir DANFE'}</button>` : ''}${n.xml_url ? '<button type="button" class="bt" data-nf="xml">Baixar XML</button>' : ''}${n.xml_cancelamento_url ? '<button type="button" class="bt" data-nf="xmlc">XML do cancelamento</button>' : ''}
      ${n.situacao === 'pendente' || n.situacao === 'autorizada' ? `<button type="button" class="bt" data-nf="atu">${ico('repete')}Atualizar situação</button>` : ''}${n.situacao === 'rejeitada' && podeEmitir() ? `<button type="button" class="bt bt-pri" data-nf="de-novo">Emitir de novo</button>` : ''}
      ${pc ? '<button type="button" class="bt bt-perigo" data-nf="canc">Cancelar a nota</button>' : ''}</div>
    ${n.situacao === 'rejeitada' ? `<p class="dica">${/NCM|CFOP|CSOSN|CEST|fiscal/i.test(n.motivo || '') ? 'Corrija o produto em <a href="#/fiscal-produtos?f=todos">Dados fiscais dos produtos</a> (pergunte ao contador) e emita de novo. ' : ''}A venda continua igual; só a nota não saiu.</p>` : ''}` });
  const vai = (k, f) => { const b = j.d.querySelector(`[data-nf="${k}"]`); if (b) b.onclick = async () => { b.disabled = true; try { await f(); } catch (e) { toast(e.message, 'erro'); } finally { b.disabled = false; } }; };
  j.d.querySelectorAll('a').forEach((a) => { a.onclick = () => j.fecha(); });
  vai('imp', async () => {
    if (n.danfe_url) return abrir(n.danfe_url); if (!S.demo) throw new Error('O emissor ainda não mandou o cupom desta nota. Toque em "Atualizar situação".');
    const env = (await DB.query('select enviado from ans_fiscal_notas where id = $1', [n.id])).rows[0]?.enviado, imp = document.getElementById('impresso'); if (!imp) return; imp.innerHTML = cupomDemo({ ...n, enviado: env }); window.print(); // só a simulação da demonstração
  });
  vai('xml', () => abrir(n.xml_url)); vai('xmlc', () => abrir(n.xml_cancelamento_url));
  vai('atu', async () => { const r = await fiscal({ acao: 'consultar', nota_id: n.id }); toast(`Situação: ${SIT[r.situacao]}`); j.fecha(); aoMudar?.(); });
  vai('de-novo', async () => { j.fecha(); await emitirNota(n.pedido_id, aoMudar); });
  vai('canc', async () => { j.fecha(); cancelarNota(n, aoMudar); });
}
function cancelarNota(n, aoMudar) {
  janela({ titulo: `Cancelar a ${TIPO[n.tipo]} nº ${n.numero}`, botao: 'Cancelar a nota', perigo: true, corpo: `<p>O cancelamento vai para a SEFAZ e não tem volta. A venda continua no Anshar; se o cliente devolveu, registre a troca ou cancele a venda também.</p>
    <label>Motivo (a SEFAZ exige de 15 a 255 letras)<textarea name="m" rows="3" minlength="15" maxlength="255" required placeholder="Ex.: Cliente desistiu da compra no balcão"></textarea></label><p class="dica">${n.tipo === 'nfce' ? 'NFC-e só cancela até 30 minutos depois de autorizada (alguns estados dão mais).' : 'NF-e cancela até 24 horas depois de autorizada.'} Depois do prazo, fale com o contador.</p>`,
  async envia(d) { if (d.m.trim().length < 15) throw new Error('Escreva o motivo com pelo menos 15 letras.'); await fiscal({ acao: 'cancelar', nota_id: n.id, motivo: d.m.trim() }); toast('Nota cancelada'); aoMudar?.(); } });
}

// ============================================================ emitir (venda rápida, vendas de hoje e pedido)
const campo = (n, rot, v = '', extra = '') => `<label>${rot}<input name="${n}" value="${esc(v || '')}" ${extra}></label>`;
export async function emitirNota(pedidoId, aoFim) {
  const e = await estado(true);
  if (!e.ligado) return janela({ titulo: 'Emitir nota fiscal', botao: '', corpo: desligado(e) });
  if (!podeEmitir()) throw new Error('O seu cargo não permite emitir nota.');
  const p = por('pedidos', pedidoId) || (await S.api.listar('pedidos', { eq: { id: pedidoId } }))[0]; if (!p) throw new Error('Venda não encontrada.');
  const c = p.cliente_id ? por('clientes', p.cliente_id) : null, cf = c ? (await S.api.listar('clientes_fiscal', { eq: { cliente_id: c.id } }).catch(() => []))[0] || {} : {};
  const doc = so(c?.documento), nfe0 = e.nfe && (doc.length === 14 || !e.nfce);
  const ufOp = (v) => UFS.map((u) => `<option ${u === (v || e.uf) ? 'selected' : ''}>${u}</option>`).join('');
  janela({ titulo: `Nota fiscal da venda ${p.numero}`, botao: 'Emitir nota', largo: true, corpo: `${faixaAmb(e)}<p>${esc(p.titulo)} · <b>${brl(p.total)}</b>${c ? ` · ${esc(c.nome)}` : ''}</p>
    <fieldset class="nf-tipo"><legend>Qual nota</legend>${e.nfce ? `<label><input type="radio" name="tipo" value="nfce" ${nfe0 ? '' : 'checked'}> NFC-e <small>cupom do consumidor, no balcão</small></label>` : ''}${e.nfe ? `<label><input type="radio" name="tipo" value="nfe" ${nfe0 ? 'checked' : ''}> NF-e <small>para empresa, ou com endereço de entrega</small></label>` : ''}</fieldset>
    <div data-t="nfce" ${nfe0 ? 'hidden' : ''}>${campo('doc_c', 'CPF ou CNPJ na nota (se o cliente pedir)', fmtDoc(doc), 'inputmode="numeric" maxlength="18" autocomplete="off"')}</div>
    <div data-t="nfe" ${nfe0 ? '' : 'hidden'}><div class="dois">${campo('doc', 'CPF ou CNPJ do cliente', fmtDoc(doc), 'inputmode="numeric" maxlength="18" autocomplete="off"')}${campo('nome', 'Nome ou razão social', c?.nome, 'maxlength="60"')}</div>
      <div class="dois">${campo('ie', 'Inscrição estadual (se tiver)', cf.ie, 'maxlength="20" placeholder="Em branco se não tiver"')}${campo('cep', 'CEP', cf.cep, 'inputmode="numeric" maxlength="9"')}</div>
      <div class="dois">${campo('logradouro', 'Rua', cf.logradouro, 'maxlength="60"')}${campo('numero', 'Número', cf.numero, 'maxlength="10"')}</div>
      <div class="dois">${campo('complemento', 'Complemento', cf.complemento, 'maxlength="60"')}${campo('bairro', 'Bairro', cf.bairro, 'maxlength="60"')}</div>
      <div class="dois">${campo('municipio', 'Cidade', cf.municipio, 'maxlength="60"')}<label>Estado<select name="uf">${ufOp(cf.uf)}</select></label></div>
      <p class="dica">O endereço fica guardado no cliente para a próxima nota. Nota para outro estado ainda não sai pelo Anshar.</p></div>
    <p class="dica">${CONTADOR}</p>`,
  aoAbrir(d) { const t = () => { const v = d.querySelector('[name=tipo]:checked')?.value; $$('[data-t]', d).forEach((x) => { x.hidden = x.dataset.t !== v; }); }; $$('[name=tipo]', d).forEach((r) => { r.onchange = t; }); },
  async envia(x) {
    const tipo = x.tipo || (e.nfce ? 'nfce' : 'nfe'), dest = tipo === 'nfce' ? { documento: so(x.doc_c) || null, nome: c?.nome } : { documento: so(x.doc), nome: x.nome, ie: x.ie, cep: so(x.cep), logradouro: x.logradouro, numero: x.numero, complemento: x.complemento, bairro: x.bairro, municipio: x.municipio, uf: x.uf };
    let n = await fiscal({ acao: 'emitir', pedido_id: p.id, tipo, destinatario: dest });
    for (let i = 0; n.situacao === 'pendente' && i < 3 && !S.demo; i++) { await new Promise((r) => setTimeout(r, 4000)); n = await fiscal({ acao: 'consultar', nota_id: n.id }).catch(() => n); } // NF-e costuma responder depois
    mudou(p.id); aoFim?.(); setTimeout(() => resultado(n, aoFim), 0);
  } });
}
function resultado(n, aoFim) {
  const ok = n.situacao === 'autorizada';
  const j = janela({ titulo: ok ? `${TIPO[n.tipo]} nº ${n.numero} autorizada` : n.situacao === 'pendente' ? 'Nota esperando a SEFAZ' : 'A nota não saiu', botao: '', corpo: `${ok ? `<p class="nf-ok">${ico('ok')}Nota autorizada${n.ambiente === 'homologacao' ? ' no ambiente de teste (sem valor fiscal)' : ''}.</p>` : `<p class="nf-motivo ${n.situacao === 'rejeitada' ? 'tarde' : ''}">${esc(n.motivo || '')}</p>`}
    ${(n.avisos || []).map((a) => `<p class="dica">${esc(a)}</p>`).join('')}${n.situacao === 'rejeitada' ? '<p class="dica">A venda continua igual. Corrija o que a SEFAZ apontou (o contador ajuda com a regra fiscal) e emita de novo.</p>' : ''}
    <div class="pilha"><button type="button" class="bt bt-pri" data-v="ver">Ver a nota</button><button type="button" class="bt" data-fecha>Fechar</button></div>` });
  j.d.querySelector('[data-v=ver]').onclick = () => { j.fecha(); verNota(n.id, aoFim).catch((e) => toast(e.message, 'erro')); };
}
// da venda: se já tem nota valendo, mostra; se não, emite
export async function notaDaVenda(pedidoId, aoFim) {
  const l = await S.api.rpc('fiscal_notas_de', { p_espaco: S.espaco, p_pedidos: [pedidoId] }), viva = l.find((x) => x.situacao === 'autorizada' || x.situacao === 'pendente');
  return viva ? verNota(viva.id, aoFim) : emitirNota(pedidoId, aoFim);
}
// vendas de hoje (venda rápida): troca o texto dos botões [data-nf-v] pela situação da nota
export async function marcaNotas(raiz, ids) {
  if (!ids.length || !veNota()) return; const l = await S.api.rpc('fiscal_notas_de', { p_espaco: S.espaco, p_pedidos: ids }).catch(() => []), m = {};
  l.forEach((x) => { if (!m[x.pedido_id] || x.situacao === 'autorizada') m[x.pedido_id] = x; });
  $$('[data-nf-v]', raiz).forEach((b) => { const x = m[b.dataset.nfV]; if (x && x.situacao !== 'cancelada') { b.textContent = x.situacao === 'autorizada' ? `${TIPO[x.tipo]} ${x.numero}` : SIT[x.situacao]; b.classList.add(x.situacao === 'rejeitada' ? 'nf-rej' : 'nf-tem'); } });
}

// ============================================================ bloco no pedido
const NP = {}; // notas por pedido
const mudou = (id) => { delete NP[id]; };
export function blocoNota(P) {
  if (!P?.id || P.etapa === 'orcamento' || !veNota()) return '';
  if (!NP[P.id]) { NP[P.id] = { l: null }; S.api.rpc('fiscal_notas_de', { p_espaco: S.espaco, p_pedidos: [P.id] }).then((l) => { NP[P.id] = { l }; if (location.hash.includes(P.id)) desenhar(true); }).catch(() => { NP[P.id] = { l: [] }; }); }
  const l = NP[P.id].l; if (!l) return '<section class="bloco nf-bloco"><h2>Nota fiscal</h2><p class="nada">Buscando…</p></section>';
  const viva = l.find((x) => x.situacao === 'autorizada') || l.find((x) => x.situacao === 'pendente'), ult = viva || l[0];
  return `<section class="bloco nf-bloco ${P.etapa === 'cancelado' && viva?.situacao === 'autorizada' ? 'urge' : ''}"><h2>Nota fiscal</h2>
    ${ult ? `<p>${TIPO[ult.tipo]}${ult.numero ? ` nº ${ult.numero}` : ''} ${etq(ult.situacao)}${ult.ambiente === 'homologacao' ? ' <span class="etq nf-teste">Teste</span>' : ''}</p>${ult.situacao === 'rejeitada' && ult.motivo ? `<p class="dica tarde">${esc(ult.motivo)}</p>` : ''}` : '<p class="nada">Esta venda ainda não tem nota.</p>'}
    ${P.etapa === 'cancelado' && viva?.situacao === 'autorizada' ? '<p class="tarde">A venda foi cancelada, mas a nota continua autorizada. Cancele a nota também.</p>' : ''}
    <div class="pilha">${ult ? `<button class="bt" data-a="nfVer" data-id="${ult.id}">Ver a nota</button>` : ''}${!viva && P.etapa !== 'cancelado' && podeEmitir() ? `<button class="bt ${ult ? '' : 'bt-pri'}" data-a="nfEmitir">${ico('pedidos')}${ult ? 'Emitir de novo' : 'Emitir nota'}</button>` : ''}</div></section>`;
}
export const acoesNota = (P) => ({
  nfEmitir: () => emitirNota(P().id, () => { mudou(P().id); desenhar(true); }),
  nfVer: (b) => verNota(b.dataset.id, () => { mudou(P().id); desenhar(true); }),
});

// ============================================================ tela: Notas fiscais
const L = { f: { mes: mesAgora(), situacao: '', tipo: '', texto: '' }, r: null, erro: '' };
const lerLista = async (pular = 0) => { try { const r = await S.api.rpc('fiscal_notas_lista', { p_espaco: S.espaco, f: { ...L.f, pular, limite: 50 } }); if (pular) L.r.linhas.push(...r.linhas); else L.r = r; L.erro = ''; } catch (e) { L.erro = e.message; } desenhar(true); };
const notas = {
  entra({ q } = {}) { if (q?.get('situacao')) L.f.situacao = q.get('situacao'); L.r = null; if (veNota()) { estado(true).then(() => desenhar(true)).catch(() => {}); lerLista(); } },
  render() {
    if (!veNota()) return semCargo('Notas fiscais'); const e = FS.est, r = L.r, s = r?.soma;
    return `<header class="cab"><h1>Notas fiscais</h1><div class="cab-dir">${e?.pode?.arquivo ? `<a class="bt" href="#/fiscal-mes">${ico('baixar')}Arquivo do mês</a>` : ''}${e?.pode?.config ? `<a class="bt" href="#/fiscal-config">${ico('ajustes')}Emissor</a>` : ''}</div></header>
    ${faixaAmb(e)}${e && !e.ligado ? desligado(e) : ''}${e?.sem_fiscal && e.pode.produtos ? `<p class="dica nf-falta">${ico('urgente')}<a href="#/fiscal-produtos">${plural(e.sem_fiscal, 'produto está', 'produtos estão')} sem dados fiscais</a>: venda com eles não sai com nota.</p>` : ''}
    ${s ? `<div class="tres-n"><div><b>${brl(s.autorizada)}</b><span>em notas autorizadas</span></div><div><b>${s.qtd.autorizada || 0}</b><span>autorizadas</span></div><div><b class="${s.qtd.rejeitada ? 'deve' : ''}">${s.qtd.rejeitada || 0}</b><span>rejeitadas</span></div><div><b>${s.qtd.pendente || 0}</b><span>esperando a SEFAZ</span></div></div>` : ''}
    <div class="filtros"><label class="so-leitor" for="nf-mes">Mês</label><input id="nf-mes" type="month" data-nf-f="mes" value="${L.f.mes}" max="${mesAgora()}"><label class="so-leitor" for="nf-tp">Tipo</label><select id="nf-tp" data-nf-f="tipo"><option value="">NFC-e e NF-e</option><option value="nfce" ${L.f.tipo === 'nfce' ? 'selected' : ''}>Só NFC-e</option><option value="nfe" ${L.f.tipo === 'nfe' ? 'selected' : ''}>Só NF-e</option></select>
      <label class="so-leitor" for="nf-q">Buscar</label><input id="nf-q" type="search" data-nf-f="texto" placeholder="Número, venda, cliente ou chave" value="${esc(L.f.texto)}"></div>
    <div class="filtros"><div class="troca nf-sit" role="group" aria-label="Situação">${[['', 'Todas'], ['autorizada', 'Autorizadas'], ['pendente', 'Esperando'], ['rejeitada', 'Rejeitadas'], ['cancelada', 'Canceladas']].map(([k, n]) => `<button data-a="sit" data-v="${k}" aria-pressed="${L.f.situacao === k}">${n}</button>`).join('')}</div></div>
    ${L.erro ? `<p class="vazio tarde">${esc(L.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab nf-tab"><thead><tr><th>Nota</th><th>Venda</th><th>Cliente</th><th class="d">Valor</th><th>Situação</th><th></th></tr></thead><tbody>${r.linhas.map((x) => `<tr><td data-l="Nota">${TIPO[x.tipo]} ${x.numero || '—'}<small>${dataBR(x.criado)} ${horaBR(x.criado)}${x.ambiente === 'homologacao' ? ' · teste' : ''}</small></td><td data-l="Venda"><a href="#/pedido/${x.pedido_id}">${x.pedido_numero}</a></td><td data-l="Cliente">${esc(x.destinatario?.nome || x.cliente || 'Consumidor')}</td><td class="d" data-l="Valor">${brl(x.valor)}</td><td data-l="Situação">${etq(x.situacao)}${x.situacao === 'rejeitada' && x.motivo ? `<small class="nf-mot">${esc(x.motivo.slice(0, 90))}</small>` : ''}</td><td class="ac"><button class="link" data-a="ver" data-id="${x.id}">Ver</button></td></tr>`).join('') || `<tr><td colspan="6" class="nada">${L.f.situacao || L.f.tipo || L.f.texto ? 'Nenhuma nota com esse filtro.' : 'Nenhuma nota neste mês. A nota sai pelo botão "Emitir nota" da venda rápida ou do pedido.'}</td></tr>`}</tbody></table></div>${r.total > r.linhas.length ? `<button class="bt" data-a="mais">Mostrar mais (${r.total - r.linhas.length})</button>` : ''}`}`;
  },
  muda(t) { if (t.dataset.nfF && t.dataset.nfF !== 'texto') { L.f[t.dataset.nfF] = t.value; lerLista(); } },
  digita(t) { if (t.dataset.nfF === 'texto') { L.f.texto = t.value; clearTimeout(L.tm); L.tm = setTimeout(() => lerLista(), 350); } },
  acoes: { sit(b) { L.f.situacao = b.dataset.v; lerLista(); }, mais: () => lerLista(L.r.linhas.length), ver: (b) => verNota(b.dataset.id, () => lerLista()) },
};

// ============================================================ tela: Nota fiscal · emissor (Administração)
const C = { erro: '' };
const config = {
  entra() { if (pode('admin')) estado(true).then(() => desenhar(true)).catch((e) => { C.erro = e.message; desenhar(true); }); },
  render() {
    if (!pode('admin')) return semCargo('Nota fiscal: emissor'); const e = FS.est; if (C.erro) return `<header class="cab"><h1>Nota fiscal: emissor</h1></header><p class="vazio tarde">${esc(C.erro)}</p>`; if (!e) return '<header class="cab"><h1>Nota fiscal: emissor</h1></header><p class="nada">Buscando…</p>';
    const g = S.ctx.grava, dis = g ? '' : 'disabled', cn = e.cnpj || (so(S.cfg.documento).length === 14 ? so(S.cfg.documento) : ''), tk = (a) => (e['token_' + a] ? `<b class="nf-sim">${ico('ok')}Colado${e.ambiente === a && e.token_fim ? `, termina em ${esc(e.token_fim)}` : ''}</b>` : '<span class="tarde">Não colado</span>');
    return `<header class="cab"><h1>Nota fiscal: emissor</h1><div class="cab-dir"><a class="bt" href="#/fiscal">Notas fiscais</a></div></header>${faixaAmb(e)}
    <div class="nf-grade"><section class="bloco-p"><h2>Situação <span>${e.ligado ? 'ligado' : 'ainda não ligado'}</span></h2><dl class="fatos">${[['Emissor', 'Focus NFe'], ['Ambiente', e.ambiente === 'producao' ? '<b>Produção (vale de verdade)</b>' : 'Homologação (teste)'], ['Regime', 'Simples Nacional'], ['Token de homologação', tk('homologacao')], ['Token de produção', tk('producao')], ['CSC da NFC-e', e.csc ? `<b class="nf-sim">${ico('ok')}Guardado</b>` : 'Não guardado'], ['Nota de teste autorizada', e.testou ? `<b class="nf-sim">${ico('ok')}Sim</b>` : 'Ainda não'], ['Produtos sem dados fiscais', e.sem_fiscal ? `<a href="#/fiscal-produtos">${e.sem_fiscal}</a>` : 'Nenhum']].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      ${g ? `<div class="pilha">${e.ambiente === 'producao' ? '<button class="bt" data-a="amb" data-v="homologacao">Voltar para teste (homologação)</button>' : `<button class="bt ${e.testou && e.token_producao ? 'bt-pri' : ''}" data-a="amb" data-v="producao">Passar para produção</button>`}</div>` : ''}</section>
      <section class="bloco-p"><h2>Como ligar</h2><ol class="nf-passos"><li>Crie a conta da empresa no <b>Focus NFe</b> (focusnfe.com.br). O plano é pago pela empresa, direto a eles; para NFC-e começa por volta de R$ 63 por mês.</li><li>No painel do Focus, cadastre a empresa, suba o certificado digital A1 e, para NFC-e, o CSC que a SEFAZ do seu estado dá.</li><li>Copie os tokens (teste e produção) e cole aqui embaixo.</li><li>Emita uma nota de teste numa venda, mostre ao contador e só então passe para produção.</li></ol><p class="dica">O certificado fica no emissor, não no Anshar. O token fica guardado só no servidor: depois de colado, ninguém vê de novo, nem o administrador.</p></section></div>
    <form class="bloco-p nf-form" data-f="cfg"><h2>Dados fiscais da empresa</h2><div class="dois"><label>CNPJ<input name="cnpj" value="${esc(fmtDoc(cn))}" inputmode="numeric" maxlength="18" required ${dis}></label><label>Razão social<input name="razao" value="${esc(e.razao || S.cfg.nome || '')}" maxlength="120" ${dis}></label></div>
      <div class="dois"><label>Inscrição estadual<input name="ie" value="${esc(e.ie || '')}" maxlength="20" placeholder="Só números, ou ISENTO" ${dis}></label><label>Estado<select name="uf" required ${dis}><option value="">Escolha</option>${UFS.map((u) => `<option ${u === e.uf ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div>
      <div class="dois"><label>Inscrição municipal (opcional)<input name="im" value="${esc(e.im || '')}" maxlength="20" ${dis}></label><label>Regime<select name="regime" disabled><option>Simples Nacional</option></select></label></div>
      <fieldset class="nf-tipo"><legend>Notas que a empresa emite</legend><label><input type="checkbox" name="nfce" ${e.nfce ? 'checked' : ''} ${dis}> NFC-e (cupom do consumidor)</label><label><input type="checkbox" name="nfe" ${e.nfe ? 'checked' : ''} ${dis}> NF-e (nota de venda com destinatário)</label></fieldset>
      <details class="nf-mais"><summary>Mais opções (o contador confirma)</summary><div class="dois"><label>Natureza da operação<input name="natureza" value="${esc(e.natureza)}" maxlength="60" ${dis}></label><label>CST do PIS e da COFINS na NF-e<input name="pis_cofins" value="${esc(e.pis_cofins)}" inputmode="numeric" maxlength="2" ${dis}></label></div><label>Identificador do CSC (NFC-e)<input name="csc_id" value="${esc(e.csc_id || '')}" inputmode="numeric" maxlength="6" ${dis}></label><p class="dica">No Simples Nacional o CST de PIS e COFINS costuma ser 49. A NFS-e (nota de serviço) ainda não sai pelo Anshar.</p></details>
      ${g ? '<button class="bt bt-pri">Salvar dados fiscais</button>' : ''}</form>
    <form class="bloco-p nf-form" data-f="tk"><h2>Token do emissor</h2><p>Cole o token da conta da empresa no Focus NFe. Ele é guardado só no servidor e nunca volta para esta tela.</p>
      <div class="dois"><label>Ambiente<select name="amb" ${dis}><option value="homologacao">Homologação (teste)</option><option value="producao">Produção</option></select></label><label>Token<input name="token" type="password" autocomplete="off" spellcheck="false" maxlength="200" placeholder="Cole aqui" ${dis}></label></div>
      <label>CSC da NFC-e (opcional; o emissor também pode guardar)<input name="csc" type="password" autocomplete="off" spellcheck="false" maxlength="60" ${dis}></label>
      ${g ? `<div class="pilha"><button class="bt bt-pri">Guardar token</button>${e.token_homologacao || e.token_producao ? '<button type="button" class="link perigo" data-a="tira">Tirar um token</button>' : ''}</div>` : ''}</form>`;
  },
  envia: {
    async cfg(d) { const p = { cnpj: so(d.cnpj), razao: d.razao, ie: d.ie, uf: d.uf, im: d.im, nfce: !!d.nfce, nfe: !!d.nfe, natureza: d.natureza, pis_cofins: d.pis_cofins, csc_id: d.csc_id, ambiente: FS.est.ambiente };
      if (!p.nfce && !p.nfe) throw new Error('Marque pelo menos um tipo de nota.'); FS.est = await S.api.rpc('fiscal_salvar', { p_espaco: S.espaco, p }); desenhar(true); toast('Dados fiscais salvos'); },
    async tk(d, f) { if (!d.token.trim() && !d.csc.trim()) throw new Error('Cole o token ou o CSC.'); FS.est = await S.api.rpc('fiscal_token', { p_espaco: S.espaco, p_ambiente: d.amb, p_token: d.token.trim() || null, p_csc: d.csc.trim() || null }); f.reset(); desenhar(true); toast('Guardado no servidor'); },
  },
  acoes: {
    async amb(b) { const e = FS.est, v = b.dataset.v; if (v === 'producao' && !(await confirma('Passar para produção?', 'Daqui em diante as notas valem de verdade para a SEFAZ e para o cliente. Confira com o contador se os dados fiscais dos produtos estão certos.', 'Passar para produção', false))) return;
      FS.est = await S.api.rpc('fiscal_salvar', { p_espaco: S.espaco, p: { ...e, ambiente: v } }); desenhar(true); toast(v === 'producao' ? 'Produção ligada: as notas valem de verdade' : 'Voltou para o ambiente de teste'); },
    tira() { janela({ titulo: 'Tirar um token', botao: 'Tirar o token', perigo: true, corpo: '<label>Qual<select name="a"><option value="homologacao">Homologação (teste)</option><option value="producao">Produção</option></select></label><p class="dica">Sem o token daquele ambiente, a nota não sai até colar de novo.</p>', async envia(d) { FS.est = await S.api.rpc('fiscal_token', { p_espaco: S.espaco, p_ambiente: d.a, p_token: '' }); desenhar(true); toast('Token tirado'); } }); },
  },
};

// ============================================================ tela: Dados fiscais dos produtos (edição em massa)
const PR = { qual: 'faltando', texto: '', r: null, pular: 0, marc: new Set(), ed: new Map(), erro: '' };
const POR_PAG = 100;
const lerProd = async () => { try { PR.r = await S.api.rpc('fiscal_produtos', { p_espaco: S.espaco, f: { qual: PR.qual, texto: PR.texto, pular: PR.pular, limite: POR_PAG } }); PR.erro = ''; } catch (e) { PR.erro = e.message; } desenhar(true); };
const valor = (x, k) => (PR.ed.get(x.id)?.[k] ?? x[k === 'unidade' ? 'unid_fiscal' : k] ?? (k === 'unidade' ? String(x.unidade || 'UN').toUpperCase() : k === 'origem' ? 0 : ''));
const podeProd = () => pode('estoque') || pode('admin');
const produtos = {
  get editando() { return PR.ed.size > 0; },
  entra({ q } = {}) { if (q?.get('f') === 'todos') PR.qual = 'todos'; PR.pular = 0; PR.r = null; PR.marc.clear(); PR.ed.clear(); if (podeProd()) lerProd(); },
  render() {
    if (!podeProd()) return semCargo('Dados fiscais dos produtos'); const r = PR.r, g = S.ctx.grava, todos = r?.linhas.length && r.linhas.every((x) => PR.marc.has(x.id));
    const sel = (n, op, v, id, rot) => `<label class="so-leitor" for="${n}-${id}">${rot}</label><select id="${n}-${id}" data-pf="${n}" data-id="${id}" ${g ? '' : 'disabled'}>${op.map(([k, t]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const opCs = [['', 'Escolha'], ...Object.entries(CSOSN)], opOr = ORIGEM.map((t, i) => [i, t]);
    return `<header class="cab"><h1>Dados fiscais dos produtos</h1>${r ? `<div class="cab-dir"><span class="nf-cont">${r.faltando ? plural(r.faltando, 'produto sem dados fiscais', 'produtos sem dados fiscais') : 'Todos os produtos têm dados fiscais'}</span></div>` : ''}</header>
    <p class="dica nf-contador">${CONTADOR} Mande esta lista ao contador e preencha com o que ele passar.</p>
    <div class="filtros"><div class="troca" role="group" aria-label="Mostrar"><button data-a="qual" data-v="faltando" aria-pressed="${PR.qual === 'faltando'}">Sem dados fiscais${r ? ` (${r.faltando})` : ''}</button><button data-a="qual" data-v="todos" aria-pressed="${PR.qual === 'todos'}">Todos os produtos</button></div><label class="so-leitor" for="pf-q">Buscar</label><input id="pf-q" type="search" data-pq placeholder="Nome, código, categoria ou NCM" value="${esc(PR.texto)}"></div>
    ${g && PR.marc.size ? `<div class="lote nf-lote" role="region" aria-label="Preencher os marcados"><b>${plural(PR.marc.size, 'marcado', 'marcados')}</b><label>NCM<input id="lt-ncm" inputmode="numeric" maxlength="10" placeholder="8 números"></label><label>CFOP<input id="lt-cfop" inputmode="numeric" maxlength="4" placeholder="5102"></label><label>CSOSN<select id="lt-csosn">${opCs.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label><label>Origem<select id="lt-origem"><option value="">Não mudar</option>${opOr.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label><label>Unidade<input id="lt-un" maxlength="6" placeholder="UN"></label><button class="bt bt-mini" data-a="lote">Pôr nos marcados</button><button class="link" data-a="desmarca">Desmarcar</button></div>` : ''}
    ${PR.erro ? `<p class="vazio tarde">${esc(PR.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab nf-ptab"><thead><tr><th class="nf-chk"><label class="so-leitor" for="pf-todos">Marcar todos</label><input type="checkbox" id="pf-todos" data-pt ${todos ? 'checked' : ''} ${g ? '' : 'disabled'}></th><th>Produto</th><th>NCM</th><th>CFOP</th><th>CSOSN</th><th>Origem</th><th></th></tr></thead><tbody>${r.linhas.map((x) => `<tr class="${PR.ed.has(x.id) ? 'nf-mudou' : ''}"><td class="nf-chk"><label class="so-leitor" for="pm-${x.id}">Marcar ${esc(x.nome)}</label><input type="checkbox" id="pm-${x.id}" data-pm="${x.id}" ${PR.marc.has(x.id) ? 'checked' : ''} ${g ? '' : 'disabled'}></td>
      <td data-l="Produto"><b>${esc(x.nome)}</b><small>${esc([x.codigo, x.categoria].filter(Boolean).join(' · '))}${x.tem ? '' : ' · <span class="tarde">sem dados fiscais</span>'}</small></td>
      <td data-l="NCM"><label class="so-leitor" for="ncm-${x.id}">NCM de ${esc(x.nome)}</label><input id="ncm-${x.id}" class="nf-in" data-pf="ncm" data-id="${x.id}" value="${esc(valor(x, 'ncm'))}" inputmode="numeric" maxlength="10" ${g ? '' : 'disabled'}></td>
      <td data-l="CFOP"><label class="so-leitor" for="cfop-${x.id}">CFOP de ${esc(x.nome)}</label><input id="cfop-${x.id}" class="nf-in nf-in4" data-pf="cfop" data-id="${x.id}" value="${esc(valor(x, 'cfop'))}" inputmode="numeric" maxlength="4" placeholder="5102" ${g ? '' : 'disabled'}></td>
      <td data-l="CSOSN">${sel('csosn', opCs, valor(x, 'csosn'), x.id, `CSOSN de ${esc(x.nome)}`)}</td><td data-l="Origem">${sel('origem', opOr, valor(x, 'origem'), x.id, `Origem de ${esc(x.nome)}`)}</td>
      <td class="ac">${g ? `<button class="link" data-a="extra" data-id="${x.id}" aria-label="Unidade, CEST e código de barras de ${esc(x.nome)}">Mais</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="7" class="nada">${PR.qual === 'faltando' && !PR.texto ? 'Todos os produtos têm dados fiscais.' : 'Nenhum produto com esse filtro.'}</td></tr>`}</tbody></table></div>
      <nav class="nf-pag" aria-label="Páginas"><span>${r.total ? `${PR.pular + 1} a ${Math.min(PR.pular + POR_PAG, r.total)} de ${r.total}` : ''}</span><span><button class="bt bt-mini" data-a="pag" data-v="-1" ${PR.pular ? '' : 'disabled'}>Anteriores</button><button class="bt bt-mini" data-a="pag" data-v="1" ${PR.pular + POR_PAG < r.total ? '' : 'disabled'}>Próximos</button></span></nav>`}
    ${g && PR.ed.size ? `<div class="nf-salva"><span>${plural(PR.ed.size, 'produto alterado', 'produtos alterados')}</span><button class="link" data-a="descarta">Desfazer</button><button class="bt bt-pri" data-a="salva">Salvar ${plural(PR.ed.size, 'produto', 'produtos')}</button></div>` : ''}`;
  },
  digita(t) { if (t.matches('[data-pq]')) { PR.texto = t.value; PR.pular = 0; clearTimeout(PR.tm); PR.tm = setTimeout(() => lerProd(), 350); return; } if (t.dataset.pf && t.tagName === 'INPUT') poe(t.dataset.id, t.dataset.pf, t.value, false); },
  muda(t) { if (t.dataset.pf && t.tagName === 'SELECT') poe(t.dataset.id, t.dataset.pf, t.value, true); else if (t.dataset.pm) { if (t.checked) PR.marc.add(t.dataset.pm); else PR.marc.delete(t.dataset.pm); desenhar(true); } else if (t.matches('[data-pt]')) { PR.r.linhas.forEach((x) => (t.checked ? PR.marc.add(x.id) : PR.marc.delete(x.id))); desenhar(true); } },
  acoes: {
    qual(b) { if (PR.ed.size) return toast('Salve ou desfaça as alterações antes de trocar a lista.', 'erro'); PR.qual = b.dataset.v; PR.pular = 0; PR.marc.clear(); lerProd(); },
    pag(b) { if (PR.ed.size) return toast('Salve ou desfaça as alterações antes de mudar de página.', 'erro'); PR.pular = Math.max(0, PR.pular + Number(b.dataset.v) * POR_PAG); PR.marc.clear(); lerProd(); },
    desmarca() { PR.marc.clear(); desenhar(true); }, descarta() { PR.ed.clear(); desenhar(true); },
    lote() { const v = { ncm: so(document.getElementById('lt-ncm')?.value), cfop: so(document.getElementById('lt-cfop')?.value), csosn: document.getElementById('lt-csosn')?.value, origem: document.getElementById('lt-origem')?.value, unidade: (document.getElementById('lt-un')?.value || '').trim().toUpperCase() };
      const k = Object.entries(v).filter(([, x]) => x !== '' && x != null); if (!k.length) throw new Error('Preencha o que vai para os marcados.');
      PR.marc.forEach((id) => k.forEach(([c, x]) => poe(id, c, x, false))); desenhar(true); toast(`Preenchido em ${plural(PR.marc.size, 'produto', 'produtos')}. Confira e salve.`); },
    extra(b) { const x = PR.r.linhas.find((y) => y.id === b.dataset.id); janela({ titulo: x.nome, botao: 'Pôr no produto', corpo: `<label>Unidade na nota (UN, KG, CX, L…)<input name="un" value="${esc(valor(x, 'unidade'))}" maxlength="6"></label><label>CEST (só para produto com substituição tributária)<input name="cest" value="${esc(valor(x, 'cest'))}" inputmode="numeric" maxlength="7"></label><label>Código de barras (GTIN/EAN)<input name="gtin" value="${esc(valor(x, 'gtin'))}" inputmode="numeric" maxlength="14"></label><p class="dica">Sem código de barras, a nota sai com "SEM GTIN".</p>`, envia(d) { poe(x.id, 'unidade', d.un.trim().toUpperCase() || 'UN', false); poe(x.id, 'cest', so(d.cest), false); poe(x.id, 'gtin', so(d.gtin), false); desenhar(true); } }); },
    async salva() {
      const linhas = [...PR.ed.keys()].map((id) => { const x = PR.r.linhas.find((y) => y.id === id) || { id }; return { item_id: id, ncm: so(valor(x, 'ncm')), cfop: so(valor(x, 'cfop')), csosn: valor(x, 'csosn'), origem: Number(valor(x, 'origem') || 0), unidade: valor(x, 'unidade'), cest: so(valor(x, 'cest')) || null, gtin: so(valor(x, 'gtin')) || null }; });
      const n = await S.api.rpc('fiscal_produtos_salvar', { p_espaco: S.espaco, p_linhas: linhas }); PR.ed.clear(); PR.marc.clear(); FS.quando = 0; toast(`${plural(n, 'produto salvo', 'produtos salvos')}`); await lerProd();
    },
  },
};
function poe(id, k, v, redesenha) { const x = PR.r?.linhas.find((y) => y.id === id); if (!x) return; const e = { ...(PR.ed.get(id) || {}) }; e[k] = v; PR.ed.set(id, e); if (redesenha) desenhar(true); else { const s = document.querySelector('.nf-salva span'); if (s) s.textContent = plural(PR.ed.size, 'produto alterado', 'produtos alterados'); else if (PR.ed.size === 1) { const a = document.activeElement?.id; desenhar(true); if (a) document.getElementById(a)?.focus(); } } }

// ============================================================ tela: Arquivo do mês para o contador
const M = { mes: '', r: null, z: null, erro: '' };
const anterior = () => { const [a, m] = mesAgora().split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };
const lerMes = async () => { M.z = null; try { M.r = await S.api.rpc('fiscal_mes', { p_espaco: S.espaco, p_mes: M.mes }); M.erro = ''; } catch (e) { M.erro = e.message; } desenhar(true); };
const podeMes = () => pode('financeiro') || pode('admin');
const mes = {
  entra() { if (!M.mes) M.mes = anterior(); M.r = null; if (podeMes()) lerMes(); },
  render() {
    if (!podeMes()) return semCargo('Arquivo do mês para o contador'); const r = M.r, aut = r?.linhas.filter((x) => x.situacao === 'autorizada' || x.situacao === 'cancelada') || [];
    return `<header class="cab"><h1>Arquivo do mês para o contador</h1></header>
    <p class="dica">Todo mês o contador precisa dos XMLs das notas. Aqui sai a planilha com todas as notas do mês e o arquivo ZIP com os XMLs, que o emissor da empresa junta a partir do dia 2 do mês seguinte.</p>
    <div class="filtros"><label class="nf-mes">Mês<input type="month" data-mes value="${M.mes}" max="${mesAgora()}"></label></div>
    ${M.erro ? `<p class="vazio tarde">${esc(M.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab"><thead><tr><th>Nota</th><th>Ambiente</th><th>Situação</th><th class="d">Quantas</th><th class="d">Valor</th></tr></thead><tbody>${r.resumo.map((x) => `<tr><td data-l="Nota">${TIPO[x.tipo]}</td><td data-l="Ambiente">${x.ambiente === 'producao' ? 'Produção' : 'Teste'}</td><td data-l="Situação">${etq(x.situacao)}</td><td class="d" data-l="Quantas">${x.qtd}</td><td class="d" data-l="Valor">${brl(x.valor)}</td></tr>`).join('') || '<tr><td colspan="5" class="nada">Nenhuma nota neste mês.</td></tr>'}</tbody></table></div>
      <div class="pilha nf-mes-bts">${r.linhas.length ? `<button class="bt" data-a="csv">${ico('baixar')}Baixar a planilha das notas</button>` : ''}${aut.length ? `<button class="bt bt-pri" data-a="zip">${ico('baixar')}Buscar o ZIP dos XMLs no emissor</button>` : ''}</div>
      ${M.z ? (M.z.zip_xml ? `<section class="bloco-p nf-zip"><h2>Arquivo pronto</h2><p><a class="bt bt-pri" href="${esc(M.z.zip_xml)}" target="_blank" rel="noopener">${ico('baixar')}Baixar os XMLs (ZIP)</a>${M.z.zip_danfe ? ` <a class="bt" href="${esc(M.z.zip_danfe)}" target="_blank" rel="noopener">DANFEs (ZIP)</a>` : ''}</p><p class="dica">Mande o ZIP e a planilha ao contador. O link vem do emissor e vale por alguns meses.</p></section>` : `<p class="dica nf-aviso">${esc(M.z.aviso || M.z.erro || '')}</p>`) : ''}
      ${r.linhas.some((x) => x.ambiente === 'homologacao') ? '<p class="dica">Notas de teste (homologação) não valem para a SEFAZ e não vão para o contador.</p>' : ''}`}`;
  },
  muda(t) { if (t.matches('[data-mes]') && /^\d{4}-\d{2}$/.test(t.value)) { M.mes = t.value; lerMes(); } },
  acoes: {
    csv() { baixarCSV(`notas-${M.mes}.csv`, M.r.linhas.map((x) => ({ tipo: TIPO[x.tipo], ambiente: x.ambiente === 'producao' ? 'Produção' : 'Teste', situacao: SIT[x.situacao], numero: x.numero ?? '', serie: x.serie ?? '', chave: x.chave ? `'${x.chave}` : '', valor: x.valor, data: dataBR(x.criado), autorizada_em: dataBR(x.autorizada_em), cancelada_em: dataBR(x.cancelada_em), venda: x.pedido, cliente: x.cliente || '', cpf_cnpj: x.documento ? fmtDoc(x.documento) : '', xml: x.xml_url || '', xml_cancelamento: x.xml_cancelamento_url || '', motivo: x.situacao === 'rejeitada' ? x.motivo || '' : '' }))); },
    async zip() { M.z = await fiscal({ acao: 'arquivo', espaco: S.espaco, mes: M.mes }); desenhar(true); },
  },
};

// ============================================================ rotas e menus
export const rotas = { fiscal: ['Notas fiscais', 'pedidos', notas], 'fiscal-config': ['Nota fiscal: emissor', 'ajustes', config], 'fiscal-produtos': ['Dados fiscais dos produtos', 'itens', produtos], 'fiscal-mes': ['Arquivo do mês para o contador', 'baixar', mes] };
export const menu = ['fiscal'];                                                         // Vendas
export const estoque = { rotas: {}, menu: ['fiscal-produtos'] };                          // Estoque
export const admin = { rotas: {}, menu: ['fiscal-config', 'fiscal', 'fiscal-produtos', 'fiscal-mes'] }; // Administração

// ============================================================ dados de exemplo da demonstração (sempre homologação, emissão simulada)
export async function demo(api, ctx) {
  const { ESPACO, id, db } = ctx; DB = db; const H = hoje();
  await db.query("select set_config('app.uid', $1, false)", [id(9, 0)]);
  try {
    await api.rpc('fiscal_salvar', { p_espaco: ESPACO, p: { cnpj: '11222333000181', ie: '123456789110', uf: 'SP', razao: 'Vento Sul Climatização Ltda', nfce: true, nfe: true } });
    await api.rpc('fiscal_token', { p_espaco: ESPACO, p_ambiente: 'homologacao', p_token: 'demonstracao-sem-rede-0000' });
    const I = Object.fromEntries((await api.listar('itens')).map((i) => [i.nome, i.id]));
    const F = [['Split 12.000 BTU inverter', '84151011', '5102', '102'], ['Suporte para condensadora', '73269090', '5102', '102'], ['Controle remoto universal', '85437099', '5102', '102'], ['Filtro de ar lavável', '84213990', '5405', '500', '0100100']];
    await api.rpc('fiscal_produtos_salvar', { p_espaco: ESPACO, p_linhas: F.filter(([n]) => I[n]).map(([n, ncm, cfop, csosn, cest]) => ({ item_id: I[n], ncm, cfop, csosn, origem: 0, unidade: 'UN', cest: cest || null })) });
    // notas das vendas de balcão já entregues, só com produto de dados fiscais completos
    const vendas = (await db.query(`select p.id, p.concluido_em from ans_pedidos p where p.espaco = $1 and p.etapa = 'concluido' and p.total > 0
      and not exists (select 1 from ans_pedido_itens x left join ans_itens_fiscal f on f.item_id = x.item_id where x.pedido_id = p.id and f.item_id is null)
      order by p.concluido_em desc limit 4`, [ESPACO])).rows;
    const deps = { usuario: (n, a) => api.rpc(n, a), servico: servicoDemo, provedor: () => PROVEDORES.falso };
    for (const [k, v] of vendas.entries()) {
      const n = await executar({ acao: 'emitir', pedido_id: v.id, tipo: 'nfce' }, deps);
      if (k === 3) await executar({ acao: 'cancelar', nota_id: n.id, motivo: 'Cliente desistiu da compra no balcão' }, deps);
      await db.query('update ans_fiscal_notas set criado = $2, autorizada_em = $2, cancelada_em = case when cancelada_em is not null then $2::timestamptz + interval \'10 minutes\' end where id = $1', [n.id, v.concluido_em]);
    }
    // uma rejeição de exemplo (NCM errado), numa venda de hoje sem nota
    const kit = (await db.query(`select p.id from ans_pedidos p where p.espaco = $1 and p.etapa = 'concluido' and not exists (select 1 from ans_fiscal_notas n where n.pedido_id = p.id) order by p.concluido_em desc limit 1`, [ESPACO])).rows[0];
    if (kit) await db.query("insert into ans_fiscal_notas (espaco, pedido_id, tipo, ambiente, provedor, ref, situacao, motivo, valor, criado) select $1, id, 'nfce', 'homologacao', 'focus', replace(gen_random_uuid()::text, '-', ''), 'rejeitada', '778: Informado NCM inexistente (simulação)', total, coalesce(concluido_em, now()) from ans_pedidos where id = $2", [ESPACO, kit.id]);
    void H;
  } finally { await db.query("select set_config('app.uid', '', false)"); }
}
