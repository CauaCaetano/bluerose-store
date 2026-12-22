// Anshar · geral, parte 9 (49-geral9.sql): atendimento rápido, jeito simples na rua, material padrão do serviço, manutenção do carro,
// contatos do cliente, acordo de dívida, linha do tempo e comissão depois da garantia. Nada aqui é tela nova: cada parte entra na tela que já existe.
import { esc, ico, brl, num, campoNum, qtdBR, hoje, maisDias, dataBR, dataCurta, horaBR, janela, confirma, toast, plural, zap, r2, acha, novoId } from './util.js';
import { S, por, pode, tem, amigavel, carregar, FORMAS, saldo } from './ponte.js';
import { desenhar, ir, feito } from './app.js';
import { avisos } from './avisos.js';
import { ramo } from './perfil.js';
import { linkMapa } from './extra.js';
import { ehTelefone, acharClientes, diferenca, CUIDADOS, nomeCuidado, situacao, avisosCarros, PAPEIS, contatoPara, parcelar, somaMes, frases } from './geral9-regras.js';

const NAVEGA = typeof document !== 'undefined';
if (NAVEGA && !document.querySelector('link[href$="geral9.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'geral9.css'; document.head.append(l); }
const aqui = (h) => location.hash.startsWith('#/' + h);
const ordem1 = (t) => String(t || '').split(' ')[0];

// ================================================================ 1 · atendimento rápido
const temServicos = () => (S.ctx?.areas || []).includes('servicos');
// lista de sugestões embaixo de um campo da janela (o data-busca do sistema só vale dentro da tela)
function sugere(inp, ul, achar, escolher) {
  const pinta = () => { const l = achar(inp.value.trim()); ul.innerHTML = l.map((x) => `<li><button type="button" data-id="${esc(x.id)}">${esc(x.nome)}${x.det ? `<small>${esc(x.det)}</small>` : ''}</button></li>`).join(''); ul.hidden = !l.length; };
  inp.addEventListener('input', pinta); inp.addEventListener('blur', () => setTimeout(() => { ul.hidden = true; }, 200));
  ul.addEventListener('pointerdown', (e) => e.preventDefault()); // o toque na sugestão não tira o cursor do campo
  ul.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { ul.hidden = true; escolher(b.dataset.id); } });
}
export function atendimentoRapido() {
  if (!pode('vender') || !S.ctx.grava) return toast('A sua conta não abre atendimento.', 'erro');
  const ref = novoId(), v = { cli: null, item: null }, H = hoje(), eq = S.ctx.equipe || [];
  janela({ titulo: 'Atendimento rápido', botao: 'Abrir atendimento', corpo: `<div class="g9-rapido"><div class="g9-campo"><label>Cliente<input name="quem" required maxlength="120" autocomplete="off" placeholder="Nome ou telefone" autofocus></label><ul class="g9-sug" hidden></ul><p class="dica" data-achou hidden></p></div>
      <label data-outro hidden><span></span><input name="outro" maxlength="120" autocomplete="off"></label>
      <div class="g9-campo"><label>O que precisa<input name="oque" required maxlength="160" autocomplete="off" placeholder="${ramo() === 'dedetizacao' ? 'Ex.: baratas na cozinha' : ramo() === 'refrigeracao' ? 'Ex.: ar não gela' : 'Ex.: conserto'}"></label><ul class="g9-sug" hidden></ul></div>
      <div class="g9-tres"><label>Dia<input type="date" name="dia" required value="${H}"></label><label>Hora<input type="time" name="hora" aria-describedby="g9-hora"></label><label>Quem faz<select name="faz">${eq.map((p) => `<option value="${esc(p.id)}" ${p.id === S.ctx.eu ? 'selected' : ''}>${esc(p.nome)}${p.id === S.ctx.eu ? ' (você)' : ''}</option>`).join('')}<option value="">Decidir depois</option></select></label></div>
      <p class="dica" id="g9-hora">Sem hora, fica para fazer no dia. <a href="#/pedido/novo" data-fecha>Preciso da ficha completa</a></p></div>`,
  aoAbrir(d) {
    const [u1, u2] = d.querySelectorAll('.g9-sug'), q = d.querySelector('[name=quem]'), o = d.querySelector('[name=oque]'), ot = d.querySelector('[data-outro]'), ac = d.querySelector('[data-achou]');
    const mostra = () => { const t = q.value.trim(), novo = !v.cli && t.length > 2 && !acharClientes(S.D.clientes, t, 1).length; ot.hidden = !novo; if (novo) ot.querySelector('span').textContent = ehTelefone(t) ? 'Nome do cliente novo (se souber)' : 'Telefone do cliente novo (se tiver)'; ot.querySelector('input').inputMode = novo && !ehTelefone(t) ? 'tel' : 'text'; ac.hidden = !v.cli; if (v.cli) ac.textContent = `Já é cliente${v.cli.telefone ? `, ${v.cli.telefone}` : ''}.`; };
    q.addEventListener('input', () => { v.cli = null; mostra(); });
    sugere(q, u1, (t) => (v.cli ? [] : acharClientes(S.D.clientes, t).map((c) => ({ id: c.id, nome: c.nome, det: c.telefone }))), (id) => { v.cli = por('clientes', id); q.value = v.cli.nome; mostra(); o.focus(); });
    o.addEventListener('input', () => { v.item = null; });
    sugere(o, u2, (t) => (t.length < 2 ? [] : S.D.itens.filter((i) => i.ativo && i.tipo === 'servico' && acha(t, i.nome, i.codigo)).slice(0, 5).map((i) => ({ id: i.id, nome: i.nome, det: brl(i.preco) }))), (id) => { v.item = por('itens', id); o.value = v.item.nome; });
  },
  async envia(d) {
    const t = d.quem.trim(), fone = ehTelefone(t), ou = d.outro?.trim() || '';
    if (!v.cli && !fone && ou && !ehTelefone(ou)) throw new Error('Confira o telefone, com DDD.');
    const r = await S.api.rpc('g9_rapido', { p_espaco: S.espaco, p: { ref, cliente_id: v.cli?.id || null, nome: v.cli ? '' : fone ? ou : t, telefone: v.cli ? '' : fone ? t : ou, item_id: v.item?.id || null, texto: d.oque.trim(), dia: d.dia, hora: d.hora || '', responsavel: d.faz || null, unidade_id: S.unidade } });
    await carregar('clientes', 'pedidos'); await feito('');
    const quem = eq.find((p) => p.id === d.faz);
    const j = janela({ titulo: `Atendimento ${r.numero} aberto`, botao: '', corpo: `<p><b>${esc(por('clientes', r.cliente_id)?.nome || r.cliente || t)}</b>${r.cliente_novo ? ' (cliente novo)' : ''}: ${esc(d.oque.trim())}</p><p>${dataBR(d.dia)}${d.hora ? ` às ${esc(d.hora)}` : ''}${quem ? `, com ${esc(quem.nome)}` : ', sem ninguém definido'}.</p><div class="pilha"><button type="button" class="bt bt-pri" data-ok>Completar agora</button><button type="button" class="bt" data-mais>Abrir outro</button></div>` });
    j.d.querySelector('[data-ok]').onclick = () => { j.fecha(); ir(ramo() === 'dedetizacao' && por('pedidos', r.id) ? `#/aplicacoes?ap=${r.id}` : `#/pedido/${r.id}`); };
    j.d.querySelector('[data-mais]').onclick = () => { j.fecha(); atendimentoRapido(); };
  } });
}
// o botão mora na barra de cima, ao lado do "Novo pedido"; a barra é refeita a cada mudança de nome ou logo
function poeBotao() {
  const t = document.querySelector('.topo'); if (!t || !S.ctx) return;
  if (doEspaco !== S.espaco + S.ctx.eu) { doEspaco = S.espaco + S.ctx.eu; S.contatos = []; CAR = null; lerContatos(); lerCarros(true); }
  if (t.querySelector('.g9-rap') || !pode('vender') || !S.ctx.grava || !temServicos()) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'bt g9-rap'; b.innerHTML = `${ico('chegou')}<span>Atendimento rápido</span>`; b.setAttribute('aria-label', 'Atendimento rápido'); b.onclick = () => atendimentoRapido();
  const n = t.querySelector('.novo'); if (n) n.before(b); else t.append(b);
}
let doEspaco = '';

