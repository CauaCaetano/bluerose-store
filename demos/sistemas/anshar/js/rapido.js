// Meu dinheiro: a tela curta de quem está começando (entrou, saiu, ficou, falta receber), lançar por frase, cadastrar pela câmera ou colando a lista, e o menu de quatro telas.
import { esc, $, $$, ico, brl, num, plural, qtdBR, janela, confirma, toast, novoId, hoje, MESES, iso, r2, semAcento, dataCurta, diaSemana } from './util.js';
import { S, tem, pode, por, carregar, lerResumo, vender, caixaAberto, saldo, cobraTudo, alvo, FORMAS } from './ponte.js';
import { acabando } from './avisos.js'; import { daParaLembrar, iphoneSemIcone, ligado, ligar, desligar } from './lembrete.js';
import { feito, desenhar, ir, moldura } from './app.js';
import { blocoPasta, acoesPasta } from './pasta-notas.js'; import { trazerLoja } from './loja-notas.js'; import { trazerVendas, podeNotas } from './notas-venda.js';
import { blocoLevar, acoesLevar } from './trazer-certificado.js';
import { trazerNota, trazerFiado, listaGuardada, largaLista, movGuardado, trazerMov, largaMov } from './trazer.js';
import { confereEAN, lerBarras, lerProdutos, lerFrase, lerServico, porAlgarismo, tarefaDoDia, ehLoja, lucroMes, diasEmBranco } from './rapido-regras.js';

const guarda = (k) => `anshar-${k}:${S.espaco}`, le = (k) => { try { return localStorage.getItem(guarda(k)); } catch { return null; } }, poe = (k, v) => { try { localStorage.setItem(guarda(k), v); } catch { /* sem armazenamento */ } };
const NOMEF = { ...FORMAS, prazo: 'Fiado' };

// ---------------------------------------------------------------- menu curto
const URLQ = new URLSearchParams(location.search); let curto = null;
export const menuCurto = () => curto ?? (curto = S.demo ? URLQ.get('simples') === '1' : le('curto') === '1' && pode('admin'));
export function trocaMenu(v) { curto = v; if (!S.demo) poe('curto', v ? '1' : '0'); }
export const linksCurtos = () => S.perfil?.ramo === 'alimentacao' ? [['comandas', 'Mesas', 'pedidos'], ['dinheiro', 'Meu dinheiro', 'resultado'], ['clientes?f=devendo', 'Quem me deve', 'contas'], ['itens', 'Cardápio', 'itens']] : S.perfil?.ramo === 'petshop' ? [['hoje', 'Hoje', 'hoje'], ['pedidos', 'Serviços', 'pedidos'], ['clientes', 'Clientes e animais', 'clientes'], ['dinheiro', 'Meu dinheiro', 'resultado']] : S.perfil?.ramo === 'roupas' ? [['dinheiro', 'Meu dinheiro', 'resultado'], ['clientes?f=devendo', 'Quem me deve', 'contas'], ['venda', 'Vender', 'venda'], ['grade', 'Tamanhos', 'itens']] : ehLoja(S.perfil?.ramo) ? [['dinheiro', 'Meu dinheiro', 'resultado'], ['clientes?f=devendo', 'Quem me deve', 'contas'], ['venda', 'Vender', 'venda'], ['itens', 'Produtos', 'itens']] : [['hoje', 'Hoje', 'hoje'], ['pedidos', 'Serviços', 'pedidos'], ['clientes?f=devendo', 'Quem me deve', 'contas'], ['dinheiro', 'Meu dinheiro', 'resultado']];

