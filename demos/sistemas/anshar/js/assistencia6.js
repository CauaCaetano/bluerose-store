// Anshar · assistência técnica, parte 6 (37-assistencia6.sql): compra de aparelho usado (seminovo), pré-orçamento, retrabalho e fornecedores,
// e na folha da OS: etiqueta 50 x 30 mm, cor e memória, sinal, crédito do cliente, devolver peça ao estoque, recusado no link, termo de abandono,
// causa do retrabalho, conferência dos acessórios e retirada liberada na hora. Regras sem tela: assistencia6-regras.js.
import { esc, $, ico, brl, num, hoje, maisDias, dataBR, janela, toast, zap, encolhe } from './util.js';
import { S, por, pode, carregar, nomePessoa, falta, saldo } from './ponte.js';
import { desenhar, ir } from './app.js';
import { qrDaOS, janelaContestar } from './assistencia8.js'; // parte 8: QR na etiqueta e usado contestado
import { margemHTML, janelaUsado } from './assistencia7.js'; // parte 7: trava, lista antes de vender, defeito e margem
import { jaVeio, jaVeioHTML } from './assistencia-mais.js';
import { infoCliente, infoPronta, usarCredito, esqueceCliente } from './novo-vendas.js';
import { TIPOS, diasDesde, haDias } from './assistencia-regras.js';
import { lugarDe } from './campo10.js';
import { etiqueta, termoProcedencia, termoAbandono, CAUSAS, DESTINOS, CANAIS, CORES, MEMORIAS, resumoClienteTexto, nomeSeminovo, reservaTexto } from './assistencia6-regras.js';

const erro = (e) => toast(e.message, 'erro');
const aqui = (h) => location.hash.startsWith('#/' + h);
const podeLoja = () => pode('vender') || pode('estoque') || pode('gestao');
const imprime = (html, pagina) => { $('#impresso').innerHTML = html; document.getElementById('pg-a6')?.remove(); if (pagina) document.head.insertAdjacentHTML('beforeend', `<style id="pg-a6">@page { ${pagina} }</style>`);
  window.addEventListener('afterprint', () => document.getElementById('pg-a6')?.remove(), { once: true }); window.print(); };
// assinatura com o dedo ou o mouse; devolve a função de limpar
function assina(c, muda) {
  const x = c.getContext('2d'); let on = false; const base = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.lineWidth = 5; x.lineCap = 'round'; x.strokeStyle = '#0c1a38'; }; base();
  const p = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height]; };
  c.onpointerdown = (e) => { on = true; try { c.setPointerCapture(e.pointerId); } catch { /* sem captura */ } x.beginPath(); x.moveTo(...p(e)); }; c.onpointermove = (e) => { if (on) { x.lineTo(...p(e)); x.stroke(); } };
  c.onpointerup = c.onpointercancel = () => { if (on) { on = false; muda(c.toDataURL('image/png')); } };
  return () => { base(); muda(null); };
}
const foto = (f, lado = 1280, lim = 390000) => (f && f.size ? encolhe(f, lado, lim) : null);

// ================================================================ etiqueta 50 x 30 mm (na OS e logo depois de receber)
export function imprimirEtiqueta(P) {
  const c = por('clientes', P.cliente_id);
  imprime(etiqueta({ numero: P.numero, cliente: c?.nome, modelo: P.objeto || P.titulo, data: P.criado, lugar: lugarDe(P.id), empresa: S.cfg.nome, qr: qrDaOS(P.id) }), 'size: 50mm 30mm; margin: 0;');
}

// ================================================================ 15 resumo do cliente (abertura da OS e venda rápida)
const RC = new Map();
export function resumoCliente(cli) {
  if (!cli || !(pode('vender') || pode('receber'))) return '';
  if (!RC.has(cli)) { RC.set(cli, null); S.api.rpc('os_cliente_resumo', { p_espaco: S.espaco, p_cliente: cli }).then((r) => { RC.set(cli, r); desenhar(true); }).catch(() => {}); }
  return resumoClienteTexto(RC.get(cli));
}
export const esqueceResumo = (cli) => RC.delete(cli);

// ================================================================ 3 peças reservadas para OS aprovada (venda rápida)
let RS = { u: null, l: null, em: 0 };
export function reservaDe(itemId) {
  if (!S.unidade) return '';
  if (RS.u !== S.unidade || Date.now() - RS.em > 60000) { RS = { u: S.unidade, l: RS.u === S.unidade ? RS.l : [], em: Date.now() };
    S.api.rpc('os_reservadas', { p_espaco: S.espaco, p_unidade: S.unidade }).then((l) => { const mudou = JSON.stringify(l) !== JSON.stringify(RS.l); RS.l = l || []; if (mudou && aqui('venda')) desenhar(true); }).catch(() => {}); }
  const r = (RS.l || []).filter((x) => x.item_id === itemId); if (!r.length) return '';
  const av = r.find((x) => x.aviso); if (av) return `<small class="tarde">Não vender: ${esc(av.aviso)}</small>`;
  if (r.some((x) => x.reparo)) return '<small class="tarde">Em reparo interno</small>';
  return `<small class="${Number(r[0].livre) <= 0 ? 'tarde' : 'dica'}">${esc(reservaTexto(r[0]))}${Number(r[0].livre) > 0 ? `, livre ${r[0].livre}` : ''}</small>`;
}

// ================================================================ 1 compra de aparelho usado
const US = { d: null, r: new Map(), so: 'estoque' };
const lerUS = async () => { US.d = await S.api.listar('os_usados', { cols: 'id,item_id,cliente_id,aparelho,marca,modelo,serie,cor,armazenamento,estado,valor,forma,vendedor_nome,vendedor_doc,situacao,reparo_obs,criado', ordem: [['criado', 'desc']], limite: 300 });
  US.r = new Map((await S.api.rpc('os_usado_resumo', { p_espaco: S.espaco }).catch(() => [])).map((x) => [x.id, x])); RS.em = 0; if (aqui('os-usados')) desenhar(true); };