// ================================================================ 2 · jeito simples na rua
const PASSO_MOVE = { fila: ['fazendo', 'Começar o serviço'], fazendo: ['pronto', 'Terminar o serviço'], pronto: ['concluido', 'Entregar e encerrar'] };
let maisAberto = false;
// o que vai para "Mais detalhes". O que não está aqui continua à vista: aplicação (produto, dose, lote e EPI), rotinas do PMOC, bancada, conferência, avisos e material
const EXTRAS = '.c10-bloco, form.talao, .nf-bloco, .serv-acomp, .p8-bloco, .bo-bloco, .g6-bloco, .g7-bloco, .rc-ficha, .mais-ac';
const TITULOS = /^(Falar com o cliente|Fotos|Tarefas deste|Recados e histórico|Problemas nos aparelhos|Tempo deste|Peças e ficha do aparelho|Horário|Material reservado|Gás e pressões|Visita de contrato|Serviço avulso)/;
export function jeitoSimples(t, P, { fotos = [], notas = [] } = {}) {
  if (!P?.id || S.cfg.g9_rua !== 'essencial' || S.ctx.cargo !== 'tecnico' || P.tipo === 'balcao' || !PASSO_MOVE[P.etapa]) return;
  const cx = t.querySelector('.pedido'); if (!cx || t.querySelector('.g9-passos')) return;
  const c = por('clientes', P.cliente_id), k = contatoPara(S.contatos, c, 'acompanha'), g = S.ctx.grava && pode('mover'), ass = fotos.find((f) => f.legenda?.startsWith('Assinatura de ')), nf = fotos.length - (ass ? 1 : 0), [e, nome] = PASSO_MOVE[P.etapa], dd = ramo() === 'dedetizacao' && P.tipo === 'servico', rec = notas.filter((n) => n.tipo === 'nota' && !/^(Chegou ao|Saiu do) local/.test(n.texto)).slice(0, 2);
  // aplicador sem valores recebe o pedido sem os horários: aí eles saem dos recados automáticos
  const hora = (campo, frase) => (P[campo] ? horaBR(P[campo]) : notas.map((n) => n.texto?.match(new RegExp(`^${frase} às (\\d\\d:\\d\\d)`))?.[1]).find(Boolean)), che = hora('chegou_em', 'Chegou ao local'), sai = hora('saiu_em', 'Saiu do local');
  const li = (ok, h) => `<li class="${ok ? 'feito' : ''}">${h}</li>`, fone = String(k.telefone || '').replace(/[^\d+]/g, '');
  const html = `<section class="bloco-p g9-passos"><h2>${esc(P.titulo)}</h2><p>${c ? `<b>${esc(c.nome)}</b>` : 'Sem cliente'}${P.agendado ? `, ${dataCurta(P.agendado)} às ${horaBR(P.agendado)}` : P.prazo ? `, até ${dataCurta(P.prazo)}` : ''}${P.objeto ? `<br>${esc(P.objeto)}` : ''}${P.endereco ? `<br>${esc(P.endereco)}` : ''}</p>${P.descricao ? `<p class="quebra">${esc(P.descricao)}</p>` : ''}${rec.map((n) => `<p class="aviso-p">Recado: ${esc(n.texto)}</p>`).join('')}
    <div class="g9-bts">${P.endereco ? `<a class="bt" target="_blank" rel="noopener" href="${linkMapa(P.endereco)}">${ico('local')}Mapa</a>` : ''}${fone.length >= 8 ? `<a class="bt" href="tel:${esc(fone)}">Ligar${k.papel ? ` para ${esc(ordem1(k.nome))}` : ''}</a>${P.etapa !== 'pronto' ? `<button class="bt" data-a="msg" data-m="caminho">${ico('zap')}Estou a caminho</button>` : ''}` : ''}</div>
    <ol>${li(che, che ? `Cheguei às ${che}` : g ? '<button class="bt" data-a="ponto" data-t="Chegou ao local">Cheguei</button>' : 'Chegar')}
    ${dd ? li(false, `<a class="bt" href="#/aplicacoes?ap=${P.id}">Preencher a aplicação</a><small>Produto, dose, lote e EPI, como sempre.</small>`) : ''}
    ${P.etapa === 'fila' ? '' : `${li(nf > 0, g && fotos.length < 12 ? `<label class="bt">${ico('foto')}${nf > 0 ? 'Mais uma foto' : 'Tirar foto'}<input type="file" accept="image/*" multiple data-foto class="so-leitor"></label><small>${nf > 0 ? plural(nf, 'foto guardada', 'fotos guardadas') : 'Se quiser.'}</small>` : plural(nf, 'foto', 'fotos'))}
    ${dd ? li(!!cx.querySelector('.d5-assina figure'), cx.querySelector('.d5-assina figure') ? 'Assinatura guardada' : g ? `<button class="bt" data-a="d5Assina" data-id="${P.id}">Colher a assinatura</button>` : 'Assinatura') : li(!!ass, ass ? esc(ass.legenda) : g ? '<button class="bt" data-a="assina">Colher a assinatura</button>' : 'Assinatura')}`}
    ${g && !P.trava ? li(false, `<button class="bt bt-pri" data-a="move" data-e="${e}">${nome}</button>`) : ''}
    ${che && P.etapa !== 'fila' ? li(sai, sai ? `Saí às ${sai}` : g ? '<button class="bt" data-a="ponto" data-t="Saiu do local">Saí do local</button>' : 'Sair') : ''}</ol></section>`;
  cx.insertAdjacentHTML('beforebegin', html);
  if (P.etapa !== 'fila') cx.querySelectorAll('.rf-vis [data-a=assina]').forEach((x) => x.remove()); // o mesmo botão já está nos passos
  const m = document.createElement('details'); m.className = 'g9-mais'; m.open = maisAberto; m.innerHTML = '<summary>Mais detalhes<small>Itens, material, fotos, recados e o resto da ficha</small></summary><div></div>'; m.ontoggle = () => { maisAberto = m.open; };
  const vai = [...cx.querySelectorAll(EXTRAS), ...[...cx.querySelectorAll('section.bloco, section.bloco-p, details.bloco')].filter((s) => TITULOS.test(s.querySelector('h2, summary')?.textContent.trim() || '')), ...cx.querySelectorAll('.ao-lado > button[data-a=move]')].filter((x, i, l) => l.indexOf(x) === i && !l.some((y) => y !== x && y.contains(x)));
  vai.forEach((x) => m.lastElementChild.append(x)); cx.after(m);
  const col = cx.querySelector('.ped-col'), lado = cx.querySelector('.ao-lado'); if (col && !col.children.length) col.remove(); if (lado && !lado.children.length) lado.remove();
  cx.classList.add('g9-um'); if (!cx.children.length) cx.remove();
}
export const blocoRua = () => (pode('gestao') ? `<section class="bloco-p g9-rua"><h2>O que o técnico preenche na rua</h2><div role="radiogroup" aria-label="O que o técnico preenche na rua">${[['essencial', 'Só o essencial', 'Chegar, fazer, foto se quiser, assinatura e terminar. O resto fica fechado em “Mais detalhes”.'], ['completo', 'Completo', 'A ficha inteira aberta, como é hoje.']].map(([v, n, t]) => `<label class="caixinha"><input type="radio" name="g9rua" value="${v}" data-g9rua ${(S.cfg.g9_rua || 'completo') === v ? 'checked' : ''} ${S.ctx.grava ? '' : 'disabled'}><span>${n}<small>${t}</small></span></label>`).join('')}</div><p class="dica">Vale para quem tem o cargo de técnico. O que a lei ou a segurança pede (EPI, lote, dose e rotinas do PMOC) continua igual nos dois jeitos.</p></section>` : '');