// ---------------------------------------------------------------- câmera: lê o código de barras da embalagem
export const temCamera = () => !!navigator.mediaDevices?.getUserMedia;
async function ligaCamera(video, achou) {
  const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }); const para = () => { clearTimeout(t); fim = true; s.getTracks().forEach((x) => x.stop()); }; let t = 0, fim = false;
  if (!video.isConnected) { para(); return para; } video.srcObject = s; await video.play();
  let nativo = null; try { if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats()).includes('ean_13')) nativo = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'code_128'] }); } catch { nativo = null; }
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  const olha = async () => {
    if (fim || !video.isConnected) return para(); let c = null;
    if (video.videoWidth) { if (nativo) c = (await nativo.detect(video).catch(() => []))[0]?.rawValue || null; else { const w = video.videoWidth, h = video.videoHeight, a = Math.round(h * 0.4); cv.width = w; cv.height = a; cx.drawImage(video, 0, (h - a) / 2, w, a, 0, 0, w, a); const d = cx.getImageData(0, 0, w, a).data, g = new Uint8ClampedArray(w * a); for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 151 + d[i * 4 + 2] * 28) >> 8; c = lerBarras(g, w, a); } }
    if (c && !fim) achou(c.length === 12 && confereEAN('0' + c) ? '0' + c : c); if (!fim) t = setTimeout(olha, 180);
  }; olha(); return para;
}
// ---------------------------------------------------------------- falar em vez de digitar: quem escuta é o navegador; o texto cai no campo e a pessoa confere antes de lançar
const Escuta = window.SpeechRecognition || window.webkitSpeechRecognition; let ouvindo = null;
export const botaoFala = (campo, cls = 'bt') => (Escuta ? `<button type="button" class="${cls} rp-mic" data-a="ouve" data-para="${campo}" aria-label="Falar em vez de escrever">${ico('mic')}<span>Falar</span></button>` : '');
export function ouve(b) {
  if (ouvindo) { ouvindo.stop(); return; } const i = document.getElementById(b.dataset.para), t = $('span', b), r = new Escuta(); r.lang = 'pt-BR'; r.interimResults = true; r.maxAlternatives = 1; let veio = '';
  const poeTexto = (x) => { i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); }, solta = () => { ouvindo = null; b.classList.remove('ouvindo'); t.textContent = 'Falar'; };
  r.onresult = (e) => { veio = [...e.results].map((x) => x[0].transcript).join(' ').trim(); poeTexto(porAlgarismo(veio)); };
  r.onerror = (e) => { solta(); if (e.error !== 'aborted') toast(e.error === 'not-allowed' ? 'Libere o microfone no navegador para falar.' : e.error === 'no-speech' ? 'Não ouvi nada. Toque e fale de novo.' : 'Não deu para ouvir agora. Escreva, ou use o microfone do teclado.', 'erro'); };
  r.onend = () => { solta(); if (veio) i.focus(); }; ouvindo = r; b.classList.add('ouvindo'); t.textContent = 'Ouvindo'; try { r.start(); } catch { solta(); }
}
// ---------------------------------------------------------------- marcar um serviço em uma frase, na tela Hoje do menu curto
const animais = () => (S.perfil?.ramo === 'petshop' ? S.D.equipamentos.map((x) => ({ nome: x.nome.split(',')[0], cliente_id: x.cliente_id })) : []), lerS = (t) => lerServico(t, hoje(), S.D.clientes, animais());
const quando = (r) => (r.semDia ? 'hoje' : r.dia === hoje() ? 'hoje' : `${diaSemana(r.dia)}, ${dataCurta(r.dia)}`) + (r.hora ? ` às ${r.hora}` : ', sem hora');
const EXS = { petshop: 'banho do Thor amanhã às 9h', dedetizacao: 'baratas na Padaria Sol sexta às 8h', refrigeracao: 'limpeza no Mercado Sol sexta às 8h' };
let refS = null;
export const marcaRapido = () => { if (!menuCurto() || !S.ctx.grava || !pode('vender') || S.ctx.cargo === 'tecnico') return ''; const ex = EXS[S.perfil?.ramo] || `${(S.D.itens.find((i) => i.ativo && i.tipo === 'servico' && i.nome.length < 30)?.nome || 'Troca de óleo').replace(/^./, (x) => x.toLowerCase())} do João quinta às 14h`;
  return `<form class="rp-frase rp-marca" data-f="marca"><label for="rp-s">Marcar um serviço</label><div><input id="rp-s" name="frase" required maxlength="240" autocomplete="off" enterkeyhint="send" placeholder="${esc(ex)}">${botaoFala('rp-s')}<button class="bt bt-pri" type="submit">Marcar</button></div><p data-dizs aria-live="polite"><span class="dica">${Escuta ? 'Fale ou escreva' : 'Escreva'} do seu jeito: o que é, de quem, o dia e a hora.</span></p><button class="bt rp-cola" type="button" data-a="colaZap">${ico('zap')}Colar mensagem do cliente</button></form>`; };
export const digitaMarca = (t) => { if (t.id !== 'rp-s') return; const r = lerS(t.value), p = $('[data-dizs]'); p.innerHTML = r.erro != null ? (r.erro ? `<span class="deve">${esc(r.erro)}</span>` : '') : `<b>${esc(r.texto)}</b>, ${quando(r)}${r.cliente ? `, ${esc(r.cliente.nome)}` : r.nome ? `, ${esc(r.nome)} (cliente novo)` : '. Se quiser, diga de quem é: “do João”'}`; };
export async function marcaFrase(d, f) {
  const r = lerS(d.frase); if (r.erro != null) throw new Error(r.erro || 'Diga o que é para fazer.'); refS ||= { t: d.frase, id: novoId() }; if (refS.t !== d.frase) refS = { t: d.frase, id: novoId() };
  await S.api.rpc('g9_rapido', { p_espaco: S.espaco, p: { ref: refS.id, cliente_id: r.cliente?.id || null, nome: r.cliente ? '' : r.nome || 'Cliente a confirmar', telefone: r.telefone, item_id: null, texto: r.texto, dia: r.dia, hora: r.hora, responsavel: S.ctx.eu, unidade_id: S.unidade } });
  refS = null; f.reset(); await feito(`${r.texto}: marcado para ${quando(r)}`, 'clientes', 'pedidos');
}
// o que sobrou no mês, em uma linha, para quem abre em Hoje
export function sobrouHoje() { if (!menuCurto() || !pode('financeiro')) return ''; if (!M) { M = { fora: 1 }; lerMes().then(() => { if (location.hash.startsWith('#/hoje') && M && !M.fora) desenhar(true); }).catch(() => { M = null; }); } if (M.fora) return ''; const f = r2(M.entrou - M.saiu); return `<p class="rp-mes"><span>Ficou com você em ${MESES[Number(hoje().slice(5, 7)) - 1]}</span> <b class="${f < 0 ? 'deve' : 'pago'}">${brl(f)}</b> <a href="#/dinheiro">Ver a conta</a></p>`; }

