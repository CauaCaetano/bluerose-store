// Anshar · assistência técnica, parte 9 (51-assistencia9.sql): o que apareceu depois de abrir, peça que não serviu, decisão da garantia,
// conta na entrega, aparelho reserva, sucata para peças e peças paradas. Textos sem tela: assistencia9-regras.js.
import { esc, $, ico, brl, num, hoje, maisDias, dataBR, janela, toast, zap, encolhe, confirma, plural } from './util.js';
import { S, por, pode, carregar, linkOrcamento } from './ponte.js';
import { desenhar } from './app.js';
import { linkAchado, msgAchado, situacaoAchado, achadosHTML, msgGarantia, linhasConta, termoReserva, NOMES_FAT } from './assistencia9-regras.js';

const NAVEGA = typeof document !== 'undefined';
if (NAVEGA && !document.querySelector('link[href$="assistencia9.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'assistencia9.css'; document.head.append(l); }
const erro = (e) => toast(e.message, 'erro');
const aqui = (h) => location.hash.startsWith('#/' + h);
const loja = () => pode('vender') || pode('estoque') || pode('gestao');
const mexe = () => S.ctx.grava && (pode('mover') || pode('vender'));
const decide = () => S.ctx.grava && (pode('vender') || pode('gestao'));
const clienteDe = (P) => por('clientes', P.cliente_id);
const aparelhoNome = (P) => P.objeto || P.titulo;
const fotosDe = async (input, max) => { const l = [...(input?.files || [])]; if (l.length > max) throw new Error(`Escolha até ${max} fotos.`); const r = []; for (const f of l) r.push(await encolhe(f, 1280, 290000)); return r; };
const mini = (l) => (l?.length ? `<div class="a9-mini">${l.map((f) => `<img src="${esc(f)}" alt="Foto do aparelho aberto">`).join('')}</div>` : '');

// ================================================================ na folha da OS
const EX = new Map(), CHAVE = new Map(); // pedido -> ans_os9_os
function extras(P, x) {
  const k = `${P.etapa}|${P.total}|${x?.ficha?.situacao}|${(P.itens || []).length}|${Math.floor(Date.now() / 30000)}`; // a resposta do cliente chega por fora: relê a cada 30 s
  if (CHAVE.get(P.id) !== k) { CHAVE.set(P.id, k); S.api.rpc('os9_os', { p_pedido: P.id }).then((d) => { EX.set(P.id, d); if (location.hash.includes(P.id)) desenhar(true); }).catch(() => CHAVE.delete(P.id)); }
  return EX.get(P.id);
}
const aberta = (P) => !['concluido', 'cancelado'].includes(P.etapa);
export function topo(P, x) {
  if (!P?.id || !x?.ficha) return ''; const d = extras(P, x); if (!d) return '';
  const esperando = aberta(P) ? d.achados.filter((a) => !a.respondido_em) : [], recusou = aberta(P) && d.achados.some((a) => a.aceitou === false);
  return `${esperando.length ? `<p class="a9-espera" role="status">Esperando o cliente aceitar o que apareceu no aparelho.${mexe() ? `<button class="bt bt-mini" data-a="a9Manda" data-id="${esperando.at(-1).id}">${ico('zap')}Mandar o link</button>` : ''}</p>` : ''}${recusou ? '<p class="a8-alerta">O cliente não aceitou um dano registrado. Veja a resposta em “Apareceu na bancada” antes de seguir.</p>' : ''}${P.garantia_de && aberta(P) && !d.garantia && decide() ? '<p class="a9-espera">Voltou na garantia.<button class="bt bt-mini bt-pri" data-a="a9Garantia">Registrar a decisão</button></p>' : ''}`;
}
export function bloco(P, x, bancada = false) {
  if (!P?.id || !x?.ficha) return ''; const d = extras(P, x); if (!d) return '';
  const g = mexe(), ab = aberta(P), ga = d.garantia;
  const li = d.achados.map((a) => `<li><div>${esc(a.texto)}<small>${dataBR(a.em)} · ${esc(situacaoAchado(a))}</small>${mini(a.fotos)}</div>${g && !a.respondido_em && ab ? `<span class="a9-bts"><button class="link" data-a="a9Manda" data-id="${a.id}">Mandar o link</button><button class="link" data-a="a9Cancela" data-id="${a.id}">Retirar</button></span>` : ''}</li>`).join('');
  const emp = d.reserva.map((r) => `<li><div>Com o aparelho reserva: <b>${esc(r.nome)}</b>${r.codigo ? ` (${esc(r.codigo)})` : ''}<small class="${r.atrasado ? 'deve' : ''}">Devolver até ${dataBR(r.devolver)}${r.atrasado ? ', atrasado' : ''}</small></div>${loja() && S.ctx.grava ? `<button class="link" data-a="a9Voltou" data-id="${r.id}">Voltou</button>` : ''}</li>`).join('');
  const achados = li || (g && ab) ? `<section class="${bancada ? 'bloco-p' : 'bloco'}"><h2>Apareceu na bancada</h2>${li ? `<ul class="a9-lista">${li}</ul>` : ''}${g && ab ? `<button class="bt" data-a="a9Achado">${ico('foto')}Registrar o que apareceu</button>` : ''}</section>` : '';
  if (bancada) return achados;
  const gar = P.garantia_de ? `<section class="bloco"><h2>Garantia reclamada</h2>${ga ? `<p><b class="${ga.decisao === 'cobre' ? 'pago' : 'deve'}">${ga.decisao === 'cobre' ? 'A garantia cobre' : 'A garantia não cobre'}</b> · ${dataBR(ga.em)}</p><p>${esc(ga.diagnostico)}</p><p class="dica">Motivo: ${esc(ga.motivo)}</p>${mini(ga.foto ? [ga.foto] : [])}` : '<p class="dica">Ainda sem decisão.</p>'}<div class="a9-bts">${ga ? `<button class="bt" data-a="a9GarMsg">${ico('zap')}Mandar o texto ao cliente</button>` : ''}${ab && decide() ? `<button class="bt" data-a="a9Garantia">${ga ? 'Mudar a decisão' : 'Registrar a decisão'}</button>` : ''}</div></section>` : '';
  const res = emp || (loja() && S.ctx.grava && ab && P.cliente_id) ? `<section class="bloco"><h2>Aparelho reserva</h2>${emp ? `<ul class="a9-lista">${emp}</ul>` : ''}${loja() && S.ctx.grava && ab && P.cliente_id ? '<button class="bt" data-a="a9Empresta">Emprestar ao cliente</button>' : ''}</section>` : '';
  return `${achados}${gar}${res}`;
}

const imprime = (html) => { $('#impresso').innerHTML = html; window.print(); };
export async function noComprovante(id) {
  const d = await S.api.rpc('os9_os', { p_pedido: id }).catch(() => null); const html = achadosHTML(d?.achados); if (!html) return;
  const a = $('#impresso .rc-ass'); if (a) a.insertAdjacentHTML('beforebegin', html); else $('#impresso > *')?.insertAdjacentHTML('beforeend', html);
}

// ---------------------------------------------------------------- aparelho reserva: emprestar (da OS ou da tela) e termo
async function janelaEmprestar({ P, item, depois }) {
  const l = await S.api.rpc('os9_reserva_lista', { p_espaco: S.espaco }), livres = l.filter((x) => !x.cliente_id && x.situacao === 'ok');
  const clientes = (S.D.clientes || []).slice().sort((a, b) => a.nome.localeCompare(b.nome));
  janela({ titulo: P ? `Emprestar aparelho, OS ${P.numero}` : `Emprestar ${item.nome}`, botao: 'Emprestar e imprimir o termo', corpo: `${item ? '' : `<label>Aparelho reserva<select name="ap"><option value="">Cadastrar outro agora</option>${livres.map((x, i) => `<option value="${x.id}" ${i ? '' : 'selected'}>${esc(x.nome)}${x.codigo ? ` · ${esc(x.codigo)}` : ''}</option>`).join('')}</select></label><div class="dois" data-novo ${livres.length ? 'hidden' : ''}><label>Qual aparelho<input name="nome" maxlength="80" placeholder="Ex.: Moto G22 preto"></label><label>IMEI<input name="imei" maxlength="60" inputmode="numeric"></label></div>`}
      ${P ? '' : `<label>Cliente<select name="cliente_id" required><option value="">Escolha</option>${clientes.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>`}<label>Devolver até<input type="date" name="devolver" required min="${hoje()}" value="${maisDias(hoje(), 7)}"></label><label>Como está saindo<input name="obs" maxlength="300" placeholder="Opcional. Ex.: com carregador, tela com um risco"></label>`,
    aoAbrir(j) { const s = j.querySelector('select[name=ap]'); if (s) s.onchange = () => { j.querySelector('[data-novo]').hidden = !!s.value; }; },
    async envia(d) {
      const id = item?.id || d.ap || '', cli = P ? P.cliente_id : d.cliente_id;
      await S.api.rpc('os9_reserva', { p_espaco: S.espaco, p: { acao: 'emprestar', id, nome: d.nome, imei: d.imei, pedido_id: P?.id || '', cliente_id: cli, devolver: d.devolver, obs: d.obs } });
      const x = item || livres.find((y) => y.id === id) || { nome: d.nome, codigo: d.imei };
      const termo = termoReserva({ empresa: S.cfg.nome, cliente: por('clientes', cli)?.nome, aparelho: x.nome, imei: x.codigo, devolver: d.devolver, obs: d.obs, hoje: hoje() });
      await depois('Aparelho emprestado. Imprima o termo e peça a assinatura.'); setTimeout(() => imprime(termo), 100);
    } });
}
const voltou = async (id, depois) => { if (!(await confirma('O aparelho reserva voltou?', 'Confira o estado e se o cliente saiu das contas dele.', 'Voltou'))) return; await S.api.rpc('os9_reserva', { p_espaco: S.espaco, p: { acao: 'voltou', id } }); await depois('Volta registrada'); };

// ---------------------------------------------------------------- janelas da OS. reler: a mesma função da folha (recarrega e redesenha)
export const acoes = (get, reler) => {
  const depois = async (msg) => { const P = get(); EX.delete(P.id); CHAVE.delete(P.id); await reler(P, msg); };
  return {
    a9Achado() { const P = get();
      janela({ titulo: `O que apareceu, OS ${P.numero}`, botao: 'Registrar', corpo: '<label>O que você viu depois de abrir *<textarea name="t" rows="3" maxlength="600" required minlength="5" placeholder="Ex.: placa com oxidação perto do conector"></textarea></label><label>Fotos (até 3)<input name="f" type="file" accept="image/*" multiple></label><p class="dica">Depois é só mandar o link para o cliente aceitar.</p>',
        async envia(d, f) { await S.api.rpc('os9_achado', { p_pedido: P.id, p: { texto: d.t, fotos: await fotosDe(f.f, 3) } }); await depois('Registrado. Mande o link para o cliente.'); } }); },
    a9Manda(b) { const P = get(), c = clienteDe(P), a = EX.get(P.id).achados.find((y) => y.id === b.dataset.id);
      if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
      const link = S.demo ? '(o link aparece aqui)' : linkAchado(a.token, location.href);
      janela({ titulo: 'Mandar para o cliente aceitar', botao: 'Abrir o WhatsApp', corpo: `<label>Mensagem (pode mudar)<textarea name="t" rows="6" maxlength="1500" required>${esc(msgAchado({ cliente: c.nome, empresa: S.cfg.nome, numero: P.numero, aparelho: aparelhoNome(P), link }))}</textarea></label><p class="dica">Quem envia é você. O link vale por 60 dias e a resposta aparece na OS.</p>`,
        envia: (d) => { zap(c.telefone, d.t); } }); },
    async a9Cancela(b) { if (!(await confirma('Retirar o registro', 'O link deixa de funcionar. O histórico da OS guarda que ele foi retirado.', 'Retirar'))) return; await S.api.rpc('os9_achado_cancelar', { p_id: b.dataset.id }); await depois('Registro retirado'); },
    // chamada pelo "Peça não usada ou não serviu?" da parte 6
    a9Tira(b) { const P = get(), i = (P.itens || []).find((y) => y.id === b.dataset.id), q = Number(b.dataset.qtd || i?.qtd || 1), nome = b.dataset.nome || i?.descricao || 'Peça';
      janela({ titulo: 'Tirar peça da OS', botao: 'Tirar da OS', corpo: `<p><b>${esc(nome)}</b> sai da conta desta OS e não vira venda.</p><fieldset class="rc-radio"><legend>O que aconteceu</legend>${[['estoque', 'Voltou para o estoque, está boa'], ['defeito', 'Com defeito: separar para troca no fornecedor'], ['estragou', 'Estragou no teste: é perda']].map(([k, n], j) => `<label class="caixinha"><input type="radio" name="d" value="${k}" ${j ? '' : 'checked'}><span>${n}</span></label>`).join('')}</fieldset>${q > 1 ? `<label>Quantas<input name="q" type="number" min="1" max="${q}" value="${q}" inputmode="numeric"></label>` : ''}<label>Motivo *<input name="m" required minlength="3" maxlength="300" placeholder="Ex.: o conector não encaixou"></label>`,
        async envia(d) { await S.api.rpc('os9_tirar', { p_pedido: P.id, p: { linha: b.dataset.id, destino: d.d, qtd: d.q || '', motivo: d.m } }); await carregar('itens', 'saldos'); await depois('Peça tirada da OS'); } }); },
    a9Garantia() { const P = get(), g = EX.get(P.id)?.garantia || {};
      janela({ titulo: `Garantia reclamada, OS ${P.numero}`, botao: 'Salvar a decisão', corpo: `<label>O que o técnico encontrou *<textarea name="di" rows="2" maxlength="600" required>${esc(g.diagnostico || '')}</textarea></label>
          <fieldset class="rc-radio"><legend>A garantia cobre?</legend>${[['cobre', 'Cobre'], ['nao', 'Não cobre, vira orçamento']].map(([k, n]) => `<label class="caixinha"><input type="radio" name="dc" value="${k}" ${(g.decisao || 'cobre') === k ? 'checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>
          <label>Motivo da decisão *<input name="m" maxlength="300" required value="${esc(g.motivo || '')}" placeholder="Ex.: mesmo defeito, sem sinal de queda"></label>
          <label data-nao ${g.decisao === 'nao' ? '' : 'hidden'}>Valor do orçamento<input name="v" inputmode="decimal" placeholder="Pode ficar em branco"></label>
          <details><summary>Foto e causa (opcional)</summary><label>Foto<input name="f" type="file" accept="image/*"></label><label>Causa<select name="c"><option value="">Escolher sozinho</option><option value="peca">Peça com defeito</option><option value="tecnico">Erro no serviço</option><option value="novo">Outro defeito</option><option value="mau_uso">Mau uso</option></select></label></details>`,
        aoAbrir(j) { j.querySelectorAll('[name=dc]').forEach((r) => { r.onchange = () => { j.querySelector('[data-nao]').hidden = j.querySelector('[name=dc]:checked').value !== 'nao'; }; }); },
        async envia(d, f) { const [foto] = await fotosDe(f.f, 1); await S.api.rpc('os9_garantia', { p_pedido: P.id, p: { diagnostico: d.di, decisao: d.dc, motivo: d.m, valor: d.dc === 'nao' && d.v ? num(d.v) : '', causa: d.c, foto: foto || '' } }); await depois('Decisão salva. Mande o texto ao cliente.'); } }); },
    a9GarMsg() { const P = get(), c = clienteDe(P), g = EX.get(P.id).garantia;
      if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
      const txt = msgGarantia({ cliente: c.nome, empresa: S.cfg.nome, numero: P.numero, aparelho: aparelhoNome(P), ...g, valor: P.total, link: g.decisao === 'nao' && Number(P.total) > 0 && !S.demo ? linkOrcamento(P) : '' });
      janela({ titulo: 'Texto da garantia', botao: 'Abrir o WhatsApp', corpo: `<label>Mensagem (pode mudar)<textarea name="t" rows="8" maxlength="1500" required>${esc(txt)}</textarea></label>`, envia: (d) => { zap(c.telefone, d.t); } }); },
    a9Empresta: () => janelaEmprestar({ P: get(), depois }),
    a9Voltou: (b) => voltou(b.dataset.id, depois),
  };
};

// ================================================================ 4 conta na janela de entrega (assistencia.js chama)
export const contaEntrega = (P) => `<div class="a9-conta" data-a9conta>${Number(P.total) - Number(P.pago) > 0 ? `<p class="deve">Falta receber ${brl(Number(P.total) - Number(P.pago))} desta OS. Registre o pagamento ou combine o prazo antes de entregar.</p>` : '<p>Conferindo a conta…</p>'}</div>`;
export function ligaConta(dlg, P) {
  const el = dlg.querySelector('[data-a9conta]'); if (!el) return;
  const ler = async () => {
    const c = await S.api.rpc('os9_conta', { p_pedido: P.id }), aberto = Number(c.falta) > 0;
    const [desta, antiga] = linhasConta(c);
    el.innerHTML = `<p class="${aberto ? 'deve' : ''}">${esc(desta)}${aberto && Number(c.prazo) < Number(c.falta) ? ' Registre o pagamento ou combine o prazo antes de entregar.' : ''}</p>${antiga ? `<p>${esc(antiga)}</p>` : ''}
      ${c.reserva.length ? `<p class="deve">O cliente está com o aparelho reserva ${esc(c.reserva.map((r) => r.nome).join(', '))}. Peça de volta.</p>` : ''}
      ${aberto && c.modo === 'gestao' ? (c.liberado ? `<p class="pago">Entrega com valor em aberto liberada por ${esc(c.liberado)}.</p>` : c.gestao ? '<p>Você é da gestão: pode entregar mesmo com valor em aberto.</p>' : '<p class="deve">Para entregar com valor em aberto, a gestão precisa liberar (na OS, em “Liberar entrega”).</p>') : ''}
      ${aberto && c.modo === 'gestao' && c.gestao && !c.liberado ? '<p><button type="button" class="link" data-a9lib>Liberar entrega para a equipe</button></p>' : ''}
      ${c.gestao ? `<details><summary>Regra da empresa para conta em aberto</summary><label>Quando a OS sai com valor em aberto<select data-a9modo><option value="avisar" ${c.modo === 'avisar' ? 'selected' : ''}>Só avisar</option><option value="gestao" ${c.modo === 'gestao' ? 'selected' : ''}>Exigir liberação da gestão</option></select></label></details>` : ''}`;
    const m = el.querySelector('[data-a9modo]'); if (m) m.onchange = () => S.api.rpc('os9_conta_modo', { p_espaco: S.espaco, p_modo: m.value }).then(ler).then(() => toast('Regra salva')).catch(erro);
    const b = el.querySelector('[data-a9lib]'); if (b) b.onclick = () => janela({ titulo: 'Liberar a entrega', botao: 'Liberar', corpo: '<label>Motivo<input name="m" required minlength="3" maxlength="200" autofocus></label>', async envia(d) { await S.api.rpc('os9_liberar', { p_pedido: P.id, p_motivo: d.m }); toast('Entrega liberada'); await ler(); } });
  };
  ler().catch(() => {});
}

// ================================================================ 5 aparelhos reserva (#/os-reserva)
let RV = null;
const lerRV = async () => { RV = await S.api.rpc('os9_reserva_lista', { p_espaco: S.espaco }); if (aqui('os-reserva')) desenhar(true); };
const reserva = {
  entra() { RV = null; if (loja()) lerRV().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Aparelhos reserva</h1><p class="dica">O que a loja empresta enquanto conserta. Os atrasados vêm primeiro.</p></div><div class="cab-dir">${S.ctx.grava && loja() ? '<button class="bt bt-pri" data-a="a9rNovo">Novo aparelho reserva</button>' : ''}</div></header>`;
    if (!loja()) return `${cab}<p class="vazio">Esta tela é do balcão e da gestão.</p>`;
    if (!RV) return `${cab}<p class="nada">Buscando…</p>`;
    const linha = (x) => `<li><div><b>${esc(x.nome)}</b>${x.codigo ? ` · ${esc(x.codigo)}` : ''}<small class="${x.atrasado ? 'deve' : ''}">${x.cliente_id ? `Com ${esc(x.cliente || 'o cliente')} até ${dataBR(x.devolver)}${x.atrasado ? ', atrasado' : ''}` : x.situacao !== 'ok' ? `Marcado como ${esc(x.situacao)}` : 'Na loja'}</small>${x.pedido_id ? `<small><a href="#/pedido/${x.pedido_id}">OS ${x.numero}</a></small>` : ''}</div>
      <span class="a9-bts">${S.ctx.grava && x.cliente_id ? `<button class="bt" data-a="a9rVoltou" data-id="${x.id}">Voltou</button><button class="link" data-a="a9rTermo" data-id="${x.id}">Imprimir o termo</button>${clienteDe(x)?.telefone ? `<button class="link" data-a="a9rCobra" data-id="${x.id}">Chamar no WhatsApp</button>` : ''}` : S.ctx.grava && x.situacao === 'ok' ? `<button class="bt" data-a="a9rSai" data-id="${x.id}">Emprestar</button>` : ''}</span></li>`;
    return `${cab}${RV.length ? `<section class="bloco"><ul class="a9-lista">${RV.map(linha).join('')}</ul></section>` : '<p class="vazio">Nenhum aparelho reserva. Cadastre o primeiro em “Novo aparelho reserva” ou empreste direto de uma OS.</p>'}`;
  },
  acoes: {
    a9rNovo() { janela({ titulo: 'Novo aparelho reserva', botao: 'Cadastrar', corpo: '<label>Qual aparelho *<input name="nome" required minlength="2" maxlength="80" placeholder="Ex.: Moto G22 preto"></label><label>IMEI<input name="imei" maxlength="60" inputmode="numeric"></label>', async envia(d) { await S.api.rpc('os9_reserva', { p_espaco: S.espaco, p: { acao: 'novo', nome: d.nome, imei: d.imei } }); await lerRV(); toast('Cadastrado'); } }); },
    a9rSai: (b) => janelaEmprestar({ item: RV.find((y) => y.id === b.dataset.id), depois: async (m) => { toast(m); await lerRV(); } }),
    a9rVoltou: (b) => voltou(b.dataset.id, async (m) => { toast(m); await lerRV(); }),
    a9rTermo(b) { const x = RV.find((y) => y.id === b.dataset.id); imprime(termoReserva({ empresa: S.cfg.nome, cliente: x.cliente, aparelho: x.nome, imei: x.codigo, devolver: x.devolver, hoje: x.saiu || hoje() })); },
    a9rCobra(b) { const x = RV.find((y) => y.id === b.dataset.id), c = clienteDe(x); zap(c.telefone, `Olá, ${c.nome.split(' ')[0]}! Aqui é da ${S.cfg.nome}. O aparelho reserva ${x.nome} ${x.atrasado ? `era para voltar em ${dataBR(x.devolver)}` : `volta até ${dataBR(x.devolver)}`}. Pode trazer?`); },
  },
};

// ================================================================ 6 sucata para peças (#/os-sucata)
let SU = null;
const lerSU = async () => { SU = await S.api.rpc('os9_sucata_lista', { p_espaco: S.espaco }); if (aqui('os-sucata')) desenhar(true); };
const produtos = () => (S.D.itens || []).filter((i) => i.tipo === 'produto' && i.ativo !== false && i.categoria !== 'Seminovos');
const linhaPeca = () => '<div class="a9-peca"><label>Peça<input data-n maxlength="160" list="a9-itens"></label><label>Qtd.<input data-q type="number" min="1" max="100" value="1" inputmode="numeric"></label></div>';
const campoPecas = () => `<fieldset class="a9-pecas"><legend>Peças aproveitadas</legend><datalist id="a9-itens">${produtos().map((i) => `<option value="${esc(i.nome)}"></option>`).join('')}</datalist>${linhaPeca().repeat(3)}<button type="button" class="link" data-mais>Mais uma peça</button></fieldset><p class="dica">O valor pago é dividido entre as peças: pelo preço de venda de cada uma ou, se alguma não tiver preço, igual por unidade.</p>`;
const ligaPecas = (j) => { j.querySelector('[data-mais]').onclick = (e) => e.target.insertAdjacentHTML('beforebegin', linhaPeca()); };
const lerPecas = (f) => [...f.querySelectorAll('.a9-peca')].map((d) => ({ nome: d.querySelector('[data-n]').value.trim(), qtd: d.querySelector('[data-q]').value || 1 })).filter((x) => x.nome);
const posSU = async (m) => { await carregar('itens', 'saldos', 'lancamentos'); await lerSU(); toast(m); };
const sucata = {
  entra() { SU = null; if (loja()) lerSU().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Sucata para peças</h1><p class="dica">Aparelho comprado para desmontar. Não vai para a venda de usados.</p></div><div class="cab-dir">${S.ctx.grava && loja() ? '<button class="bt bt-pri" data-a="a9sNova">Comprar sucata</button>' : ''}</div></header>`;
    if (!loja()) return `${cab}<p class="vazio">Esta tela é do balcão, do estoque e da gestão.</p>`;
    if (!SU) return `${cab}<p class="nada">Buscando…</p>`;
    const L = SU.filter((x) => !S.unidade || x.unidade_id === S.unidade);
    const linha = (x) => `<li><div><b>${esc(x.modelo)}</b>${x.valor != null ? ` · ${brl(x.valor)}` : ''}<small>Comprado de ${esc(x.vendedor)} em ${dataBR(x.em)}${x.serie ? ` · ${esc(x.serie)}` : ''}</small>${x.desmontado ? `<small>${x.pecas.map((p) => `${p.qtd} × ${esc(p.nome)}${p.custo != null ? ` (${brl(p.custo)} cada)` : ''}`).join(', ')}</small>` : '<small>Ainda não desmontado</small>'}</div>${!x.desmontado && S.ctx.grava ? `<button class="bt" data-a="a9sTirar" data-id="${x.id}">Dar entrada nas peças</button>` : ''}</li>`;
    return `${cab}${L.length ? `<section class="bloco"><ul class="a9-lista">${L.map(linha).join('')}</ul></section>` : '<p class="vazio">Nenhuma sucata comprada. Toque em “Comprar sucata” quando comprar um aparelho só para tirar peça.</p>'}`;
  },
  acoes: {
    a9sNova() { janela({ titulo: 'Comprar sucata para peças', botao: 'Registrar a compra', largo: true, corpo: `<div class="dois"><label>Modelo *<input name="modelo" required maxlength="80" placeholder="Ex.: Galaxy A32 sem tela"></label><label>IMEI ou série<input name="serie" maxlength="40"></label></div><div class="dois"><label>Quem vendeu *<input name="vn" required maxlength="120"></label><label>RG ou CPF *<input name="vd" required maxlength="30"></label></div><div class="dois"><label>Quanto pagou *<input name="v" inputmode="decimal" required></label><label>Forma<select name="f"><option value="dinheiro">Dinheiro</option><option value="pix">Pix</option></select></label></div>
        <details><summary>Já desmontou? Dar entrada nas peças agora</summary>${campoPecas()}</details>`, aoAbrir: ligaPecas,
      async envia(d, f) { await S.api.rpc('os9_sucata_comprar', { p_espaco: S.espaco, p: { unidade_id: S.unidade, modelo: d.modelo, serie: d.serie, vendedor_nome: d.vn, vendedor_doc: d.vd, valor: num(d.v), forma: d.f, pecas: lerPecas(f) } }); await posSU('Compra registrada'); } }); },
    a9sTirar(b) { janela({ titulo: 'Peças aproveitadas', botao: 'Dar entrada no estoque', corpo: campoPecas(), aoAbrir: ligaPecas,
      async envia(d, f) { await S.api.rpc('os9_sucata_tirar', { p_id: b.dataset.id, p_pecas: lerPecas(f) }); await posSU('Peças no estoque'); } }); },
  },
};

// ================================================================ 7 dentro de "Números da assistência"
let DN = { k: '', d: null };
function dinheiroHTML(d) {
  const f = d.faturamento;
  return `<section class="bloco a9-bloco"><h2>Faturamento por tipo no período</h2><div class="a9-nums">${Object.entries(NOMES_FAT).map(([k, n]) => `<p>${n}<br><b class="maior">${brl(f[k])}</b></p>`).join('')}</div><p class="dica">Vendas e OS concluídas, já com desconto.</p></section>
  <section class="bloco a9-bloco"><h2>Peças paradas no estoque</h2><div class="a9-nums">${d.paradas.map((p) => `<p>Sem sair há ${p.dias} dias ou mais<br><b class="maior">${brl(p.valor)}</b><br><small>${plural(p.n, 'peça', 'peças')}</small></p>`).join('')}</div>${d.lista.length ? `<details><summary>Ver quais são</summary><ul class="a9-lista">${d.lista.map((x) => `<li><div>${esc(x.nome)}<small>${Number(x.qtd)} no estoque · ${plural(x.dias, 'dia', 'dias')} sem sair</small></div><b>${brl(x.valor)}</b></li>`).join('')}</ul></details>` : '<p class="dica">Nenhuma peça parada há 60 dias.</p>'}<p class="dica">Valor pelo custo.</p></section>`;
}
export function blocoNumeros(de, ate) {
  if (!(pode('gestao') || pode('financeiro'))) return '';
  const k = `${S.espaco}|${de}|${ate}`;
  if (DN.k !== k) { DN = { k, d: null }; S.api.rpc('os9_dinheiro', { p_espaco: S.espaco, p_ini: de, p_fim: ate }).then((d) => { if (DN.k !== k) return; DN.d = d; if (aqui('os-numeros')) desenhar(true); }).catch(erro); }
  return DN.d ? dinheiroHTML(DN.d) : '';
}
export const esqueceNumeros = () => { DN = { k: '', d: null }; };

export const rotas = { 'os-reserva': ['Aparelhos reserva', 'chegou', reserva], 'os-sucata': ['Sucata para peças', 'itens', sucata] };
export const menu = [['os-reserva', 'Aparelhos reserva', 'chegou'], ['os-sucata', 'Sucata para peças', 'itens']];
export const financeiro = { rotas: {}, menu: [] }, estoque = { rotas: {}, menu: [] }, admin = { rotas: {}, menu: [] };

// ================================================================ exemplo da assistência (demo.js chama depois da parte 8)
export async function demo(api, { ESPACO, db }) {
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('ramo') !== 'assistencia') return;
  const de = async (nome) => (await db.query('select p.id, p.cliente_id, p.unidade_id from ans_pedidos p join ans_clientes c on c.id = p.cliente_id join ans_os_entrada f on f.pedido_id = p.id where p.espaco = $1 and c.nome = $2 and p.etapa not in (\'concluido\',\'cancelado\') order by p.criado desc limit 1', [ESPACO, nome])).rows[0];
  const tenta = (p, n) => p.catch((e) => console.warn(`exemplo da parte 9 (${n}):`, e.message));
  const jl = await de('Júlia Ramos'), rs = await de('Rafael Souza');
  if (jl) {
    await tenta(api.rpc('os9_achado', { p_pedido: jl.id, p: { texto: 'Ao abrir, a bateria está estufada. Não estava no orçamento da tela.' } }), 'achado');
    await tenta(api.rpc('os9_reserva', { p_espaco: ESPACO, p: { acao: 'emprestar', nome: 'Moto G22 reserva', imei: '354400112233445', pedido_id: jl.id, devolver: maisDias(hoje(), 3), obs: 'Com carregador' } }), 'reserva');
  }
  await tenta(api.rpc('os9_reserva', { p_espaco: ESPACO, p: { acao: 'novo', nome: 'Galaxy A12 reserva', imei: '355500998877665' } }), 'reserva 2');
  await tenta(api.rpc('os9_sucata_comprar', { p_espaco: ESPACO, p: { unidade_id: (jl || rs)?.unidade_id, modelo: 'iPhone XR com placa queimada', vendedor_nome: 'Carlos Nunes', vendedor_doc: '31.222.333-4', valor: 180, forma: 'pix', pecas: [{ nome: 'Câmera traseira iPhone XR (retirada)', qtd: 1 }, { nome: 'Alto-falante iPhone XR (retirado)', qtd: 2 }] } }), 'sucata');
}