// ================================================================ 3 · material padrão do serviço
const MAT = new Map(); // pedido → { chave, d }
const chaveMat = (P) => P.etapa + P.itens.map((i) => `${i.item_id}:${i.qtd}`).join();
export function blocoMaterial(P) {
  if (!NAVEGA || !P?.id || P.tipo === 'balcao' || !P.itens?.length || ['orcamento', 'cancelado'].includes(P.etapa)) return '';
  const k = chaveMat(P), x = MAT.get(P.id);
  if (x?.chave !== k) { MAT.set(P.id, { chave: k, d: x?.d }); S.api.rpc('g9_previsto', { p_pedido: P.id }).then((d) => { const a = MAT.get(P.id); if (a?.chave !== k) return; a.d = d; document.querySelectorAll(`[data-g9mat="${P.id}"]`).forEach((el) => { el.innerHTML = htmlMaterial(d); el.hidden = !el.innerHTML; }); }).catch(() => {}); }
  const h = x?.d ? htmlMaterial(x.d) : ''; return `<section class="bloco g9-mat" data-g9mat="${P.id}" ${h ? '' : 'hidden'}>${h}</section>`;
}
function htmlMaterial(d) {
  if (!d.puxado) return d.mexe && d.lista.length ? `<h2>Material do serviço</h2><p>${d.lista.map((l) => `${qtdBR(l.qtd)} ${esc(l.unidade)} de ${esc(l.nome)}`).join(', ')}.</p><button class="bt bt-cheio" data-a="g9puxa">${ico('itens')}Puxar esta lista</button>` : '';
  const l = d.linhas.filter((x) => x.da_lista), fora = d.linhas.filter((x) => !x.da_lista);
  return `<h2>Material: previsto e usado</h2><ul class="curta">${[...l, ...fora].map((x) => { const f = diferenca(x); return `<li><span>${esc(x.nome)}<small>${x.da_lista ? `Previsto ${qtdBR(x.previsto)}, usado ${qtdBR(x.usado)} ${esc(x.unidade)}` : `Fora da lista, usado ${qtdBR(x.usado)} ${esc(x.unidade)}`}</small></span>${x.da_lista ? `<span class="${f.d > 0 ? 'tarde' : f.d < 0 ? '' : 'pago'}">${f.texto}</span>` : ''}</li>`; }).join('')}</ul>${d.mexe ? '<button class="bt bt-cheio" data-a="g9usado">Corrigir o que usei</button>' : ''}`;
}
export const acoesG9 = (P, rele, emDia) => ({
  async g9puxa() { await emDia(); const n = await S.api.rpc('g9_puxar', { p_pedido: P().id }); MAT.delete(P().id); await rele(); toast(n ? `${plural(n, 'material puxado', 'materiais puxados')} da lista` : 'A lista já tinha sido puxada.'); },
  async g9usado() {
    await emDia(); const id = P().id, d = await S.api.rpc('g9_previsto', { p_pedido: id }), l = d.linhas.filter((x) => x.da_lista);
    janela({ titulo: 'O que foi usado', botao: 'Salvar material', corpo: `${l.map((x) => `<label>${esc(x.nome)} (${esc(x.unidade)}), previsto ${qtdBR(x.previsto)}<input name="q:${x.item_id}" inputmode="decimal" required value="${campoNum(x.usado)}"></label>`).join('')}<p class="dica">Não usou? Ponha 0. Só o que foi usado sai do estoque.</p>`,
      async envia(f) { await S.api.rpc('g9_usado', { p_pedido: id, p_itens: l.map((x) => ({ item_id: x.item_id, qtd: num(f['q:' + x.item_id]) })) }); MAT.delete(id); await rele(); toast('Material salvo'); } });
  },
});
// no cadastro do serviço
export const camposMaterial = () => (!pode('estoque') ? '' : '<details class="g9-lista" hidden><summary>Material que este serviço usa (se quiser)</summary><div data-linhas></div><div class="g9-campo"><label>Pôr um material<input data-poe autocomplete="off" placeholder="Nome do produto"></label><ul class="g9-sug" hidden></ul></div><label class="caixinha"><input type="checkbox" data-cobrar><span>Cobrar o material à parte<small>Desligado, ele já está no preço do serviço: sai do estoque e entra no custo, sem mudar o total.</small></span></label></details>');
export function ligaMaterial(d, i) {
  const cx = d.querySelector('.g9-lista'), s = d.querySelector('[name=tipo]'); if (!cx) return; let l = [], lido = !i?.id || i.tipo !== 'servico', mexeu = false;
  const pinta = () => { cx.querySelector('[data-linhas]').innerHTML = l.map((x) => `<div class="g9-mlin"><span>${esc(x.nome)}</span><label><span class="so-leitor">Quantidade de ${esc(x.nome)}</span><input data-q="${x.item_id}" inputmode="decimal" value="${campoNum(x.qtd)}"></label><small>${esc(x.unidade)}</small><button type="button" class="bt-ico" data-tira="${x.item_id}" aria-label="Tirar ${esc(x.nome)}">${ico('x')}</button></div>`).join(''); };
  const ve = () => { cx.hidden = s.value !== 'servico'; }; s.addEventListener('change', ve); ve();
  cx.addEventListener('input', (e) => { if (!e.target.matches('[data-poe]')) mexeu = true; const x = l.find((y) => y.item_id === e.target.dataset.q); if (x) x.qtd = num(e.target.value); });
  cx.addEventListener('click', (e) => { const b = e.target.closest('[data-tira]'); if (b) { mexeu = true; l = l.filter((x) => x.item_id !== b.dataset.tira); pinta(); } });
  const p = cx.querySelector('[data-poe]'); p.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  sugere(p, cx.querySelector('.g9-sug'), (t) => (t.length < 2 ? [] : S.D.itens.filter((x) => x.ativo && x.tipo === 'produto' && !l.some((y) => y.item_id === x.id) && acha(t, x.nome, x.codigo)).slice(0, 6).map((x) => ({ id: x.id, nome: x.nome, det: tem('estoque') && x.controla ? `tem ${qtdBR(saldo(x.id))} ${x.unidade}` : '' }))), (id) => { const x = por('itens', id); mexeu = true; l.push({ item_id: id, nome: x.nome, unidade: x.unidade, qtd: 1 }); p.value = ''; pinta(); cx.querySelector(`[data-q="${id}"]`)?.select(); });
  if (!lido) S.api.rpc('g9_material', { p_servico: i.id }).then((r) => { l = r.itens.map((x) => ({ ...x, qtd: Number(x.qtd) })); cx.querySelector('[data-cobrar]').checked = r.cobrar; cx.open = l.length > 0; lido = true; pinta(); }).catch(() => { cx.querySelector('[data-linhas]').innerHTML = '<p class="dica">Não deu para abrir a lista agora. O resto do cadastro salva normalmente.</p>'; });
  d.g9lista = () => (lido && mexeu && !cx.hidden ? { cobrar: cx.querySelector('[data-cobrar]').checked, itens: l.map(({ item_id, qtd }) => ({ item_id, qtd })), tinha: !!i?.id } : null);
}
export const confereMaterial = (f) => { if (f.closest('dialog').g9lista?.()?.itens.some((x) => !(x.qtd > 0))) throw new Error('Confira a quantidade de cada material.'); };
export async function salvaMaterial(f, id) { const x = f.closest('dialog').g9lista?.(); if (!x || !id || (!x.itens.length && !x.tinha)) return;
  try { await S.api.rpc('g9_material_salvar', { p_servico: id, p: { cobrar: x.cobrar, itens: x.itens } }); MAT.clear(); } catch (e) { if (x.tinha) throw e; toast(`O serviço foi cadastrado, mas a lista de material não: ${e.message}`, 'erro'); } }