const situUS = (x) => (US.r.get(x.id)?.devolvido ? ['vendido', 'Devolvido'] : x.item_id && saldo(x.item_id) <= 0 ? ['vendido', 'Vendido'] : US.r.get(x.id)?.bloqueado ? ['reparo', 'Travado'] : x.situacao === 'reparo' ? ['reparo', 'Em reparo interno'] : ['venda', 'À venda']);
const usados = {
  entra() { US.d = null; if (podeLoja()) lerUS().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Compra de aparelho usado</h1><p class="dica">O aparelho vira item “Seminovo” no estoque. Pode ir para reparo interno antes de vender. Pago em crédito, entra como troca na compra do cliente.</p></div><div class="cab-dir">${S.ctx.grava && podeLoja() ? `<button class="bt bt-pri" data-a="usCompra">${ico('mais')}Comprar aparelho usado</button>` : ''}</div></header>`;
    if (!podeLoja()) return `${cab}<p class="vazio">A sua conta não compra aparelho usado. Quem libera é o administrador.</p>`;
    if (!US.d) return `${cab}<p class="nada">Buscando…</p>`;
    const conta = (k) => US.d.filter((x) => situUS(x)[0] === k).length, L = US.d.filter((x) => US.so === 'todos' || (US.so === 'estoque' ? situUS(x)[0] !== 'vendido' : situUS(x)[0] === US.so));
    return `${cab}<div class="rc-sits" role="group" aria-label="Mostrar"><button data-a="usSo" data-v="estoque" aria-pressed="${US.so === 'estoque'}">Na loja <b>${conta('venda') + conta('reparo')}</b></button><button data-a="usSo" data-v="reparo" aria-pressed="${US.so === 'reparo'}">Em reparo <b>${conta('reparo')}</b></button><button data-a="usSo" data-v="vendido" aria-pressed="${US.so === 'vendido'}">Vendidos <b>${conta('vendido')}</b></button><button data-a="usSo" data-v="todos" aria-pressed="${US.so === 'todos'}">Todos <b>${US.d.length}</b></button></div>
    <div class="rola"><table class="tab"><thead><tr><th>Aparelho</th><th>Quem vendeu</th><th class="d">Pago</th><th>Situação</th><th></th></tr></thead><tbody>${L.map((x) => { const [k, n] = situUS(x), it = por('itens', x.item_id); return `<tr>
      <td><b>${esc(nomeSeminovo(x))}</b><small>IMEI ou série ${esc(x.serie)}${x.estado ? ` · ${esc(x.estado)}` : ''}</small></td>
      <td data-l="Quem vendeu">${esc(x.vendedor_nome)}<small>${dataBR(x.criado)}</small></td>
      <td class="d" data-l="Pago">${brl(x.valor)}<small>${x.forma === 'credito' ? `crédito para ${esc(por('clientes', x.cliente_id)?.nome || 'o cliente')}` : x.forma === 'pix' ? 'Pix' : 'dinheiro'}</small></td>
      <td data-l="Situação"><span class="etq ${k === 'reparo' ? 'sit-peca' : k === 'vendido' ? 'e-concluido' : 'sit-pronto'}">${n}</span>${it && k !== 'vendido' ? `<small>vende por ${brl(it.preco)}</small>` : ''}${x.reparo_obs && k === 'reparo' ? `<small>${esc(x.reparo_obs)}</small>` : ''}${k !== 'vendido' && US.r.get(x.id)?.impede ? '<small class="deve">Falta liberar para venda</small>' : ''}${margemHTML(US.r.get(x.id))}</td>
      <td class="ac">${S.ctx.grava && k !== 'vendido' ? `<button class="link" data-a="usSit" data-id="${x.id}">${k === 'reparo' ? 'Pôr à venda' : 'Mandar para reparo'}</button>` : ''}<button class="link" data-a="usConf" data-id="${x.id}">Conferir e margem</button>${S.ctx.grava && k !== 'vendido' ? `<button class="link" data-a="usContesta" data-id="${x.id}">Contestado ou roubado</button>` : ''}<button class="link" data-a="usTermo" data-id="${x.id}">Termo</button></td></tr>`; }).join('') || `<tr><td colspan="5" class="nada">${US.d.length ? 'Nada com esse filtro.' : 'Nenhum aparelho usado comprado ainda.'}</td></tr>`}</tbody></table></div>`;
  },
  acoes: {
    usSo(b) { US.so = b.dataset.v; desenhar(true); },
    usCompra: () => janelaCompra(),
    usContesta(b) { janelaContestar(b.dataset.id, [], lerUS); },
    usConf(b) { janelaUsado(US.d.find((y) => y.id === b.dataset.id), US.r.get(b.dataset.id), lerUS); },
    usSit(b) { const x = US.d.find((y) => y.id === b.dataset.id), it = por('itens', x.item_id), vai = x.situacao === 'reparo' ? 'venda' : 'reparo';
      janela({ titulo: vai === 'reparo' ? 'Mandar para reparo interno' : 'Pôr à venda', botao: 'Salvar', corpo: vai === 'reparo' ? `<p>Enquanto estiver em reparo, ${esc(nomeSeminovo(x))} não sai na venda rápida.</p><label>O que vai fazer<input name="obs" maxlength="300" placeholder="Ex.: trocar a bateria"></label>`
        : `<div class="dois"><label>Custo do reparo<input name="custo" inputmode="decimal" placeholder="0,00"><small class="dica">Soma no custo do aparelho.</small></label><label>Preço de venda<input name="preco" inputmode="decimal" value="${it ? String(it.preco).replace('.', ',') : ''}"></label></div>`,
      async envia(d) { await S.api.rpc('os_usado_situacao', { p_id: x.id, p: { situacao: vai, obs: d.obs || '', custo: d.custo ? num(d.custo) : 0, preco: d.preco ? num(d.preco) : '' } }); await carregar('itens'); await lerUS(); toast(vai === 'reparo' ? 'Aparelho em reparo interno' : 'Aparelho à venda'); } }); },
    async usTermo(b) { const [x] = await S.api.listar('os_usados', { eq: { id: b.dataset.id } }); if (!x) throw new Error('Aparelho não encontrado.');
      imprime(`<article class="folha termo-us"><h1>Termo de procedência</h1><p><b>${esc(S.cfg.nome)}</b>, ${dataBR(x.criado)}</p><p>${esc(x.termo)}</p>
        <dl><div><dt>Aparelho</dt><dd>${esc(nomeSeminovo(x))}</dd></div><div><dt>IMEI ou série</dt><dd>${esc(x.serie)}</dd></div><div><dt>Estado</dt><dd>${esc(x.estado || 'Não anotado')}</dd></div><div><dt>Valor</dt><dd>${brl(x.valor)}</dd></div><div><dt>Quem vendeu</dt><dd>${esc(x.vendedor_nome)}, ${esc(x.vendedor_doc)}</dd></div></dl>
        <div class="termo-fotos"><figure><img src="${esc(x.foto_doc)}" alt=""><figcaption>Documento</figcaption></figure><figure><img src="${esc(x.foto_aparelho)}" alt=""><figcaption>Aparelho</figcaption></figure></div>
        <figure class="termo-ass"><img src="${esc(x.assinatura)}" alt=""><figcaption>Assinatura de ${esc(x.vendedor_nome)}</figcaption></figure></article>`); },
  },
};
function janelaCompra() {
  let ass = null, tAv = 0; const cl = S.D.clientes.filter((c) => c.ativo).slice(0, 500);
  const termo = (f) => termoProcedencia({ empresa: S.cfg.nome, vendedor: f.vn.value.trim(), documento: f.vd.value.trim(), modelo: [f.marca.value, f.modelo.value, f.arm.value].filter(Boolean).join(' '), serie: f.serie.value.trim(), valor: num(f.valor.value) });
  janela({ titulo: 'Comprar aparelho usado', botao: 'Comprar e pôr no estoque', largo: true, corpo: `
    <div class="dois"><label>Tipo<select name="aparelho">${TIPOS.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label><label>Marca<input name="marca" maxlength="60" placeholder="Apple"></label></div>
    <div class="dois"><label>Modelo *<input name="modelo" required maxlength="80" placeholder="iPhone 11"></label><label>IMEI ou número de série *<input name="serie" required maxlength="40" inputmode="numeric" placeholder="Disque *#06#"></label></div><div data-imei></div>
    <div class="dois"><label>Cor<input name="cor" maxlength="40" list="a6-cores"><datalist id="a6-cores">${CORES.map((c) => `<option>${c}</option>`).join('')}</datalist></label><label>Armazenamento<select name="arm"><option value="">Não anotado</option>${MEMORIAS.map((m) => `<option>${m}</option>`).join('')}</select></label></div>
    <label>Estado<input name="estado" maxlength="300" placeholder="Ex.: riscos na traseira, bateria 82%"></label>
    <div class="dois"><label>Quanto a loja paga *<input name="valor" required inputmode="decimal"></label><label>Preço de venda<input name="pv" inputmode="decimal" placeholder="Pode deixar para depois"></label></div>
    <fieldset class="rc-radio"><legend>Como a loja paga</legend><label class="caixinha"><input type="radio" name="forma" value="pix" checked><span>Pix</span></label><label class="caixinha"><input type="radio" name="forma" value="dinheiro"><span>Dinheiro do caixa</span></label><label class="caixinha"><input type="radio" name="forma" value="credito"><span>Crédito na loja (troca)<small>O valor vira crédito do cliente e abate na compra ou no conserto.</small></span></label></fieldset>
    <label data-cli hidden>Cliente que recebe o crédito<input name="cli" list="a6-cli" maxlength="120" placeholder="Nome do cliente"><datalist id="a6-cli">${cl.map((c) => `<option value="${esc(c.nome)}"></option>`).join('')}</datalist></label>
    <div class="dois"><label>Nome de quem vende *<input name="vn" required maxlength="120"></label><label>Documento (RG ou CPF) *<input name="vd" required maxlength="30"></label></div>
    <div class="dois"><label>Foto do documento *<input type="file" name="fdoc" accept="image/*" capture="environment" required></label><label>Foto do aparelho *<input type="file" name="fap" accept="image/*" capture="environment" required></label></div>
    <p class="dica a6-termo" data-termo></p><canvas class="assina-c rc-assina" width="900" height="260" aria-label="Assinatura de quem vende: assine com o dedo ou com o mouse"></canvas><button type="button" class="link" data-limpa>Limpar a assinatura</button>`,
  aoAbrir(d) { const f = d.querySelector('form'), t = d.querySelector('[data-termo]'), av = d.querySelector('[data-imei]'), mostra = () => { t.textContent = termo(f); };
    f.addEventListener('input', (e) => { mostra(); if (e.target.name === 'serie') { clearTimeout(tAv); const v = e.target.value; tAv = setTimeout(async () => { const l = await jaVeio(v).catch(() => null), dk = (US.d || []).filter((x) => String(x.serie).replace(/\D/g, '') === v.replace(/\D/g, '') && v.replace(/\D/g, '').length >= 8);
      av.innerHTML = `${jaVeioHTML(l, v)}${dk.length ? `<p class="aviso-p">Este IMEI já foi comprado pela loja em ${dataBR(dk[0].criado)}, de ${esc(dk[0].vendedor_nome)}. Confira antes de comprar de novo.</p>` : ''}`; }, 500); } });
    f.addEventListener('change', (e) => { if (e.target.name === 'forma') d.querySelector('[data-cli]').hidden = e.target.value !== 'credito'; });
    mostra(); const limpa = assina(d.querySelector('canvas'), (v) => { ass = v; }); d.querySelector('[data-limpa]').onclick = limpa; },
  async envia(d, f) {
    if (!ass) throw new Error('Falta a assinatura de quem vende no termo.');
    const c = d.forma === 'credito' ? cl.find((x) => x.nome.toLowerCase() === d.cli.trim().toLowerCase()) : null; if (d.forma === 'credito' && !c) throw new Error('Escolha um cliente cadastrado para receber o crédito.');
    const [fd, fa] = await Promise.all([foto(f.fdoc.files[0]), foto(f.fap.files[0])]); if (!fd || !fa) throw new Error('Tire as duas fotos: documento e aparelho.');
    await S.api.rpc('os_usado_comprar', { p_espaco: S.espaco, p: { unidade_id: S.unidade, aparelho: d.aparelho, marca: d.marca, modelo: d.modelo, serie: d.serie, cor: d.cor, armazenamento: d.arm, estado: d.estado, valor: num(d.valor), preco_venda: d.pv ? num(d.pv) : 0, forma: d.forma, cliente_id: c?.id || null, vendedor_nome: d.vn, vendedor_doc: d.vd, foto_doc: fd, foto_aparelho: fa, assinatura: ass, termo: termo(f) } });
    if (c) esqueceCliente(c.id); await carregar('itens', 'saldos', 'lancamentos'); if (aqui('os-usados')) await lerUS(); toast(c ? `Aparelho no estoque. ${brl(num(d.valor))} de crédito para ${c.nome}` : 'Aparelho comprado e no estoque como seminovo');
  } });
}

// ================================================================ 4 pré-orçamento (WhatsApp ou foto, sem o aparelho)
const PO = { d: null, so: 'aberto' };
const lerPO = async () => { PO.d = await S.api.listar('os_preorc', { ordem: [['criado', 'desc']], limite: 300 }); if (aqui('os-preorc')) desenhar(true); };
export const preorcDe = (id) => (PO.d || []).find((x) => x.id === id) || null;
export async function lerPreorc(id) { return preorcDe(id) || (await S.api.listar('os_preorc', { eq: { id } }))[0] || null; }
const preorc = {
  entra() { PO.d = null; if (pode('vender')) lerPO().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Pré-orçamentos</h1><p class="dica">Preço passado pelo WhatsApp ou por foto, antes do aparelho chegar. Quando o cliente trouxer, “Receber o aparelho” já abre a OS com tudo preenchido.</p></div><div class="cab-dir">${S.ctx.grava && pode('vender') ? `<button class="bt bt-pri" data-a="poNovo">${ico('mais')}Novo pré-orçamento</button>` : ''}</div></header>`;
    if (!pode('vender')) return `${cab}<p class="vazio">A sua conta não faz pré-orçamento.</p>`;
    if (!PO.d) return `${cab}<p class="nada">Buscando…</p>`;
    const conta = (k) => PO.d.filter((x) => x.situacao === k).length, L = PO.d.filter((x) => x.situacao === PO.so);
    return `${cab}<div class="rc-sits" role="group" aria-label="Mostrar"><button data-a="poSo" data-v="aberto" aria-pressed="${PO.so === 'aberto'}">Sem resposta <b>${conta('aberto')}</b></button><button data-a="poSo" data-v="recebido" aria-pressed="${PO.so === 'recebido'}">Viraram OS <b>${conta('recebido')}</b></button><button data-a="poSo" data-v="perdido" aria-pressed="${PO.so === 'perdido'}">Não vieram <b>${conta('perdido')}</b></button></div>
    <div class="rola"><table class="tab"><thead><tr><th>Cliente</th><th>Aparelho e defeito</th><th class="d">Valor</th><th>Desde</th><th></th></tr></thead><tbody>${L.map((x) => { const c = por('clientes', x.cliente_id), d = diasDesde(x.criado); return `<tr>
      <td>${x.foto ? `<img class="po-foto" src="${esc(x.foto)}" alt="">` : ''}<b>${esc(c?.nome || x.nome || 'Sem nome')}</b><small>${esc(c?.telefone || x.telefone || 'sem telefone')} · ${esc(CANAIS[x.canal])}</small></td>
      <td data-l="Aparelho">${esc([x.marca, x.modelo].filter(Boolean).join(' '))}<small>${esc(x.defeito)}</small></td>
      <td class="d" data-l="Valor">${x.valor != null ? brl(x.valor) : '<span class="dica">a ver</span>'}</td>
      <td data-l="Desde" class="${x.situacao === 'aberto' && d >= 3 ? 'deve' : ''}">${haDias(d)}${x.pedido_id ? `<small><a href="#/pedido/${x.pedido_id}">Abrir a OS</a></small>` : ''}</td>
      <td class="ac">${x.situacao === 'aberto' && S.ctx.grava ? `<a class="bt bt-mini bt-pri" href="#/receber?pre=${x.id}">${ico('chegou')}Receber o aparelho</a>${(c?.telefone || x.telefone) ? `<button class="link" data-a="poZap" data-id="${x.id}">Cobrar a resposta</button>` : ''}<button class="link" data-a="poEdita" data-id="${x.id}">Editar</button><button class="link" data-a="poPerde" data-id="${x.id}">Não veio</button>` : x.situacao === 'perdido' && S.ctx.grava ? `<button class="link" data-a="poVolta" data-id="${x.id}">Voltar para sem resposta</button>` : ''}</td></tr>`; }).join('') || `<tr><td colspan="5" class="nada">${PO.so === 'aberto' ? 'Nenhum pré-orçamento esperando resposta.' : 'Nada aqui.'}</td></tr>`}</tbody></table></div>`;
  },
  acoes: {
    poSo(b) { PO.so = b.dataset.v; desenhar(true); },
    poNovo: () => janelaPreorc(null),
    poEdita: (b) => janelaPreorc(preorcDe(b.dataset.id)),
    async poPerde(b) { await S.api.rpc('os_preorc_fim', { p_id: b.dataset.id, p_situacao: 'perdido' }); await lerPO(); toast('Marcado: o cliente não veio'); },
    async poVolta(b) { await S.api.rpc('os_preorc_fim', { p_id: b.dataset.id, p_situacao: 'aberto' }); await lerPO(); toast('De volta para sem resposta'); },
    poZap(b) { const x = preorcDe(b.dataset.id), c = por('clientes', x.cliente_id), n = (c?.nome || x.nome || '').split(' ')[0];
      zap(c?.telefone || x.telefone, `Olá, ${n}! Aqui é da ${S.cfg.nome}. Sobre o ${[x.marca, x.modelo].filter(Boolean).join(' ')}${x.valor != null ? `: o conserto fica em ${brl(x.valor)}` : ''}. Quer trazer para a gente fazer? Atendemos ${S.cfg.endereco ? `na ${S.cfg.endereco}` : 'aqui na loja'}.`); },
  },
};
function janelaPreorc(x) {
  const c = x && por('clientes', x.cliente_id);
  janela({ titulo: x ? 'Editar pré-orçamento' : 'Novo pré-orçamento', botao: 'Salvar', largo: true, corpo: `
    <div class="dois"><label>Nome *<input name="nome" required maxlength="120" value="${esc(c?.nome || x?.nome || '')}"></label><label>WhatsApp<input name="tel" inputmode="tel" maxlength="30" value="${esc(c?.telefone || x?.telefone || '')}"></label></div>
    <div class="dois"><label>Marca<input name="marca" maxlength="60" value="${esc(x?.marca || '')}"></label><label>Modelo *<input name="modelo" required maxlength="80" value="${esc(x?.modelo || '')}" placeholder="Galaxy A12"></label></div>
    <label>Defeito que o cliente contou *<input name="defeito" required maxlength="500" value="${esc(x?.defeito || '')}"></label>
    <div class="dois"><label>Valor passado<input name="valor" inputmode="decimal" value="${x?.valor != null ? String(x.valor).replace('.', ',') : ''}" placeholder="Pode deixar em branco"></label><label>Por onde perguntou<select name="canal">${Object.entries(CANAIS).map(([k, n]) => `<option value="${k}" ${x?.canal === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="dois"><label>Foto que o cliente mandou<input type="file" name="foto" accept="image/*"></label><label>Observação<input name="obs" maxlength="300" value="${esc(x?.obs || '')}"></label></div>`,
  async envia(d, f) {
    const so = (t) => String(t || '').replace(/\D/g, ''), k = so(d.tel), cli = x?.cliente_id || (k.length >= 10 ? S.D.clientes.find((y) => y.ativo && so(y.telefone).endsWith(k.slice(-9)))?.id : null);
    const ft = f.foto.files[0] ? await encolhe(f.foto.files[0], 180, 15500, true) : null;
    await S.api.rpc('os_preorc_salvar', { p_espaco: S.espaco, p: { id: x?.id || null, cliente_id: cli || null, nome: d.nome, telefone: d.tel, marca: d.marca, modelo: d.modelo, defeito: d.defeito, valor: d.valor.trim() ? num(d.valor) : null, canal: d.canal, foto: ft, obs: d.obs } });
    await lerPO(); toast('Pré-orçamento salvo');
  } });
}

// ================================================================ 12 e 13 retrabalho por causa e por técnico; ranking de fornecedores
const QL = { de: maisDias(hoje(), -90), ate: hoje(), r: null, f: null };
const lerQL = async () => { [QL.r, QL.f] = await Promise.all([pode('gestao') ? S.api.rpc('os_retrabalho_resumo', { p_espaco: S.espaco, p_de: QL.de, p_ate: QL.ate }) : null, pode('gestao') || pode('estoque') ? S.api.rpc('os_fornecedores', { p_espaco: S.espaco, p_de: QL.de, p_ate: QL.ate }) : null]); if (aqui('os-qualidade')) desenhar(true); };
const qualidade = {
  entra() { QL.r = QL.f = null; if (pode('gestao') || pode('estoque')) lerQL().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Retrabalho e fornecedores</h1><p class="dica">Por que os aparelhos voltam, de qual técnico, e quais fornecedores mandam mais peça com defeito ou atrasam.</p></div></header>`;
    if (!(pode('gestao') || pode('estoque'))) return `${cab}<p class="vazio">Só a gestão e o estoque veem esta tela.</p>`;
    const per = `<form class="filtros" data-f="qlPer"><label>De<input type="date" name="de" value="${QL.de}"></label><label>Até<input type="date" name="ate" value="${QL.ate}"></label><button class="bt">Ver</button></form>`;
    if (!QL.f) return `${cab}${per}<p class="nada">Buscando…</p>`;
    const r = QL.r, C = Object.entries(CAUSAS);
    const ret = r ? `<section class="bloco-p"><h2>Retrabalho <span>${r.total}</span></h2>${r.total ? `<div class="a6-causas">${[...C, ['sem', 'Sem causa anotada']].map(([k, n]) => `<div><b>${r.causas[k] || 0}</b><span>${n}</span></div>`).join('')}</div>
      <div class="rola"><table class="tab"><thead><tr><th>Técnico</th><th class="d">Voltaram</th>${C.map(([, n]) => `<th class="d">${n}</th>`).join('')}</tr></thead><tbody>${r.tecnicos.map((t) => `<tr><td>${esc(t.tecnico ? nomePessoa(t.tecnico) : 'Sem técnico')}</td><td class="d" data-l="Voltaram">${t.total}</td><td class="d" data-l="${CAUSAS.peca}">${t.peca}</td><td class="d" data-l="${CAUSAS.tecnico}">${t.tecnico_erro}</td><td class="d" data-l="${CAUSAS.novo}">${t.novo}</td><td class="d" data-l="${CAUSAS.mau_uso}">${t.mau_uso}</td></tr>`).join('')}</tbody></table></div>
      ${r.sem_causa.length ? `<p class="dica">Sem causa anotada: ${r.sem_causa.map((x) => `<a href="#/pedido/${x.id}">OS ${x.numero}</a>`).join(', ')}. Anote na folha da OS.</p>` : ''}` : '<p class="nada">Nenhum aparelho voltou na garantia no período.</p>'}</section>` : '';
    const forn = `<section class="bloco-p"><h2>Fornecedores <span>${QL.f.length}</span></h2>${QL.f.length ? `<div class="rola"><table class="tab"><thead><tr><th>Fornecedor</th><th class="d">Peças com defeito</th><th class="d">Trocou ou creditou</th><th class="d">Recusou</th><th class="d">Peças usadas</th><th class="d">Prazo médio</th><th class="d">Atrasos</th></tr></thead><tbody>${QL.f.map((x, i) => `<tr><td><b>${i + 1}. ${esc(x.fornecedor)}</b></td><td class="d ${x.defeitos > 1 ? 'deve' : ''}" data-l="Com defeito">${x.defeitos}</td><td class="d" data-l="Trocou ou creditou">${x.resolvidas}</td><td class="d" data-l="Recusou">${x.recusadas}</td><td class="d" data-l="Peças usadas">${x.usadas}</td><td class="d" data-l="Prazo médio">${x.prazo != null ? `${String(x.prazo).replace('.', ',')} dias` : '—'}</td><td class="d" data-l="Atrasos">${x.atrasos + x.esperas_atrasadas}</td></tr>`).join('')}</tbody></table></div><p class="dica">Defeitos vêm de “Troca com fornecedor”. Prazo médio vem das compras que chegaram. Atrasos: compras depois da data prevista e peças esperadas que passaram da previsão.</p>` : '<p class="nada">Sem trocas nem compras no período.</p>'}</section>`;
    return `${cab}${per}${ret}${forn}`;
  },
  envia: { async qlPer(d) { if (!d.de || !d.ate || d.ate < d.de) throw new Error('Confira o período.'); QL.de = d.de; QL.ate = d.ate; QL.f = null; desenhar(true); await lerQL(); } },
};

// ================================================================ na folha da OS
const EX = new Map(); // pedido -> { recusados, retrabalho, abandono, conferencia, doc, linhas }
function extrasDe(P) {
  const k = `${P.etapa}|${P.total}|${P.pago}`; if (EX.has(P.id) && EX.get(P.id + ':k') === k) return EX.get(P.id); EX.set(P.id, EX.get(P.id) || null); EX.set(P.id + ':k', k); // muda a OS, lê de novo
  const um = (t, c) => S.api.listar(t, { eq: { pedido_id: P.id }, ...(c ? { cols: c } : {}) }).catch(() => []);
  Promise.all([um('os_recusados'), P.garantia_de ? um('os_retrabalho') : [], um('os_abandono'), P.etapa === 'concluido' ? um('os_conferencia') : [], P.etapa === 'concluido' ? um('os_retirada_doc', 'pedido_id,motivo,liberou,em') : [], ['concluido', 'cancelado'].includes(P.etapa) ? [] : um('pedido_itens', 'id,item_id,descricao,qtd')])
    .then(([r, t, a, c, d, l]) => { EX.set(P.id, { recusados: r, retrabalho: t[0] || null, abandono: a[0] || null, conferencia: c[0] || null, doc: d[0] || null, linhas: l }); if (location.hash.includes(P.id)) desenhar(true); });
  return null;
}
const relerOS = async (P, msg) => { EX.delete(P.id); await carregar('pedidos', 'saldos'); if (msg) toast(msg); ir(location.hash); };
const prazoRetirada = () => (S.cfg.os_retirada_dias != null ? Number(S.cfg.os_retirada_dias) : 90);

export function bloco(P, x) {
  if (!P?.id || !x?.ficha) return ''; const e = extrasDe(P) || {}, f = x.ficha, g = S.ctx.grava, aberto = !['concluido', 'cancelado'].includes(P.etapa);
  const pecas = aberto ? (e.linhas || []).filter((i) => por('itens', i.item_id)?.tipo === 'produto') : [], cli = P.cliente_id, cred = cli ? infoPronta(cli) : null;
  if (cli && !cred && (pode('vender') || pode('receber'))) infoCliente(cli).then(() => { if (location.hash.includes(P.id)) desenhar(true); }).catch(() => {});
  const parado = P.etapa === 'pronto' ? diasDesde(P.etapa_desde) : 0, ab = e.abandono;
  const linhas = [
    (f.cor || f.armazenamento) && `<li><span>Cor e memória</span><b>${esc([f.cor, f.armazenamento].filter(Boolean).join(', '))}</b></li>`,
    Number(cred?.credito) > 0 && `<li><span>Crédito do cliente</span><b class="vd-ok">${brl(cred.credito)}</b></li>`,
    e.recusados?.length && `<li class="quebra"><span>Recusado pelo cliente no link</span><b>${e.recusados.map((r) => `${esc(r.descricao)} (${brl(r.qtd * r.preco)})`).join(', ')}</b></li>`,
    e.retrabalho && `<li><span>Causa do retorno</span><b>${esc(CAUSAS[e.retrabalho.causa])}</b></li>`,
    ab && `<li class="quebra"><span>Termo de abandono</span><b>${dataBR(ab.em)}: ${esc(DESTINOS[ab.destino])}</b></li>`,
    e.conferencia && `<li class="quebra"><span>Acessórios na entrega</span><b>${e.conferencia.itens.map((c) => `${esc(c.a)} ${c.ok ? 'devolvido' : 'faltou'}`).join(', ')}</b></li>`,
    e.doc && `<li class="quebra"><span>Retirada liberada na hora</span><b>por ${esc(nomePessoa(e.doc.liberou))}, com foto do documento${e.doc.motivo ? `. ${esc(e.doc.motivo)}` : ''}</b></li>`,
  ].filter(Boolean);
  const bts = [
    `<button class="bt" data-a="a6Etq">${ico('imprimir')}Etiqueta 50 x 30 mm</button>`,
    g && aberto && (pode('vender') || pode('mover')) && `<button class="link" data-a="a6Cor">${f.cor || f.armazenamento ? 'Mudar cor e memória' : 'Anotar cor e memória'}</button>`,
    g && pode('receber') && aberto && Number(P.total) > 0 && falta(P) > 0 && Number(P.pago) === 0 && `<button class="link" data-a="a6Sinal">Receber sinal (abate na entrega)</button>`,
    g && pode('receber') && aberto && Number(cred?.credito) > 0 && falta(P) > 0 && `<button class="link" data-a="a6UsaCred">Usar o crédito do cliente</button>`,
    g && pode('gestao') && cli && `<button class="link" data-a="a6DaCred">Dar crédito ao cliente</button>`,
    g && P.garantia_de && (pode('vender') || pode('gestao')) && `<button class="link" data-a="a6Causa">${e.retrabalho ? 'Mudar a causa do retorno' : 'Anotar a causa do retorno'}</button>`,
    g && pode('gestao') && P.etapa === 'pronto' && !ab && parado >= prazoRetirada() && `<button class="link perigo" data-a="a6Aband">Fazer termo de abandono</button>`,
    ab && `<button class="link" data-a="a6AbandImp">Imprimir o termo de abandono</button>`,
  ].filter(Boolean);
  const dev = g && pecas.length && (pode('mover') || pode('vender')) ? `<details class="a6-dev"><summary>Peça não usada ou não serviu?</summary><ul class="curta">${pecas.map((i) => `<li><span>${esc(i.descricao)}<small>${Number(i.qtd)} un.</small></span><button class="link" data-a="a9Tira" data-id="${i.id}" data-qtd="${Number(i.qtd)}" data-nome="${esc(i.descricao)}">Tirar da OS</button></li>`).join('')}</ul></details>` : '';
  return `<section class="bloco a6-os"><h2>Mais desta OS</h2>${linhas.length ? `<ul class="curta">${linhas.join('')}</ul>` : ''}<div class="pilha">${bts.join('')}</div>${dev}</section>`;
}

export const acoes = (get) => ({
  a6Etq: () => imprimirEtiqueta(get()),
  a6Cor() { const P = get(); janela({ titulo: `Cor e memória, OS ${P.numero}`, botao: 'Salvar', corpo: `<div class="dois"><label>Cor<input name="cor" maxlength="40" list="a6-cores2"><datalist id="a6-cores2">${CORES.map((c) => `<option>${c}</option>`).join('')}</datalist></label><label>Armazenamento<select name="arm"><option value="">Não anotado</option>${MEMORIAS.map((m) => `<option>${m}</option>`).join('')}</select></label></div>`,
    async envia(d) { await S.api.rpc('os_ficha_mais', { p_pedido: P.id, p: { cor: d.cor, armazenamento: d.arm } }); await relerOS(P, 'Cor e memória anotadas'); } }); },
  a6Sinal() { const P = get(); janela({ titulo: `Sinal da OS ${P.numero}`, botao: 'Receber sinal', corpo: `<p>O sinal abate do total: na entrega, o cliente paga só o que falta. Total da OS: ${brl(P.total)}.</p><div class="dois"><label>Valor do sinal<input name="v" inputmode="decimal" required value="${String(Math.round(Number(P.total) / 2)).replace('.', ',')}"></label><label>Forma<select name="f"><option value="pix">Pix</option><option value="dinheiro">Dinheiro</option><option value="debito">Débito</option><option value="credito">Crédito</option></select></label></div>`,
    async envia(d) { const v = num(d.v); if (!(v > 0) || v > falta(P)) throw new Error(`O sinal vai de R$ 0,01 até ${brl(falta(P))}.`); await S.api.rpc('receber', { p_pedido: P.id, p_valor: v, p_forma: d.f }); await S.api.inserir('notas', { pedido_id: P.id, texto: `Sinal de ${brl(v)} recebido. Abate na entrega.` }); await relerOS(P, `Sinal de ${brl(v)} recebido`); } }); },
  a6UsaCred() { const P = get(); usarCredito(P.cliente_id, () => relerOS(P)); },
  a6DaCred() { const P = get(), c = por('clientes', P.cliente_id); janela({ titulo: `Dar crédito a ${c?.nome || 'cliente'}`, botao: 'Dar crédito', corpo: '<label>Valor<input name="v" inputmode="decimal" required></label><label>Motivo<input name="m" required maxlength="180" placeholder="Ex.: atraso no conserto, peça trocada sem custo"></label><p class="dica">O crédito fica no cliente e abate numa venda ou num conserto. Fica anotado quem deu.</p>',
    async envia(d) { await S.api.rpc('os_credito_gerar', { p_cliente: P.cliente_id, p_valor: num(d.v), p_motivo: d.m }); esqueceCliente(P.cliente_id); RC.delete(P.cliente_id); await relerOS(P, `Crédito de ${brl(num(d.v))} para ${c?.nome || 'o cliente'}`); } }); },
  a6Dev(b) { const P = get(), i = (EX.get(P.id)?.linhas || []).find((y) => y.id === b.dataset.id); janela({ titulo: 'Devolver peça ao estoque', botao: 'Devolver', corpo: `<p><b>${esc(i?.descricao || 'Peça')}</b> sai da conta desta OS e fica livre no estoque de novo.</p><label>Por que não usou<input name="m" required maxlength="200" placeholder="Ex.: o defeito era no conector"></label>`,
    async envia(d) { await S.api.rpc('os_devolver_peca', { p_pedido: P.id, p_linha: b.dataset.id, p_motivo: d.m }); RS.em = 0; await relerOS(P, 'Peça devolvida ao estoque'); } }); },
  a6Causa() { const P = get(); janela({ titulo: `Por que a OS ${P.numero} voltou`, botao: 'Salvar', corpo: `<fieldset class="rc-radio"><legend>Causa</legend>${Object.entries(CAUSAS).map(([k, n], j) => `<label class="caixinha"><input type="radio" name="c" value="${k}" ${j ? '' : 'checked'}><span>${n}</span></label>`).join('')}</fieldset><label>Detalhe<input name="o" maxlength="300"></label><p class="dica">Conta no relatório de retrabalho por causa e por técnico.</p>`,
    async envia(d) { await S.api.rpc('os_retrabalho_causa', { p_pedido: P.id, p_causa: d.c, p_obs: d.o }); await relerOS(P, 'Causa anotada'); } }); },
  a6Aband() { const P = get(); janela({ titulo: `Termo de abandono, OS ${P.numero}`, botao: 'Fazer o termo', perigo: true, corpo: `<p>Pronto ${haDias(diasDesde(P.etapa_desde))}, passou o prazo de ${prazoRetirada()} dias dos termos. O termo lista as datas e os avisos ao cliente.</p><fieldset class="rc-radio"><legend>Destino do aparelho</legend>${Object.entries(DESTINOS).map(([k, n], j) => `<label class="caixinha"><input type="radio" name="d" value="${k}" ${j ? '' : 'checked'}><span>${n}</span></label>`).join('')}</fieldset><label>Observação<input name="o" maxlength="300"></label>`,
    async envia(d) { const t = await S.api.rpc('os_abandono', { p_pedido: P.id, p: { destino: d.d, obs: d.o } }); EX.delete(P.id); toast('Termo de abandono registrado'); imprimeAbandono(P, { ...t, obs: d.o }); } }); },
  async a6AbandImp() { const P = get(), a = EX.get(P.id)?.abandono; if (!a) return; const x = await S.api.rpc('os_ficha', { p_pedido: P.id }); imprimeAbandono(P, { ...a, recebido: x?.ficha?.criado, numero: P.numero }); },
});
function imprimeAbandono(P, t) { imprime(termoAbandono({ empresa: S.cfg.nome, numero: P.numero, cliente: por('clientes', P.cliente_id)?.nome, aparelho: P.objeto || P.titulo, recebido: t.recebido, pronto_desde: t.pronto_desde, prazo_dias: t.prazo_dias, avisos: t.avisos, destino: t.destino, em: t.em, obs: t.obs })); }

// ================================================================ entrega: confere acessórios e libera quem não está na lista (chamado pela janela de entrega)
export const conferenciaHTML = (ac) => (ac?.length ? `<fieldset class="rc-radio a6-conf"><legend>Conferir o que veio junto</legend>${ac.map((a, i) => `<label class="caixinha"><input type="checkbox" name="cf${i}" value="${esc(a)}" checked><span>${esc(a)} devolvido</span></label>`).join('')}<label data-cfobs hidden>O que aconteceu com o que faltou<input name="cfobs" maxlength="300"></label></fieldset>` : '');
export const docHTML = '<div data-doc hidden class="a6-doc"><label>Foto do documento de quem retira *<input type="file" name="fdoc" accept="image/*" capture="environment"></label><label>Por que liberou<input name="lmotivo" maxlength="200" placeholder="Ex.: cliente ligou e autorizou"></label><p class="dica">Só o balcão ou a gestão libera. Fica anotado quem liberou, com a foto e a assinatura.</p></div>';
export function ligaEntrega(d) { const o = d.querySelector('[data-cfobs]'); d.querySelectorAll('.a6-conf input[type=checkbox]').forEach((c) => { c.onchange = () => { if (o) o.hidden = [...d.querySelectorAll('.a6-conf input[type=checkbox]')].every((y) => y.checked); }; }); }
export async function dadosEntrega(ac, d, f) {
  const conferencia = (ac || []).map((a, i) => ({ a, ok: !!d['cf' + i] }));
  const fd = f.fdoc?.files?.[0] ? await foto(f.fdoc.files[0]) : null;
  return { conferencia, obs: d.cfobs || '', foto_doc: fd, motivo: d.lmotivo || '' };
}

// ================================================================ rotas e menu
export const rotas = { 'os-usados': ['Compra de usados', 'venda', usados], 'os-preorc': ['Pré-orçamentos', 'zap', preorc], 'os-qualidade': ['Retrabalho e fornecedores', 'resultado', qualidade] };
export const menu = [['os-preorc', 'Pré-orçamentos', 'zap'], ['os-usados', 'Compra de usados', 'venda'], ['os-qualidade', 'Retrabalho e fornecedores', 'resultado']];

// ================================================================ demonstração (assistencia.js chama no fim)
export async function demo(api, { ESPACO, db, os, I, u, H, T1, mv, jl, pg, rs }) {
  const png = (cor) => { const c = document.createElement('canvas'); c.width = 120; c.height = 80; const x = c.getContext('2d'); x.fillStyle = cor; x.fillRect(0, 0, 120, 80); x.fillStyle = '#fff'; x.fillRect(12, 12, 60, 8); x.fillRect(12, 30, 90, 6); x.fillRect(12, 44, 70, 6); return c.toDataURL('image/jpeg', 0.7); };
  const ass = (() => { const c = document.createElement('canvas'); c.width = 300; c.height = 80; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 80); x.strokeStyle = '#0c1a38'; x.lineWidth = 3; x.beginPath(); x.moveTo(20, 55); x.bezierCurveTo(60, 10, 90, 70, 130, 35); x.bezierCurveTo(160, 15, 200, 65, 270, 30); x.stroke(); return c.toDataURL('image/png'); })();
  // 1 dois usados: um à venda, outro em reparo interno; um terceiro entrou como troca (crédito)
  const compra = (p) => api.rpc('os_usado_comprar', { p_espaco: ESPACO, p: { unidade_id: u.id, foto_doc: png('#33466e'), foto_aparelho: png('#1d2b45'), assinatura: ass, forma: 'pix', ...p, termo: termoProcedencia({ empresa: 'Ponto Cell Assistência', vendedor: p.vendedor_nome, documento: p.vendedor_doc, modelo: `${p.marca} ${p.modelo}`, serie: p.serie, valor: p.valor }) } });
  await compra({ aparelho: 'celular', marca: 'Apple', modelo: 'iPhone 11', armazenamento: '128 GB', cor: 'Preto', serie: '353912110987001', estado: 'Riscos leves na traseira, bateria 84%', valor: 950, preco_venda: 1590, vendedor_nome: 'Paulo Mendes', vendedor_doc: '12.345.678-9' });
  const r2 = await compra({ aparelho: 'celular', marca: 'Samsung', modelo: 'Galaxy S21 FE', armazenamento: '128 GB', cor: 'Verde', serie: '355667788990011', estado: 'Tela com mancha no canto', valor: 700, preco_venda: 1350, vendedor_nome: 'Tiago Rocha', vendedor_doc: '987.654.321-00', forma: 'dinheiro' }).catch(() => compra({ aparelho: 'celular', marca: 'Samsung', modelo: 'Galaxy S21 FE', armazenamento: '128 GB', cor: 'Verde', serie: '355667788990011', estado: 'Tela com mancha no canto', valor: 700, preco_venda: 1350, vendedor_nome: 'Tiago Rocha', vendedor_doc: '987.654.321-00' }));
  await api.rpc('os_usado_situacao', { p_id: r2.id, p: { situacao: 'reparo', obs: 'Trocar a tela antes de vender' } });
  const mvC = (await db.query('select cliente_id from ans_pedidos where id = $1', [mv.id])).rows[0].cliente_id;
  await compra({ aparelho: 'celular', marca: 'Motorola', modelo: 'Moto G60', armazenamento: '128 GB', cor: 'Azul', serie: '359900112233440', estado: 'Bom estado', valor: 450, preco_venda: 799, vendedor_nome: 'Marcos Vinícius', vendedor_doc: '22.333.444-5', forma: 'credito', cliente_id: mvC });
  // 2 crédito dado pela gestão com motivo
  const jlC = (await db.query('select cliente_id from ans_pedidos where id = $1', [jl.id])).rows[0].cliente_id;
  await api.rpc('os_credito_gerar', { p_cliente: jlC, p_valor: 30, p_motivo: 'Conserto atrasou um dia' });
  // 17 cor e memória das OS abertas
  for (const [r, cor, arm] of [[jl, 'Preto', '128 GB'], [mv, 'Branco', '64 GB'], [pg, 'Azul', '128 GB'], [rs, 'Cinza', '64 GB']]) await api.rpc('os_ficha_mais', { p_pedido: r.id, p: { cor, armazenamento: arm } });
  // 9 sinal: Júlia deixou metade
  await api.rpc('receber', { p_pedido: jl.id, p_valor: 150, p_forma: 'pix' }); await api.inserir('notas', { pedido_id: jl.id, texto: 'Sinal de R$ 150,00 recebido. Abate na entrega.' });
  // 3 a tela do A54 fica reservada para a OS da Júlia (aprovada)
  await api.rpc('os_somar_item', { p_pedido: jl.id, p_item: I['Tela Galaxy A54 OLED'].id, p_qtd: 1 }).catch(() => {});
  // 4 pré-orçamentos: dois esperando resposta, um que virou OS
  for (const [nome, tel, marca, modelo, def, val, canal, dias] of [['Bianca Lopes', '(21) 99812-3344', 'Apple', 'iPhone 12', 'Tela trincada, mandou foto', 690, 'foto', 4], ['Seu Joaquim', '(21) 98111-2233', 'Samsung', 'Galaxy A32', 'Não segura carga', 180, 'whatsapp', 1], ['Larissa Prado', '(21) 97333-1100', 'Xiaomi', 'Redmi 9', 'Conector frouxo', 150, 'telefone', 6]]) {
    const id = await api.rpc('os_preorc_salvar', { p_espaco: ESPACO, p: { nome, telefone: tel, marca, modelo, defeito: def, valor: val, canal } });
    await db.query("update ans_os_preorc set criado = now() - $2 * interval '1 day' where id = $1", [id, dias]);
    if (nome === 'Larissa Prado') { const r = await os({ cliente_nome: nome, cliente_telefone: tel, aparelho: 'celular', marca, modelo, defeito: def, valor: val, aprovado: true, checklist: { liga: 'ok', conector: 'avaria' } }, [], 0); await api.rpc('os_preorc_fim', { p_id: id, p_situacao: 'recebido', p_pedido: r.id }); }
  }
  // 7 aprovação por item no link: o cliente recusou a película e aprovou o conserto
  const lk = await os({ cliente_nome: 'Fernanda Dias', cliente_telefone: '(21) 99441-7788', aparelho: 'celular', marca: 'Samsung', modelo: 'Galaxy A14', serie: '357700998877665', defeito: 'Não carrega', valor: 150, aprovado: false, checklist: { liga: 'ok', conector: 'avaria' } }, [], 1, T1);
  await api.rpc('os_somar_item', { p_pedido: lk.id, p_item: I['Película de vidro 3D'].id, p_qtd: 1 });
  const tk = (await db.query('select token from ans_pedidos where id = $1', [lk.id])).rows[0].token;
  await db.query("select ans_responder_orcamento(p_token => $1, p_aceita => true, p_nome => 'Fernanda Dias', p_recusa => '{2}'::int[])", [tk]);
  // 12 retorno com causa (o do Sérgio, da parte 2)
  const ret = (await db.query("select id from ans_pedidos where espaco = $1 and garantia_de is not null order by criado desc limit 1", [ESPACO])).rows[0];
  if (ret) await api.rpc('os_retrabalho_causa', { p_pedido: ret.id, p_causa: 'peca', p_obs: 'Conector novo veio com mau contato' });
  // 11 o Wagner, pronto há 40 dias: um lembrete a mais e prazo dos termos de 30 dias para o botão do termo aparecer
  await api.rpc('os_config', { p_espaco: ESPACO, p: { retirada_dias: 30 } }).catch(() => {});
  const wg = (await db.query("select p.id from ans_pedidos p join ans_clientes c on c.id = p.cliente_id where p.espaco = $1 and c.nome = 'Wagner Pires' limit 1", [ESPACO])).rows[0];
  if (wg) { await api.rpc('os_avisou', { p_pedido: wg.id, p_tipo: 'lembrete' }); await db.query("update ans_os_avisos set em = now() - interval '20 days' where pedido_id = $1 and tipo = 'lembrete'", [wg.id]); }
  // 13 compras que chegaram (prazo de entrega por fornecedor) e mais uma troca recusada
  for (const [n, forn, dias, prev] of [[801, 'Distribuidora Sul', 3, 2], [802, 'Peças Rio', 9, 5], [803, 'Peças Rio', 7, 7]]) await db.query("insert into ans_compras (espaco, unidade_id, numero, fornecedor, etapa, previsto, itens, criado, recebido_em) values ($1,$2,$3,$4,'chegou', current_date - $6::int + $5::int, '[{\"descricao\":\"Peças\"}]', now() - $6::int * interval '1 day', now() - interval '1 day')", [ESPACO, u.id, n, forn, prev, dias + 1]).catch(() => {});
  await db.query("insert into ans_os_rma (espaco, pedido_id, descricao, fornecedor, motivo, situacao) values ($1,$2,'Tela Redmi Note 12','Peças Rio','Touch falhando no canto','recusada'), ($1,$2,'Bateria iPhone 11','Peças Rio','Estufou em 20 dias','trocada')", [ESPACO, pg.id]).catch(() => {});
  void H;
}