// o nome que a embalagem tem na base pública Open Food Facts. Só o número do código sai daqui; sem resposta em 4 segundos, a pessoa escreve
export async function nomePeloCodigo(c) { if (!/^\d{8,14}$/.test(c)) return ''; try { const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${c}.json?fields=product_name_pt,product_name,brands,quantity`, { signal: AbortSignal.timeout(4000), credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) return ''; const p = (await r.json()).product || {}, n = String(p.product_name_pt || p.product_name || '').trim(), m = String(p.brands || '').split(',')[0].trim(), q = String(p.quantity || '').trim(); if (!n) return ''; return [n, m && !semAcento(n).includes(semAcento(m)) ? m : '', q && !semAcento(n).replace(/ /g, '').includes(semAcento(q).replace(/ /g, '')) ? q : ''].filter(Boolean).join(' ').slice(0, 160); } catch { return ''; } }
const mesmoCod = (c) => S.D.itens.find((i) => i.ativo && i.codigo && (semAcento(i.codigo) === semAcento(c) || i.codigo.replace(/^0+/, '') === c.replace(/^0+/, '')));

// cadastra um atrás do outro sem fechar a janela
export function porCamera() {
  if (!pode('estoque')) throw new Error('O seu cargo não permite cadastrar produtos.'); const est = tem('estoque'); let para = null, n = 0, ult = '', fechou = false;
  const j = janela({ titulo: 'Cadastrar pela câmera', botao: 'Salvar e ler o próximo',
    corpo: `<video class="rp-video" playsinline muted ${temCamera() ? '' : 'hidden'}></video><p class="dica" data-l aria-live="polite">${temCamera() ? 'Aponte para o código de barras da embalagem.' : 'Este aparelho não tem câmera. Digite o código ou use o leitor.'}</p><label>Código de barras<input name="codigo" inputmode="numeric" maxlength="60" autocomplete="off"></label><label>Nome do produto<input name="nome" required maxlength="160" autocomplete="off"></label><div class="dois"><label>Preço de venda<input name="preco" inputmode="decimal" required></label>${est ? '<label>Quantos você tem<input name="qtd" inputmode="decimal" placeholder="se souber"></label>' : ''}</div><p data-n class="pago"></p>`,
    aoAbrir(d) {
      const aviso = $('[data-l]', d), v = $('video', d); if (!temCamera()) return;
      ligaCamera(v, (c) => { if (c === ult) return; ult = c; navigator.vibrate?.(60); const ja = mesmoCod(c); if (ja) { aviso.textContent = `${ja.nome} já está cadastrado. Aponte para outro.`; return; } $('[name=codigo]', d).value = c; const nm = $('[name=nome]', d); nm.value = ''; aviso.textContent = `Li o código ${c}. Procurando o nome…`; nm.focus();
        nomePeloCodigo(c).then((n) => { if (fechou || ult !== c) return; if (n && !nm.value.trim()) { nm.value = n; aviso.textContent = 'Achei o nome na base Open Food Facts. Confira e ponha o preço.'; $('[name=preco]', d).focus(); } else if (!n) aviso.textContent = `Li o código ${c}. Escreva o nome e o preço.`; }); })
        .then((p) => { para = p; if (fechou) p(); }).catch(() => { v.hidden = true; aviso.textContent = 'A câmera não abriu. Libere a câmera no navegador ou digite o código.'; });
    },
    async envia(d, f) {
      const cod = d.codigo.trim(), nome = d.nome.trim(), preco = num(d.preco), qtd = est && d.qtd.trim() ? num(d.qtd) : 0; if (!nome) throw new Error('Escreva o nome do produto.'); if (!(preco > 0)) throw new Error('Escreva o preço de venda.'); if (cod && mesmoCod(cod)) throw new Error(`Este código já é de ${mesmoCod(cod).nome}.`); if (qtd < 0) throw new Error('Confira a quantidade.');
      const id = novoId(); await S.api.inserir('itens', { id, nome, codigo: cod || null, preco, custo: 0, unidade: 'un', tipo: 'produto' }); let falta = '';
      if (qtd > 0) try { await S.api.rpc('entrada', { p_espaco: S.espaco, p: { tipo: 'ajuste', unidade_id: S.unidade, itens: [{ item_id: id, qtd }] } }); } catch (e) { falta = ` A quantidade não entrou: ${e.message}`; }
      await carregar('itens', 'saldos'); n++; f.reset(); ult = cod; $('[data-n]', f).textContent = `${plural(n, 'produto cadastrado', 'produtos cadastrados')}. Último: ${nome}.${falta}`; $('[data-l]', f).textContent = temCamera() ? 'Aponte para o próximo.' : 'Digite o próximo.'; return false;
    } });
  j.d.addEventListener('close', () => { fechou = true; para?.(); if (n) desenhar(true); });
}
// na venda: cada código lido põe um produto; devolve o que dizer na tela
export function venderPorCamera(poeItem) {
  let para = null, fechou = false, ult = '', quando = 0;
  const j = janela({ titulo: 'Ler os produtos com a câmera', botao: '', corpo: '<video class="rp-video" playsinline muted></video><p data-l aria-live="polite">Aponte para o código de barras. Pode passar um atrás do outro.</p>' }), av = $('[data-l]', j.d);
  ligaCamera($('video', j.d), (c) => { if (c === ult && Date.now() - quando < 1800) { quando = Date.now(); return; } ult = c; quando = Date.now(); const i = mesmoCod(c); navigator.vibrate?.(60); if (!i) { av.textContent = `O código ${c} não está cadastrado.`; return; } poeItem(i); av.textContent = `${i.nome}, ${brl(i.preco)}: posto na venda.`; }).then((p) => { para = p; if (fechou) p(); }).catch(() => { av.textContent = 'A câmera não abriu. Libere a câmera no navegador ou digite o código.'; });
  j.d.addEventListener('close', () => { fechou = true; para?.(); });
}

// ---------------------------------------------------------------- lista de produtos colada
export function trazerLista() {
  if (!pode('estoque')) throw new Error('O seu cargo não permite cadastrar produtos.'); const est = tem('estoque'); let l = [];
  janela({ titulo: 'Colar a lista de produtos', botao: 'Cadastrar a lista', largo: true,
    corpo: `<p>Um produto por linha: nome e preço${est ? '. Se souber quantos tem, ponha no fim' : ''}. Pode copiar da planilha ou do WhatsApp.</p><label>Produtos<textarea name="t" rows="7" required autofocus placeholder="Refrigerante 2L 12,00 24&#10;Filtro de óleo 35,00"></textarea></label><div data-r aria-live="polite"></div>`,
    aoAbrir(d) { $('textarea', d).oninput = (e) => { l = lerProdutos(e.target.value, S.D.itens.filter((i) => i.ativo)); const bom = l.filter((x) => !x.erro && !x.rep), ruim = l.filter((x) => x.erro), rep = l.filter((x) => x.rep && !x.erro);
      $('[data-r]', d).innerHTML = l.length ? `<p><b>${plural(bom.length, 'produto novo', 'produtos novos')}</b>${rep.length ? `. ${plural(rep.length, 'repetido fica', 'repetidos ficam')} de fora` : ''}</p><ul class="tz-l">${bom.map((x) => `<li class="tz-p"><span><b>${esc(x.nome)}</b>${x.qtd && est ? `<small>${qtdBR(x.qtd)} no estoque</small>` : ''}</span><span>${brl(x.preco)}</span></li>`).join('')}</ul>${ruim.length ? `<p class="deve">Não entendi: ${ruim.slice(0, 5).map((x) => `“${esc(x.linha.slice(0, 40))}” (${x.erro})`).join('; ')}</p>` : ''}` : ''; }; },
    async envia(d) {
      l = lerProdutos(d.t, S.D.itens.filter((i) => i.ativo)); const ruim = l.find((x) => x.erro), g = l.filter((x) => !x.rep).map((x) => ({ ...x, id: novoId() })); if (ruim) throw new Error(`Confira “${ruim.linha.slice(0, 60)}”: ${ruim.erro}.`); if (!g.length) throw new Error('Nenhum produto novo na lista.');
      for (let i = 0; i < g.length; i += 300) await S.api.inserir('itens', g.slice(i, i + 300).map(({ id, nome, preco }) => ({ id, nome, preco, custo: 0, unidade: 'un', tipo: 'produto' })));
      const q = est ? g.filter((x) => x.qtd > 0) : []; let av = ''; try { for (let i = 0; i < q.length; i += 300) await S.api.rpc('entrada', { p_espaco: S.espaco, p: { tipo: 'ajuste', unidade_id: S.unidade, itens: q.slice(i, i + 300).map((x) => ({ item_id: x.id, qtd: x.qtd })) } }); } catch (e) { av = `. As quantidades não entraram: ${e.message}`; }
      await feito(plural(g.length, 'produto cadastrado', 'produtos cadastrados') + av, 'itens', 'saldos');
    } });
}
export function escolheProdutos() {
  const op = [['porCamera', 'Câmera do celular', 'Lê o código de barras da embalagem.', porCamera], ['lista', 'Colar uma lista', 'Um produto por linha, com o preço.', trazerLista], ['nota', 'Nota do fornecedor', 'O arquivo XML traz nome, código e custo.', trazerNota], ['loja', 'A loja inteira, pelas notas do ano', 'O .zip das compras, que o contador tem, cadastra tudo de uma vez.', trazerLoja]];
  const j = janela({ titulo: 'Como quer cadastrar?', botao: '', corpo: `<ul class="rp-op">${op.map(([k, t, s]) => `<li><button type="button" data-op="${k}"><b>${t}</b><small>${s}</small></button></li>`).join('')}</ul>` });
  $$('[data-op]', j.d).forEach((b) => { b.onclick = () => { j.fecha(); op.find(([k]) => k === b.dataset.op)[3](); }; });
}

// ---------------------------------------------------------------- lançar por frase
async function garanteCaixa() {
  if (caixaAberto()) return true; if (!pode('receber')) throw new Error('O caixa está fechado. Peça para quem cuida do caixa abrir.');
  if (!(await confirma('O caixa está fechado', 'Para dinheiro vivo, o caixa precisa estar aberto. Abrir agora, sem troco inicial?', 'Abrir o caixa', false))) return false; await S.api.rpc('abrir_caixa', { p_unidade: S.unidade, p_fundo: 0 }); await carregar('caixas'); return true;
}
const diz = (r) => (r.erro != null ? (r.erro ? `<span class="deve">${esc(r.erro)}</span>` : '') : `<b>${r.tipo === 'gasto' ? 'Gasto' : r.forma === 'prazo' ? 'Venda fiado' : 'Venda'} de ${brl(r.valor)}</b>, ${NOMEF[r.forma].toLowerCase()}${r.adivinhou ? ' (escreva a forma se não for)' : ''}: ${esc(r.descricao)}${r.cliente ? `, para ${esc(r.cliente.nome)}` : ''}${r.tipo === 'gasto' ? `, em ${esc(r.categoria)}` : ''}`);
async function lancaFrase(d, f) {
  const r = lerFrase(d.frase, S.D.clientes); if (r.erro != null) throw new Error(r.erro || 'Escreva a venda ou o gasto.'); let cli = r.cliente;
  if (r.tipo === 'gasto') { if (!pode('financeiro')) throw new Error('A sua conta não lança gastos.'); } else if (!pode('vender')) throw new Error('A sua conta não lança vendas.');
  if (r.forma === 'prazo' && !cli) { if (r.descricao === 'Venda') throw new Error('Escreva quem ficou devendo. Ex.: fiado 40 Maria'); if (!(await confirma('Cliente novo?', `Não achei “${r.descricao}” nos clientes. Cadastrar e anotar ${brl(r.valor)} fiado?`, 'Cadastrar e anotar', false))) return; [cli] = await S.api.inserir('clientes', { nome: r.descricao }); S.D.clientes.push(cli); r.descricao = 'Venda'; }
  if (r.forma === 'dinheiro' && !(await garanteCaixa())) return; let ficou = false;
  if (r.tipo === 'gasto') await S.api.rpc('lancar', { p_espaco: S.espaco, p: { tipo: 'saida', descricao: r.descricao, categoria: r.categoria, valor: r.valor, pago: true, forma: r.forma, unidade_id: S.unidade } });
  else ficou = (await vender({ titulo: r.descricao, cliente_id: cli?.id || null, desconto: 0, responsavel: S.ctx.eu, itens: [{ item_id: null, descricao: r.descricao, qtd: 1, preco: r.valor }] }, [{ valor: r.valor, forma: r.forma, ...(r.forma === 'prazo' ? { vencimento: hoje() } : {}) }])).guardada;
  poe('lancou', '1'); f.reset(); if (ficou) return void (desenhar(true), toast('Sem internet: a venda ficou guardada aqui e sobe sozinha.'));
  await Promise.all([carregar('clientes', 'pedidos', 'saldos', 'lancamentos'), lerResumo(), lerMes()]); await feito(`${r.tipo === 'gasto' ? 'Gasto' : 'Venda'} de ${brl(r.valor)} ${r.tipo === 'gasto' ? 'lançado' : 'lançada'}`);
}

// ---------------------------------------------------------------- próxima tarefa de quem está começando
function feitas() {
  const s = new Set((le('pulou') || '').split(',').filter(Boolean)), I = S.D.itens, tot = Object.values(S.resumo || {}).some((x) => Number(x.deve) > 0);
  if (tot || S.D.pedidos.some((p) => p.titulo === 'Fiado do caderno')) s.add('fiado'); if (le('cobrou')) s.add('cobra'); if (le('lancou') || S.D.pedidos.some((p) => p.etapa === 'concluido' && p.titulo !== 'Fiado do caderno')) s.add('lanca');
  if (I.filter((i) => i.tipo === 'produto').length >= 5) s.add('produto'); if (I.filter((i) => i.tipo === 'servico').length >= 3) s.add('servico'); if (S.D.pedidos.some((p) => p.agendado)) s.add('marca'); if (S.D.lancamentos.some((x) => x.tipo === 'saida')) s.add('custo'); if (le('viulucro')) s.add('lucro'); return s;
}
export const cobrou = () => poe('cobrou', '1'), viuLucro = () => poe('viulucro', '1');
function tarefa() {
  if (S.demo || !pode('admin') || !S.ctx.grava) return ''; const t = tarefaDoDia(S.perfil?.ramo, feitas()); if (!t.k) return '';
  return `<section class="rp-tarefa"><h2>Próximo passo <span>${t.n} de ${t.total} feitos</span></h2><p><b>${t.titulo}</b></p><p>${t.porque}</p><div class="cab-dir">${t.vai[0] === '@' ? `<button class="bt bt-pri" data-a="${{ '@caderno': 'caderno', '@frase': 'focaFrase', '@produtos': 'produtos' }[t.vai]}">Fazer agora</button>` : `<a class="bt bt-pri" href="#/${t.vai}">Fazer agora</a>`}<button class="link" data-a="pula" data-k="${t.k}">Pular este</button></div></section>`;
}

// ---------------------------------------------------------------- a tela
let M = null, erroM = '';
async function lerMes() { const [a, m] = hoje().split('-').map(Number); M = pode('financeiro') && tem('resultado') ? await S.api.rpc('resultado', { p_espaco: S.espaco, p_ini: `${hoje().slice(0, 7)}-01`, p_fim: iso(new Date(a, m, 0)) }) : { fora: 1 }; }
const devem = () => S.D.clientes.map((c) => ({ c, v: Number(S.resumo?.[c.id]?.deve || 0) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
const falta = () => { const l = tem('estoque') && pode('estoque') ? acabando() : []; return l.length ? `<p class="rp-falta"><b>${plural(l.length, 'produto acabando', 'produtos acabando')}:</b> ${esc(l.slice(0, 3).map((i) => `${i.nome} (${saldo(i.id) > 0 ? `restam ${qtdBR(saldo(i.id))}` : 'acabou'})`).join(', '))}. <a href="#/itens?f=acabando">Ver o que comprar</a></p>` : ''; };
const lembrete = () => (!pode('admin') || S.demo ? '' : daParaLembrar() ? `<p class="rp-lembra">${ligado() ? 'Lembrete das 18h ligado neste aparelho. <button class="link" data-a="semLembrete">Desligar</button>' : 'Quer um aviso às 18h com o que tem amanhã e se faltou lançar o dia? <button class="bt" data-a="lembrete">Ligar o lembrete</button>'}</p>` : iphoneSemIcone() ? '<p class="rp-lembra">Para receber o lembrete das 18h no iPhone, toque em Compartilhar e em Adicionar à Tela de Início, e abra o Anshar por lá.</p>' : '');
const guardadoMov = () => { const n = S.demo || !S.ctx.grava || !pode('vender') || !pode('receber') || !pode('financeiro') ? 0 : movGuardado().length; return n ? `<section class="rp-tarefa"><h2>Vendas e gastos esperando para entrar</h2><p>${plural(n, 'anotação feita', 'anotações feitas')} no caderno ou no extrato do banco. Confira e traga para cá.</p><div class="cab-dir"><button class="bt bt-pri" data-a="trazMov">Conferir e trazer</button><button class="link" data-a="largaMov">Jogar fora</button></div></section>` : ''; };
const guardada = () => { const n = S.demo || !S.ctx.grava || !pode('vender') ? 0 : listaGuardada().split('\n').filter(Boolean).length; return n ? `<section class="rp-tarefa"><h2>A lista que você colou na página</h2><p>${plural(n, 'linha', 'linhas')} com quem te deve e os serviços com prazo. Confira e traga para cá.</p><div class="cab-dir"><button class="bt bt-pri" data-a="caderno" data-pronta="1">Conferir a lista</button><button class="link" data-a="largaLista">Jogar fora</button></div></section>` : ''; };
// dias da semana que passaram sem venda: a pessoa põe só o total de cada um
const refsDia = {};
const emBranco = () => ((!S.demo || URLQ.get('dias') === '1') && S.ctx.grava && pode('vender') && pode('receber') && pode('financeiro') ? diasEmBranco(hoje(), S.D.pedidos.filter((p) => p.etapa === 'concluido' && p.concluido_em && p.titulo !== 'Fiado do caderno' && (!p.unidade_id || p.unidade_id === S.unidade)).map((p) => iso(new Date(p.concluido_em))), (le('semvenda') || '').split(',')) : []);
const esquecidos = () => { const l = emBranco(); return l.length ? `<form class="rp-tarefa rp-dias" data-f="dias"><h2>Faltou lançar?</h2><p>${l.length === 1 ? 'Este dia ficou' : 'Estes dias ficaram'} sem nenhuma venda. Ponha só o total de cada um.</p><div class="rp-dl">${l.map((d) => `<label>${diaSemana(d)}, ${dataCurta(d)}<input name="d${d}" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>`).join('')}</div><div class="cab-dir"><button class="bt bt-pri" type="submit">Lançar os totais</button>${S.demo ? '' : `<a class="bt" href="../../../anshar-extrato?volta=1">Trazer do extrato do banco</a>${/android/i.test(navigator.userAgent) && matchMedia('(display-mode: standalone)').matches ? '<p class="dica">Ou, no aplicativo do banco, toque em Compartilhar no extrato e escolha o Anshar.</p>' : ''}`}<button type="button" class="link" data-a="semVenda">Não vendi nesses dias</button></div></form>` : ''; };
async function lancaDias(d) {
  const dias = emBranco().filter((x) => String(d['d' + x] || '').trim()).map((x) => ({ dia: x, valor: num(d['d' + x]), ref: (refsDia[x] ||= novoId()) })); if (!dias.length) throw new Error('Escreva o total de pelo menos um dia.'); if (dias.some((x) => !(x.valor > 0))) throw new Error('Confira os valores.');
  await S.api.rpc('lancar_dias', { p_espaco: S.espaco, p: { unidade_id: S.unidade, dias } }); poe('lancou', '1');
  await Promise.all([carregar('pedidos', 'lancamentos'), lerResumo(), lerMes()]); await feito(`${plural(dias.length, 'dia lançado', 'dias lançados')}: ${brl(dias.reduce((a, x) => a + x.valor, 0))}`);
}
// cobrar todos em sequência: a pessoa só toca em abrir e enviar; quem já foi cobrado hoje neste aparelho sai da fila
const cobradosHoje = () => { const [d, l] = (le('cobrados') || '').split('|'); return new Set(d === hoje() && l ? l.split(',') : []); }, marcaCobrado = (id) => { cobrou(); poe('cobrados', `${hoje()}|${[...cobradosHoje().add(id)].join(',')}`); };
const filaCobrar = () => { const ja = cobradosHoje(); return devem().filter(({ c }) => alvo(c, 'cobranca')?.telefone && !ja.has(c.id)); };
function cobrarFila(fila = filaCobrar(), i = 0, foram = 0) {
  const x = fila[i]; if (!x) { desenhar(true); return toast(foram ? `Pronto: ${plural(foram, 'cobrança aberta', 'cobranças abertas')} no WhatsApp.` : 'Ninguém para cobrar agora.'); }
  let passou = false; const segue = (n) => { passou = true; setTimeout(() => cobrarFila(fila, i + 1, foram + n), 0); }, prox = fila[i + 1];
  const j = janela({ titulo: `Cobrar ${i + 1} de ${fila.length}`, botao: 'Abrir no WhatsApp', corpo: `<p class="rp-quem"><b>${esc(x.c.nome)}</b><span class="deve">${brl(x.v)}</span></p><p class="dica">A mensagem já vai escrita. Toque em enviar no WhatsApp e volte para cá${prox ? `: o próximo é ${esc(prox.c.nome)}` : ''}.</p><button type="button" class="link" data-pula>Pular ${esc(x.c.nome.split(' ')[0])}</button>`, envia() { cobraTudo(x.c); marcaCobrado(x.c.id); segue(1); }, aoAbrir(d, fecha) { $('[data-pula]', d).onclick = () => { segue(0); fecha(); }; $('[type=submit]', d).focus(); } });
  j.d.addEventListener('close', () => { if (!passou) desenhar(true); });
}
const margem = () => { const x = le('margem') || (() => { try { return localStorage.getItem('anshar-margem'); } catch { return null; } })(), n = Number(x); return n > 0 && n <= 100 ? n : 0; };
const fraseLucro = (m) => { const mg = margem(), l = lucroMes(m, mg), ver = ' <a href="#/resultado">Ver o que deu lucro</a>', muda = ' <button class="link" data-a="margem">Mudar</button>';
  if (!l.estimado) return `Você vendeu <b>${brl(m.vendido)}</b> e ganhou <b>${brl(l.total)}</b> em cima do custo cadastrado.${ver}`;
  if (l.total === null) return `Você vendeu <b>${brl(m.vendido)}</b>. Em ${brl(l.sem)} não há custo cadastrado. <button class="bt" data-a="margem">Ver o lucro mesmo assim</button>`;
  return `Você vendeu <b>${brl(m.vendido)}</b> e ganhou perto de <b>${brl(l.total)}</b>. Onde não há custo cadastrado, a conta usa a sua margem: ficam R$ ${qtdBR(mg)} de cada R$ 100.${muda}${ver}`; };
export const dinheiro = {
  entra() { erroM = ''; Promise.all([lerMes(), lerResumo()]).catch((e) => { erroM = e.message; }).then(() => { if (location.hash.startsWith('#/dinheiro')) desenhar(true); }); },
  render() {
    const mes = MESES[Number(hoje().slice(5, 7)) - 1], dv = devem(), nf = filaCobrar().length, td = dv.reduce((a, x) => a + x.v, 0), f = M && !M.fora ? r2(M.entrou - M.saiu) : 0, un = (p) => !p.unidade_id || p.unidade_id === S.unidade;
    const ult = [...S.D.pedidos.filter((p) => un(p) && p.etapa === 'concluido' && p.concluido_em).map((p) => ({ q: p.concluido_em, t: p.titulo, v: Number(p.total), h: `pedido/${p.id}` })), ...(pode('financeiro') ? S.D.lancamentos.filter((l) => un(l) && l.tipo === 'saida' && l.pago_em && !l.estorno_de).map((l) => ({ q: l.pago_em, t: l.descricao, v: -Number(l.valor) })) : [])].sort((a, b) => (a.q < b.q ? 1 : -1)).slice(0, 5);
    return `<header class="cab"><div><h1>Meu dinheiro em ${mes}</h1></div></header>
    ${M && !M.fora ? `<dl class="rp-n"><div class="rp-g"><dt>Ficou com você</dt><dd class="${f < 0 ? 'deve' : 'pago'}">${brl(f)}</dd><dd class="nota">o que entrou menos o que saiu</dd></div><div><dt>Entrou</dt><dd>${brl(M.entrou)}</dd></div><div><dt>Saiu</dt><dd>${brl(M.saiu)}</dd></div><div><dt>Falta receber</dt><dd class="${td ? 'deve' : ''}">${brl(td)}</dd></div></dl>
    <p class="rp-lucro">${M.vendido > 0 ? fraseLucro(M) : 'Lance a primeira venda e o lucro começa a aparecer aqui.'}</p>` : erroM ? `<p class="vazio">${esc(erroM)}</p>` : M ? `<dl class="rp-n"><div><dt>Falta receber</dt><dd>${brl(td)}</dd></div></dl>` : '<p class="nada">Somando o mês…</p>'}
    ${blocoLevar()}${guardada()}${guardadoMov()}${esquecidos()}${tarefa()}${lembrete()}
    ${S.ctx.grava && (pode('vender') || pode('financeiro')) ? `<form class="rp-frase" data-f="frase"><label for="rp-f">Lançar uma venda ou um gasto</label><div><input id="rp-f" name="frase" required maxlength="200" autocomplete="off" enterkeyhint="send" placeholder="vendi 80 no pix">${botaoFala('rp-f')}<button class="bt bt-pri" type="submit">Lançar</button></div><p data-diz aria-live="polite"><span class="dica">Escreva do seu jeito: “gastei 50 de gasolina”, “fiado 40 Maria”. Vende muito? Lance só o total: “vendi 850 hoje”.</span></p></form>` : ''}
    ${falta()}<div class="rp-dois"><section class="bloco-p"><h2>Quem te deve <span>${brl(td)}</span></h2>${dv.length ? `<ul class="rp-l">${dv.slice(0, 4).map(({ c, v }) => `<li><span><a href="#/cliente/${c.id}">${esc(c.nome)}</a><small class="deve">${brl(v)}</small></span>${c.telefone ? `<button class="bt" data-a="cobra" data-id="${c.id}">${ico('zap')}Cobrar</button>` : ''}</li>`).join('')}</ul>${dv.length > 4 ? `<p class="rp-todos"><a class="link" href="#/clientes?f=devendo">Ver os ${dv.length}</a></p>` : ''}${nf > 1 ? `<button class="bt bt-pri rp-fila" data-a="cobraFila">${ico('zap')}Cobrar os ${nf}, um atrás do outro</button>` : ''}` : '<p class="nada">Ninguém devendo.</p>'}${S.ctx.grava && pode('vender') ? `<button class="bt" data-a="caderno">${ico('mais')}Colar a lista do caderno</button>` : ''}</section>
    <section class="bloco-p"><h2>Últimos lançamentos</h2>${ult.length ? `<ul class="rp-l">${ult.map((x) => `<li><span>${x.h ? `<a href="#/${x.h}">${esc(x.t)}</a>` : esc(x.t)}<small>${dataCurta(x.q)}</small></span><b class="${x.v < 0 ? 'deve' : 'pago'}">${x.v < 0 ? 'saiu ' : ''}${brl(Math.abs(x.v))}</b></li>`).join('')}</ul>` : '<p class="nada">Nada lançado ainda.</p>'}${podeNotas() ? `<button class="bt" data-a="notasV">${ico('chegou')}Trazer as vendas pelas notas</button>` : ''}${S.ctx.grava && pode('vender') && pode('receber') && pode('financeiro') ? ` <a class="bt" href="../../../anshar-extrato?volta=1">${ico('baixar')}Trazer do extrato do banco</a>` : ''}${blocoPasta()}${S.ctx.grava && pode('estoque') ? `<button class="bt" data-a="produtos">${ico('mais')}Cadastrar produtos</button>` : ''}</section></div>
    ${!S.demo && !menuCurto() && pode('admin') ? '<p><button class="link" data-a="curto">Usar o menu curto, só com quatro telas</button></p>' : ''}`;
  },
  digita(t) { if (t.id === 'rp-f') { const r = lerFrase(t.value, S.D.clientes); $('[data-diz]').innerHTML = diz(r) || '<span class="dica">Escreva do seu jeito: “gastei 50 de gasolina”, “fiado 40 Maria”.</span>'; } },
  envia: { frase: lancaFrase, dias: lancaDias },
  acoes: { ouve, notasV: trazerVendas, trazMov: trazerMov, ...acoesLevar, largaMov() { largaMov(); desenhar(true); }, semVenda() { poe('semvenda', [...(le('semvenda') || '').split(',').filter((x) => x > iso(new Date(Date.now() - 1728e6))), ...emBranco()].join(',')); desenhar(true); }, margem() { janela({ titulo: 'Quanto fica de cada R$ 100 vendidos?', botao: 'Ver o meu lucro', corpo: `<label>Depois de pagar a mercadoria ou o material, ficam R$<input name="m" inputmode="decimal" required value="${margem() || ''}" placeholder="35" autofocus></label><p class="dica">Pode ser um número aproximado. Exemplo: comprou por 65 e vendeu por 100, ficam 35. Vale só para o que você vendeu sem custo cadastrado, neste aparelho. Quando cadastrar o custo, a conta passa a usar o custo.</p>`, envia(d) { const n = num(d.m); if (!(n > 0 && n <= 100)) throw new Error('Escreva um número entre 1 e 100.'); poe('margem', String(n)); desenhar(true); } }); }, async lembrete() { await ligar(); desenhar(true); toast('Lembrete ligado: às 18h, neste aparelho.'); }, async semLembrete() { await desligar(); desenhar(true); toast('Lembrete desligado.'); }, caderno: trazerFiado, largaLista() { largaLista(); desenhar(true); }, produtos: escolheProdutos, ...acoesPasta, focaFrase() { const i = $('#rp-f'); i.scrollIntoView({ block: 'center' }); i.focus(); }, pula(b) { poe('pulou', [...new Set([...(le('pulou') || '').split(',').filter(Boolean), b.dataset.k])].join(',')); desenhar(true); }, curto() { trocaMenu(true); moldura(); desenhar(true); },
    cobra(b) { cobraTudo(por('clientes', b.dataset.id)); marcaCobrado(b.dataset.id); }, cobraFila() { cobrarFila(); } },
};