// ================================================================ 4 · manutenção do carro (dentro de Abastecimento)
let CAR = null, carEm = 0;
export async function lerCarros(quieto) {
  if (!(S.ctx.areas || []).length) return; carEm = Date.now();
  try { CAR = await (quieto ? S.api.quieto || S.api : S.api).rpc('g9_carros', { p_espaco: S.espaco }); } catch { CAR ||= null; }
  if (aqui('abastecimento') && !document.querySelector('dialog[open]')) desenhar(true);
}
export function blocoCuidados(v) {
  if (!v.ativo) return ''; if (Date.now() - carEm > 60000) lerCarros(); const c = CAR?.carros.find((x) => x.id === v.id); if (!c) return '';
  const H = hoje(), l = c.vence.map((x) => ({ ...x, ...situacao(x, c.km, H) })).sort((a, b) => ['passou', 'perto', 'ok'].indexOf(a.s) - ['passou', 'perto', 'ok'].indexOf(b.s)), h = c.historico || [], custo = r2(h.reduce((t, x) => t + Number(x.custo || 0), 0));
  return `<div class="g9-carro"><h3>Manutenção</h3>${l.length ? `<ul class="curta">${l.map((x) => `<li><span>${esc(nomeCuidado(x))}<small class="${x.s === 'passou' ? 'tarde' : ''}">${x.texto}</small></span><span class="etq ${x.s === 'passou' ? 'sit-recusado' : x.s === 'ok' ? 'sit-pronto' : ''}">${{ passou: 'Passou', perto: 'Está perto', ok: 'Em dia' }[x.s]}</span></li>`).join('')}</ul>` : `<p class="nada">${CAR.cuida ? 'Anote a última troca de óleo e quando é a próxima: o aviso chega antes.' : 'Nada para vencer.'}</p>`}
    ${CAR.cuida ? `<button class="bt" data-g9cuida="${v.id}">Anotar manutenção</button>` : ''}
    ${h.length ? `<details><summary>Histórico (${h.length})${custo ? `, ${brl(custo)}` : ''}</summary><ul class="curta">${h.map((x) => `<li><span>${esc(nomeCuidado(x))}<small>${dataBR(x.feito_em)}${x.km ? `, ${qtdBR(x.km)} km` : ''}, por ${esc(x.quem || 'alguém da equipe')}${x.nota ? `. ${esc(x.nota)}` : ''}</small></span><span>${x.custo ? brl(x.custo) : ''}${CAR.cuida ? ` <button class="link perigo" data-g9tiracuida="${x.id}">Tirar</button>` : ''}</span></li>`).join('')}</ul></details>` : ''}</div>`;
}
function anotarCuidado(vid) {
  const c = CAR.carros.find((x) => x.id === vid);
  janela({ titulo: `Manutenção: ${c.nome}`, botao: 'Salvar manutenção', corpo: `<label>O que é<select name="tipo">${Object.entries(CUIDADOS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label data-nome hidden>Nome<input name="nome" maxlength="60" placeholder="Ex.: correia, bateria"></label>
    <div class="dois"><label>Feito em<input type="date" name="feito_em" max="${hoje()}" value="${hoje()}"></label><label>Custo<input name="custo" inputmode="decimal" placeholder="R$"></label></div><label data-km>Quilômetro do carro<input name="km" inputmode="numeric" value="${c.km || ''}"></label>
    <h3>Avisar da próxima</h3><div class="dois"><label>Na data<input type="date" name="prox_dia"></label><label data-km>Ou no quilômetro<input name="prox_km" inputmode="numeric" placeholder="Ex.: ${c.km ? c.km + 10000 : 60000}"></label></div><label>Observação<input name="nota" maxlength="200" placeholder="Se quiser: oficina, marca do óleo"></label><p class="dica">O aviso chega no sino 30 dias ou 1.000 km antes. Para só marcar um vencimento, apague a data de “Feito em”. O custo fica no histórico do carro e não lança conta no Financeiro.</p>`,
  aoAbrir(d) { const s = d.querySelector('[name=tipo]'), v = () => { d.querySelector('[data-nome]').hidden = s.value !== 'outro'; d.querySelectorAll('[data-km]').forEach((x) => { x.hidden = ['seguro', 'licenciamento'].includes(s.value); }); }; s.onchange = v; v(); },
  async envia(f) { const semKm = ['seguro', 'licenciamento'].includes(f.tipo), n = (t) => String(t || '').replace(/\D/g, '');
    await S.api.rpc('g9_cuidado_salvar', { p_espaco: S.espaco, p: { veiculo_id: vid, tipo: f.tipo, nome: f.nome, feito_em: f.feito_em, custo: f.custo.trim() ? String(num(f.custo)) : '', km: semKm || !f.feito_em ? '' : n(f.km), prox_dia: f.prox_dia, prox_km: semKm ? '' : n(f.prox_km), nota: f.nota } }); toast('Manutenção anotada'); setTimeout(lerCarros, 0); } });
}
(avisos.extra ||= []).push((poe, { h }) => { const l = avisosCarros(CAR?.carros, hoje()); if (l.length) poe('g9car' + h + l.length, plural(l.length, 'manutenção de carro para fazer', 'manutenções de carro para fazer'), l.slice(0, 3).map((x) => `${x.carro}: ${x.nome.toLowerCase()} ${x.texto}`).join('; '), '#/abastecimento', l.some((x) => x.s === 'passou')); });

// ================================================================ 5 · contatos do cliente
export async function lerContatos() { const e = S.espaco; try { const l = await (S.api.quieto || S.api).rpc('g9_contatos', { p_espaco: e }); if (S.espaco === e) S.contatos = l || []; } catch { S.contatos ||= []; } }
export function blocoContatos(c) {
  const l = (S.contatos || []).filter((k) => k.cliente_id === c.id), ed = S.ctx.grava && S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((x) => pode(x)); if (!l.length && !ed) return '';
  return `<section class="bloco g9-cont"><h2>Contatos${l.length ? ` <span>${l.length}</span>` : ''}</h2>${l.length ? `<ul class="curta">${l.map((k) => `<li><span>${esc(k.nome)}<small>${[...k.papeis.map((p) => PAPEIS[p]), k.telefone].filter(Boolean).map(esc).join(', ')}</small></span><span class="g9-bts">${k.telefone ? `<button class="bt-ico" data-g9zap="${k.id}" aria-label="WhatsApp de ${esc(k.nome)}">${ico('zap')}</button>` : ''}${ed ? `<button class="link" data-g9cont="${k.id}" data-c="${c.id}">Editar</button>` : ''}</span></li>`).join('')}</ul>` : '<p class="dica">Quem paga é outra pessoa? Cadastre aqui, e a cobrança vai para o WhatsApp dela.</p>'}${ed ? `<button class="bt bt-cheio" data-g9cont="" data-c="${c.id}">${ico('mais')}Novo contato</button>` : ''}</section>`;
}
function editarContato(cid, id) {
  const k = (S.contatos || []).find((x) => x.id === id);
  const j = janela({ titulo: k ? 'Editar contato' : 'Novo contato', botao: 'Salvar contato', corpo: `<label>Nome<input name="nome" required minlength="2" maxlength="80" value="${esc(k?.nome)}" autofocus></label><label>WhatsApp<input name="telefone" inputmode="tel" maxlength="30" value="${esc(k?.telefone)}"></label><fieldset class="g9-papeis"><legend>Esta pessoa</legend>${Object.entries(PAPEIS).map(([p, n]) => `<label class="caixinha"><input type="checkbox" name="p_${p}" ${k?.papeis.includes(p) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</fieldset><p class="dica">Cobrança vai para quem paga. Orçamento, para quem contrata. Aviso de visita e de pronto, para quem acompanha. Sem ninguém marcado, vai para o telefone do cliente.</p>${k ? '<button type="button" class="link perigo" data-tirar>Tirar este contato</button>' : ''}`,
    async envia(d) { await S.api.rpc('g9_contato_salvar', { p_cliente: cid, p: { id: k?.id || null, nome: d.nome, telefone: d.telefone, papeis: Object.keys(PAPEIS).filter((p) => d['p_' + p]) } }); await lerContatos(); desenhar(true); toast('Contato salvo'); } });
  const t = j.d.querySelector('[data-tirar]'); if (t) t.onclick = async () => { if (!(await confirma('Tirar este contato?', `As mensagens deixam de ir para ${k.nome}.`, 'Tirar contato'))) return; try { await S.api.rpc('g9_contato_tirar', { p_id: k.id }); j.fecha(); await lerContatos(); desenhar(true); toast('Contato tirado'); } catch (e) { toast(e.message, 'erro'); } };
}

// ================================================================ 6 · acordo de dívida
const AC = new Map();
const lerAcordo = (cid) => { const x = AC.get(cid); if (x && Date.now() - x.em < 20000) return; const n = { em: Date.now(), d: x?.d }; AC.set(cid, n); S.api.rpc('g9_acordos', { p_cliente: cid }).then((d) => { n.d = d; document.querySelectorAll(`[data-g9ac="${cid}"]`).forEach((el) => { el.innerHTML = htmlAcordo(cid, d); el.hidden = !el.innerHTML; }); }).catch(() => {}); };
export function blocoAcordo(c) {
  if (!NAVEGA || !tem('financeiro') || !pode('financeiro')) return ''; lerAcordo(c.id); const d = AC.get(c.id)?.d, h = d ? htmlAcordo(c.id, d) : ''; return `<section class="bloco g9-ac" data-g9ac="${c.id}" ${h ? '' : 'hidden'}>${h}</section>`;
}
function htmlAcordo(cid, d) {
  d.acordos.forEach((a) => { a.fatias ||= []; }); // acordo desfeito não tem parcelas
  const H = hoje(), venc = d.contas.filter((x) => x.vencimento < H), g = S.ctx.grava; if (!venc.length && !d.acordos.length) return '';
  return `<h2>Acordo de dívida</h2>${d.acordos.map((a) => { const falta = r2(a.fatias.reduce((s, f) => s + Number(f.aberto), 0)); return `<div class="g9-acordo"><p><b>${brl(a.total)} em ${plural(a.parcelas, 'parcela', 'parcelas')}</b>${a.desfeito_em ? ' <span class="etq">Desfeito</span>' : falta > 0 ? '' : ' <span class="etq sit-pronto">Quitado</span>'}<small>Feito em ${dataBR(a.criado)} por ${esc(a.quem || 'alguém da equipe')}${a.desfeito_em ? `, desfeito em ${dataBR(a.desfeito_em)} por ${esc(a.desfeito_por || 'alguém da equipe')}` : ''}</small></p>
    ${a.fatias.length ? `<ul class="curta">${a.fatias.map((f) => `<li><span>${f.n} de ${a.parcelas}: ${brl(f.valor)}<small class="${Number(f.aberto) > 0 && f.vencimento < H ? 'tarde' : ''}">${f.devolvido ? 'teve pagamento devolvido' : Number(f.aberto) > 0 ? `vence ${dataBR(f.vencimento)}${Number(f.aberto) < Number(f.valor) ? `, falta ${brl(f.aberto)}` : ''}` : `paga em ${dataBR(f.pago_em)}`}</small></span>${Number(f.aberto) > 0 && g ? `<button class="bt bt-mini" data-g9recebe="${a.id}" data-c="${cid}" data-n="${f.n}" data-v="${f.aberto}">Recebi</button>` : ''}</li>`).join('')}</ul>` : ''}
    <details><summary>Contas que entraram (${a.originais.length})</summary><ul class="curta">${a.originais.map((o) => `<li><span>${o.pedido_id ? `<a href="#/pedido/${o.pedido_id}">${esc(o.descricao)}</a>` : esc(o.descricao)}<small>vencia em ${dataBR(o.vencimento)}</small></span><span>${brl(o.valor)}</span></li>`).join('')}</ul>${a.obs ? `<p class="quebra">${esc(a.obs)}</p>` : ''}</details>
    ${!a.desfeito_em && falta > 0 && g ? `<div class="g9-bts"><button class="link" data-g9acmsg="${a.id}" data-c="${cid}">Mandar no WhatsApp</button><button class="link perigo" data-g9desfaz="${a.id}" data-c="${cid}">Desfazer acordo</button></div>` : ''}</div>`; }).join('')}
    ${venc.length && g ? `<p>${plural(venc.length, 'conta vencida', 'contas vencidas')}, ${brl(venc.reduce((s, x) => s + Number(x.valor), 0))}.</p><button class="bt bt-cheio" data-g9acordo="${cid}">Juntar e parcelar</button>` : ''}`;
}
const depoisAcordo = async (cid, msg) => { AC.delete(cid); await feito(msg, 'lancamentos', 'pedidos'); };
function fazerAcordo(cid) {
  const d = AC.get(cid).d, H = hoje(); let ps = null;
  janela({ titulo: 'Acordo de dívida', botao: 'Fazer acordo', corpo: `<fieldset class="g9-contas"><legend>Contas que entram</legend>${d.contas.map((x) => `<label class="caixinha"><input type="checkbox" data-conta="${x.id}" ${x.boleto ? 'disabled' : x.vencimento < H ? 'checked' : ''}><span>${esc(x.descricao)}, ${brl(x.valor)}<small>${x.boleto ? 'tem boleto: cancele o boleto antes' : `${x.vencimento < H ? 'venceu' : 'vence'} em ${dataBR(x.vencimento)}`}</small></span></label>`).join('')}</fieldset>
    <div class="g9-tres"><label>Entrada hoje<input name="ent" inputmode="decimal" placeholder="Sem entrada"></label><label>Parcelas<input name="n" type="number" min="1" max="36" required value="3"></label><label>Primeira em<input type="date" name="pri" required min="${H}" value="${maisDias(H, 30)}"></label></div><div class="g9-previa" aria-live="polite"></div><label>Combinado<input name="obs" maxlength="300" placeholder="Se quiser"></label><p class="dica">O total não muda, sem juros nem desconto. Cada parcela continua ligada ao pedido de onde veio. A entrada fica como primeira parcela: toque em “Recebi” quando o dinheiro entrar.</p>`,
  aoAbrir(w) { const f = w.querySelector('form'), pv = w.querySelector('.g9-previa'), faz = () => { const tot = r2(d.contas.filter((x) => w.querySelector(`[data-conta="${x.id}"]`).checked).reduce((s, x) => s + Number(x.valor), 0)); ps = tot > 0 ? parcelar(tot, f.n.value, f.pri.value, num(f.ent.value), H) : null; pv.innerHTML = ps ? `<b>Total ${brl(tot)}</b><ul class="curta">${ps.map((p, i) => `<li><span>${i + 1} de ${ps.length}<small>${dataBR(p.vencimento)}</small></span><span>${brl(p.valor)}</span></li>`).join('')}</ul>` : `<p class="tarde">${tot > 0 ? 'Confira a entrada, as parcelas e a primeira data.' : 'Marque pelo menos uma conta.'}</p>`; }; f.addEventListener('input', faz); faz(); },
  async envia(f, form) { if (!ps) throw new Error('Confira as contas e as parcelas.'); await S.api.rpc('g9_acordo_fazer', { p_cliente: cid, p: { contas: [...form.querySelectorAll('[data-conta]:checked')].map((x) => x.dataset.conta), parcelas: ps, obs: f.obs } }); await depoisAcordo(cid, 'Acordo feito. As parcelas já estão em Contas a receber.'); } });
}
function receberParcela(b) {
  janela({ titulo: `Recebi a parcela ${b.n}`, botao: 'Confirmar recebimento', corpo: `<p>${brl(b.v)}</p><label>Como pagou<select name="forma">${Object.entries(FORMAS).map(([k, n]) => `<option value="${k}" ${k === 'pix' ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`, async envia(d) { await S.api.rpc('g9_acordo_receber', { p_acordo: b.g9recebe, p_parcela: Number(b.n), p_forma: d.forma }); await depoisAcordo(b.c, 'Parcela recebida'); } });
}
function mandarAcordo(b) {
  const a = AC.get(b.c).d.acordos.find((x) => x.id === b.g9acmsg), k = contatoPara(S.contatos, por('clientes', b.c), 'paga'); if (!k.telefone) throw new Error('Cadastre o WhatsApp de quem paga primeiro.');
  zap(k.telefone, `Olá, ${ordem1(k.nome)}! Aqui é da ${S.cfg.nome}. O nosso acordo de ${brl(a.total)} ficou assim:\n${a.fatias.map((f) => `${f.n} de ${a.parcelas}: ${brl(f.valor)}, ${Number(f.aberto) > 0 ? `vence ${dataBR(f.vencimento)}` : 'paga'}`).join('\n')}`);
}

// ================================================================ 7 · linha do tempo do atendimento
export const blocoLinha = (P) => (P?.id ? `<details class="g9-linha" data-g9linha="${P.id}"><summary>Ver quem mudou o quê</summary><div><p class="nada">Buscando…</p></div></details>` : '');
async function abrirLinha(el) {
  const cx = el.lastElementChild; try { const l = await S.api.rpc('g9_linha', { p_pedido: el.dataset.g9linha }), h = l.map((e) => ({ e, f: frases(e) })).filter((x) => x.f.length).reverse();
    cx.innerHTML = h.length ? `<ol class="g9-tempo">${h.map(({ e, f }) => `<li><small>${dataBR(e.em)} às ${horaBR(e.em)}, ${esc(e.quem || (e.resposta ? 'cliente, pelo link' : 'sistema'))}</small>${f.map((t) => `<span>${esc(t)}</span>`).join('')}</li>`).join('')}</ol>` : '<p class="nada">Nada mudou ainda.</p>'; } catch (e) { cx.innerHTML = `<p class="tarde">${esc(amigavel(e))}</p>`; }
}

// ================================================================ 8 · comissão só depois da garantia
export const opcaoGarantia = () => (pode('gestao') && pode('financeiro') && S.ctx.grava ? `<section class="bloco"><h2>Quando liberar</h2><label class="caixinha"><input type="checkbox" data-g9gar ${S.cfg.g9_comissao_garantia ? 'checked' : ''}><span>Só depois da garantia<small>A comissão espera a garantia do serviço acabar. O que já foi pago não muda.</small></span></label></section>` : '');

// ================================================================ cliques, que valem em qualquer tela
if (NAVEGA) {
  document.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-g9cuida],[data-g9tiracuida],[data-g9zap],[data-g9cont],[data-g9acordo],[data-g9recebe],[data-g9acmsg],[data-g9desfaz]'); if (!b) return; const x = b.dataset; e.preventDefault();
    try {
      if (x.g9cuida) anotarCuidado(x.g9cuida); else if (x.g9cont !== undefined) editarContato(x.c, x.g9cont); else if (x.g9acordo) fazerAcordo(x.g9acordo); else if (x.g9recebe) receberParcela(x); else if (x.g9acmsg) mandarAcordo(x);
      else if (x.g9zap) { const k = S.contatos.find((y) => y.id === x.g9zap); zap(k.telefone, `Olá, ${ordem1(k.nome)}! Aqui é da ${S.cfg.nome}.`); }
      else if (x.g9tiracuida) { if (await confirma('Tirar este registro?', 'Ele sai do histórico e do aviso do carro.', 'Tirar registro')) { await S.api.rpc('g9_cuidado_cancelar', { p_id: x.g9tiracuida }); await lerCarros(); toast('Registro tirado'); } }
      else if (x.g9desfaz) { if (await confirma('Desfazer o acordo?', 'O que já foi pago continua pago. O que falta volta para as contas originais, com o vencimento de antes.', 'Desfazer acordo')) { await S.api.rpc('g9_acordo_desfazer', { p_acordo: x.g9desfaz }); await depoisAcordo(x.c, 'Acordo desfeito'); } }
    } catch (er) { toast(er.message, 'erro'); }
  });
  document.addEventListener('change', async (e) => {
    const t = e.target, p = t.matches?.('[data-g9rua]') ? { rua: t.value } : t.matches?.('[data-g9gar]') ? { comissao_garantia: t.checked } : null; if (!p) return; t.disabled = true;
    try { await S.api.rpc('g9_config', { p_espaco: S.espaco, p }); if (p.rua) S.cfg.g9_rua = p.rua; else S.cfg.g9_comissao_garantia = p.comissao_garantia; toast(p.rua ? (p.rua === 'essencial' ? 'O técnico vê só o essencial' : 'O técnico vê a ficha completa') : 'Opção salva'); desenhar(!!p.rua); } catch (er) { toast(er.message, 'erro'); desenhar(true); }
  });
  document.addEventListener('toggle', (e) => { if (e.target.matches?.('[data-g9linha]') && e.target.open) abrirLinha(e.target); }, true);
  if (typeof MutationObserver !== 'undefined') { const liga = () => { new MutationObserver(poeBotao).observe(document.body, { childList: true }); poeBotao(); }; if (document.body) liga(); else document.addEventListener('DOMContentLoaded', liga); }
}

export const rotas = {}, menu = [], financeiro = { rotas: {}, menu: [] }, estoque = { rotas: {}, menu: [] }, admin = { rotas: {}, menu: [] };

// dados de exemplo
export async function demo(api, { ESPACO, id, qtos, db }) {
  const H = hoje(), dono = id(9, 0);
  const como = async (uid, sql, a = []) => { await db.query("select set_config('app.uid', $1, false)", [uid]); try { return (await db.query(sql, a)).rows; } finally { await db.query("select set_config('app.uid', '', false)"); } };
  const parte = async (nome, f) => { try { await f(); } catch (e) { console.warn('Exemplo geral 9, %s:', nome, e.message); } };
  const rm = new URLSearchParams(globalThis.location?.search || '').get('ramo') || (await db.query('select ramo from ans_perfil where espaco = $1', [ESPACO])).rows[0]?.ramo || '';
  const rua = ['refrigeracao', 'assistencia', 'dedetizacao', 'solar', 'manutencao', ''].includes(rm);
  if (rua) await parte('carro', async () => {
    const [v] = (await db.query("select id from ans_veiculos where espaco = $1 and ativo order by criado limit 1", [ESPACO])).rows; if (!v) return;
    for (const p of [{ tipo: 'oleo', feito_em: maisDias(H, -120), km: 39600, custo: 280, prox_km: 49600, nota: 'Óleo 5W30 e filtro' }, { tipo: 'pneus', feito_em: maisDias(H, -200), km: 36200, custo: 1180, prox_km: 76000 }, { tipo: 'licenciamento', prox_dia: maisDias(H, 19) }, { tipo: 'seguro', feito_em: maisDias(H, -90), custo: 1890, prox_dia: maisDias(H, 275) }])
      await como(dono, 'select ans_g9_cuidado_salvar($1, $2::jsonb)', [ESPACO, JSON.stringify({ veiculo_id: v.id, ...p })]);
  });
  if (rua && rm !== 'dedetizacao') await parte('material', async () => {
    const [s] = (await db.query("select i.id from ans_itens i where i.espaco = $1 and i.tipo = 'servico' and i.ativo order by (i.nome ilike $2) desc, (select count(*) from ans_pedido_itens x join ans_pedidos p on p.id = x.pedido_id and p.etapa in ('fila','fazendo') where x.item_id = i.id) desc, i.nome limit 1", [ESPACO, rm === 'assistencia' ? 'troca de tela' : 'instala%'])).rows;
    const ps = (await db.query("select i.id from ans_itens i where i.espaco = $1 and i.tipo = 'produto' and i.ativo and not exists (select 1 from ans_grades g where g.item_id = i.id) and ($2 = '' or i.nome ilike $2) order by (select count(*) from ans_pedido_itens x join ans_pedidos p on p.id = x.pedido_id and p.tipo = 'servico' where x.item_id = i.id) desc, i.preco limit $3::int", [ESPACO, rm === 'assistencia' ? 'película%' : '', rm === 'assistencia' ? 1 : 2])).rows;
    if (s && ps.length) await como(dono, 'select ans_g9_material_salvar($1, $2::jsonb)', [s.id, JSON.stringify({ itens: ps.map((x, i) => ({ item_id: x.id, qtd: i + 1 })) })]);
  });
  const dev = (await db.query("select l.cliente_id id, count(*)::int n from ans_lancamentos l where l.espaco = $1 and l.tipo = 'entrada' and l.pago_em is null and l.cliente_id is not null and l.vencimento < current_date and not exists (select 1 from ans_boletos b where b.lancamento_id = l.id) group by 1 order by 2 desc, 1", [ESPACO])).rows;
  await parte('contatos', async () => {
    const cs = (await db.query("select id from ans_clientes where espaco = $1 and ativo order by (id = $2) desc, (documento like '%/%') desc nulls last, criado limit 2", [ESPACO, dev[0]?.id || null])).rows;
    const g = [['Renata Prado', '(11) 90000-1101', ['paga']], ['Wagner Lima', '(11) 90000-1102', ['acompanha', 'assina']]];
    for (const c of cs) for (const [nome, telefone, papeis] of g) await como(dono, 'select ans_g9_contato_salvar($1, $2::jsonb)', [c.id, JSON.stringify({ nome, telefone, papeis })]);
  });
  if (qtos > 3 && dev[1]) await parte('acordo', async () => { // o primeiro devedor continua com a dívida aberta, para experimentar
    const ls = (await db.query("select id, valor from ans_lancamentos l where cliente_id = $1 and tipo = 'entrada' and pago_em is null and vencimento < current_date and not exists (select 1 from ans_boletos b where b.lancamento_id = l.id)", [dev[1].id])).rows, t = ls.reduce((s, x) => s + Number(x.valor), 0);
    await como(dono, 'select ans_g9_acordo_fazer($1, $2::jsonb)', [dev[1].id, JSON.stringify({ contas: ls.map((x) => x.id), parcelas: parcelar(t, 3, somaMes(H, 1), 0, H), obs: 'Combinado por telefone' })]);
  });
}
