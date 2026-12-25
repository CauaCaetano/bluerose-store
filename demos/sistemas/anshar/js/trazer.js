// Começar sem digitar tudo: cadastra os produtos pela nota do fornecedor (XML) e traz a lista de quem deve do caderno.
import { separar, clienteDo } from './prova-regras.js';
import { paraLevar } from './caderno-regras.js';
import { esc, $, ico, brl, num, plural, qtdBR, janela, novoId, hoje, dataBR } from './util.js';
import { S, tem, pode, carregar, lerResumo } from './ponte.js';
import { feito, desenhar, ir } from './app.js';
import { produtosDaNota, porUnidade, achaCliente } from './trazer-regras.js';

export function trazerNota() {
  if (!pode('estoque')) throw new Error('O seu cargo não permite cadastrar produtos.'); let nf = null; const est = tem('estoque');
  const novos = () => nf.linhas.filter((l) => !l.ja);
  const pinta = (d) => { const r = $('[data-r]', d), n = novos(), ja = nf.linhas.length - n.length;
    r.innerHTML = `<p><b>${esc(nf.fornecedor || 'Fornecedor')}</b>${nf.numero ? `, nota ${esc(nf.numero)}` : ''}${nf.data ? `, de ${dataBR(nf.data)}` : ''}: ${plural(n.length, 'produto novo', 'produtos novos')}${ja ? `. ${plural(ja, 'já existe e fica', 'já existem e ficam')} de fora` : ''}.</p>
      ${n.length ? `<label>Quanto pôr em cima do custo, em %<input name="sobre" inputmode="decimal" placeholder="Ex.: 60. Deixe em branco para pôr o preço depois"></label>${est ? '<label class="tz-m"><input type="checkbox" name="entra" checked> Já pôr no estoque as quantidades da nota</label>' : ''}
      <ul class="tz-l">${n.map((l, k) => `<li><label class="tz-m"><input type="checkbox" name="u${k}" checked> <b>${esc(l.nome)}</b></label><div class="tz-c"><label>Vêm em cada ${esc(l.unidade)}<input name="f${k}" inputmode="numeric" value="${l.caixa ? '' : 1}" ${l.caixa ? 'placeholder="quantos?"' : ''}></label><label>Preço de venda<input name="p${k}" inputmode="decimal"></label></div><small data-c="${k}"></small></li>`).join('')}</ul>` : ''}`;
    const conta = (tudo) => { const s = num($('[name=sobre]', d)?.value); n.forEach((l, k) => { const x = porUnidade(l, num($(`[name=f${k}]`, d).value) || 1, s), p = $(`[name=p${k}]`, d); if ((tudo || !p.dataset.meu) && !p.dataset.meu) p.value = x.preco ? x.preco.toFixed(2).replace('.', ',') : ''; $(`[data-c="${k}"]`, d).textContent = `Custo ${brl(x.custo)} cada, ${qtdBR(x.qtd)} ${x.unidade} na nota${l.caixa && !$(`[name=f${k}]`, d).value ? `. Diga quantos vêm em cada ${l.unidade}` : ''}`; }); };
    r.oninput = (e) => { if (/^p\d+$/.test(e.target.name)) { e.target.dataset.meu = '1'; return; } conta(); }; if (n.length) conta(); $('[type=submit]', d).hidden = !n.length; };
  janela({ titulo: 'Trazer produtos da nota do fornecedor', botao: 'Cadastrar os produtos', largo: true,
    corpo: `<p>Escolha o arquivo XML da nota de compra. Entram o nome, o código e o custo de cada produto, com frete e imposto da nota divididos. Você confere antes.</p><p class="dica">O XML vem no e-mail do fornecedor, junto com o PDF da nota. Se não achar, peça a ele ou ao contador.</p><label class="bt">${ico('chegou')}Escolher o arquivo XML<input type="file" accept=".xml,text/xml,application/xml" data-x class="so-leitor"></label><p class="deve" data-e role="alert" hidden></p><div data-r></div>`,
    aoAbrir(d) { $('[type=submit]', d).hidden = true; $('[data-x]', d).onchange = async (e) => { const a = e.target.files[0], er = $('[data-e]', d); if (!a) return; er.hidden = true; try { if (a.size > 5e6) throw new Error('Arquivo grande demais para uma nota.'); nf = produtosDaNota(await a.text(), S.D.itens); pinta(d); } catch (x) { nf = null; $('[data-r]', d).innerHTML = ''; $('[type=submit]', d).hidden = true; er.textContent = x.message; er.hidden = false; } }; },
    async envia(d) {
      if (!nf) throw new Error('Escolha o arquivo da nota.');
      const l = novos().map((x, k) => ({ x, k })).filter(({ k }) => d['u' + k]); if (!l.length) throw new Error('Marque pelo menos um produto.');
      const sem = l.find(({ x, k }) => x.caixa && !(num(d['f' + k]) >= 1)); if (sem) throw new Error(`Diga quantos vêm em cada ${sem.x.unidade} de ${sem.x.nome}.`);
      const g = l.map(({ x, k }) => ({ id: novoId(), nome: x.nome, codigo: x.codigo, ...porUnidade(x, num(d['f' + k]) || 1), preco: Math.max(0, num(d['p' + k])) }));
      for (let i = 0; i < g.length; i += 300) await S.api.inserir('itens', g.slice(i, i + 300).map(({ id, nome, codigo, unidade, custo, preco }) => ({ id, nome, codigo, unidade, custo, preco, tipo: 'produto', fornecedor: nf.fornecedor })));
      let aviso = ''; if (est && d.entra) try { for (let i = 0; i < g.length; i += 300) await S.api.rpc('entrada', { p_espaco: S.espaco, p: { tipo: 'compra', unidade_id: S.unidade, fornecedor: nf.fornecedor, motivo: nf.numero ? `Nota ${nf.numero}` : null, itens: g.slice(i, i + 300).map((x) => ({ item_id: x.id, qtd: x.qtd, custo: x.custo })) } }); } catch (x) { aviso = `. O estoque não entrou: ${x.message}`; }
      await carregar('itens', 'saldos'); ir('#/itens'); await feito(plural(g.length, 'produto cadastrado', 'produtos cadastrados') + aviso, 'itens');
    } });
}

// lista colada na página de venda, guardada só neste aparelho por até 14 dias
// (a primeira conta que abre fica dona dela: outra pessoa que entrar neste aparelho não vê; some ao sair da conta)
export const listaGuardada = () => { try { const x = JSON.parse(localStorage.getItem('anshar-lista') || 'null'); if (!x) return ''; if (!(Date.now() - x.em < 12096e5) || typeof x.texto !== 'string') { largaLista(); return ''; }
  if (!S.demo && S.ctx?.eu) { if (x.dono && x.dono !== S.ctx.eu) { largaLista(); return ''; } if (!x.dono) localStorage.setItem('anshar-lista', JSON.stringify({ ...x, dono: S.ctx.eu })); } return x.texto.slice(0, 20000); } catch { return ''; } };
export const largaLista = () => { try { localStorage.removeItem('anshar-lista'); } catch { /* ok */ } };
// vendas e gastos do caderno sem conta (/anshar-caderno): mesma regra de dono da lista
const marcaLevados = (ids) => { try { const c = JSON.parse(localStorage.getItem('anshar-caderno') || '[]'), s = new Set(ids); if (s.size && c.length) localStorage.setItem('anshar-caderno', JSON.stringify(c.map((x) => (s.has(x.id) ? { ...x, ok: 1 } : x)))); } catch { /* ok */ } };
export const largaMov = () => { try { localStorage.removeItem('anshar-mov'); } catch { /* ok */ } };
export const movGuardado = () => { try { const x = JSON.parse(localStorage.getItem('anshar-mov') || 'null'); if (!x) return []; if (!(Date.now() - x.em < 12096e5) || !Array.isArray(x.mov) || (S.ctx?.eu && x.dono && x.dono !== S.ctx.eu)) { largaMov(); return []; }
  if (!S.demo && S.ctx?.eu && !x.dono) localStorage.setItem('anshar-mov', JSON.stringify({ ...x, dono: S.ctx.eu })); return x.mov.filter((m) => m && m.valor > 0 && m.valor < 1e6 && /^\d{4}-\d\d-\d\d$/.test(m.dia)); } catch { return []; } };
export function trazerMov() {
  const p = paraLevar(movGuardado(), hoje()), tv = p.dias.reduce((a, x) => a + x.valor, 0), tg = p.gastos.reduce((a, x) => a + x.valor, 0);
  // o que já entrou sai da lista guardada na hora: se a internet cair no meio, tentar de novo não lança em dobro
  const tirar = (fora) => { const x = JSON.parse(localStorage.getItem('anshar-mov') || 'null'); if (!x) return; const saem = x.mov.filter(fora), ficam = x.mov.filter((m) => !fora(m)); marcaLevados(saem.map((m) => m.id)); if (ficam.length) localStorage.setItem('anshar-mov', JSON.stringify({ ...x, mov: ficam })); else largaMov(); };
  janela({ titulo: 'Trazer as vendas e os gastos do caderno', botao: 'Trazer para cá', corpo: `<ul class="tz-l">${p.dias.map((x) => `<li class="tz-p"><span><b>Vendas de ${dataBR(x.dia)}</b></span><span>${brl(x.valor)}</span></li>`).join('')}${p.gastos.map((x) => `<li class="tz-p"><span><b>${esc(x.texto)}</b><small>gasto de ${dataBR(x.dia)}</small></span><span class="deve">${brl(x.valor)}</span></li>`).join('')}</ul><p><b>Entrou ${brl(tv)}, saiu ${brl(tg)}</b></p><p class="dica">As vendas entram como total de cada dia. Os gastos entram com a data de hoje, com o dia escrito ao lado.${p.velhos ? ` ${plural(p.velhos, 'anotação', 'anotações')} de mais de um mês ${p.velhos > 1 ? 'ficam' : 'fica'} só no caderno.` : ''}</p>`,
    async envia() {
      const nao = []; for (const x of p.dias) { const m = movGuardado().find((y) => y.t === 'venda' && y.dia === x.dia); if (!m) continue; // o id da primeira venda do dia é a referência: repetir não duplica
        try { if (x.dia === hoje()) await S.api.rpc('vender', { p_espaco: S.espaco, p: { ref: m.id, unidade_id: S.unidade, titulo: 'Total do dia', cliente_id: null, desconto: 0, responsavel: S.ctx.eu, itens: [{ item_id: null, descricao: 'Vendas do caderno', qtd: 1, preco: x.valor }] }, p_pagamentos: [{ valor: x.valor, forma: 'outro' }] });
          else await S.api.rpc('lancar_dias', { p_espaco: S.espaco, p: { unidade_id: S.unidade, dias: [{ dia: x.dia, valor: x.valor, ref: m.id }] } }); } catch (e) { if (/já tem venda|já foi fechado/.test(e.message)) { nao.push(dataBR(x.dia)); continue; } throw e; }
        tirar((y) => y.t === 'venda' && y.dia === x.dia); }
      for (const g of p.gastos) { if (!movGuardado().some((y) => y.id === g.id)) continue; await S.api.rpc('lancar', { p_espaco: S.espaco, p: { tipo: 'saida', descricao: String(g.texto || 'Gasto').slice(0, 120) + (g.dia === hoje() ? '' : ` (${dataBR(g.dia)})`), categoria: g.categoria || 'Outros', valor: g.valor, pago: true, forma: 'pix', unidade_id: S.unidade } }); tirar((y) => y.id === g.id); }
      largaMov(); await Promise.all([carregar('pedidos', 'saldos', 'lancamentos'), lerResumo()]); ir('#/dinheiro'); await feito(nao.length ? `Trouxe o caderno. ${nao.join(', ')} ficou de fora porque já tinha venda lançada ou caixa fechado` : 'Vendas e gastos do caderno lançados'); desenhar(true);
    } });
}
const ler = (t) => separar(t, hoje()).map((x) => (x.tipo === 'deve' ? x : x.tipo === 'prazo' ? { ...x, erro: Date.parse(hoje()) - Date.parse(x.data) > 60 * 864e5 ? 'a data passou de 60 dias' : null } : { linha: x.linha, erro: x.erro }));
export function trazerFiado(b) {
  const pronta = b?.dataset?.pronta ? listaGuardada() : '';
  if (!pode('vender')) throw new Error('O seu cargo não permite lançar fiado.'); const refs = new Map(); let l = [];
  janela({ titulo: 'Trazer do caderno quem te deve', botao: 'Lançar a lista', largo: true,
    corpo: `<p>Escreva ou cole uma pessoa por linha: nome, telefone se tiver, e quanto deve. Serviço para entregar também serve: o serviço e a data.</p><label>Quem te deve<textarea name="t" rows="7" required autofocus placeholder="Maria Souza 16 99999-0000 120,00&#10;João da padaria 85 vence 10/01">${esc(pronta)}</textarea></label><div data-r aria-live="polite"></div><p class="dica">Cada linha vira o cliente e uma conta a receber. Se tiver data na linha, ela vira o vencimento; se não, fica a data de hoje. No resultado do mês, o total aparece como venda de hoje, sem custo.</p>`,
    aoAbrir(d) { const cp = $('textarea', d); cp.oninput = () => { l = ler(cp.value); const bom = l.filter((x) => !x.erro && x.tipo === 'deve'), sv = l.filter((x) => !x.erro && x.tipo === 'prazo'), ruim = l.filter((x) => x.erro);
      $('[data-r]', d).innerHTML = l.length ? `${bom.length ? `<p><b>${plural(bom.length, 'pessoa', 'pessoas')}, ${brl(bom.reduce((a, x) => a + x.valor, 0))}</b></p>` : ''}<ul class="tz-l">${bom.map((x) => `<li class="tz-p"><span><b>${esc(x.nome)}</b><small>${esc([x.telefone, x.data && `vence ${x.data.split('-').reverse().join('/')}`, achaCliente(x, S.D.clientes) && 'já é cliente'].filter(Boolean).join(', '))}</small></span><span class="deve">${brl(x.valor)}</span></li>`).join('')}</ul>${sv.length ? `<p><b>${plural(sv.length, 'serviço com prazo', 'serviços com prazo')}</b></p><ul class="tz-l">${sv.map((x) => `<li class="tz-p"><span><b>${esc(x.nome)}</b><small>${esc(clienteDo(x.nome))}</small></span><span${x.data < hoje() ? ' class="deve"' : ''}>${dataBR(x.data)}</span></li>`).join('')}</ul>` : ''}${ruim.length ? `<p class="deve">Não entendi: ${ruim.map((x) => `“${esc(x.linha.slice(0, 40))}” (${x.erro})`).join('; ')}</p>` : ''}` : ''; }; if (pronta) cp.oninput(); },
    async envia(d) {
      l = ler(d.t); const ruim = l.find((x) => x.erro); if (!l.length) throw new Error('Escreva pelo menos uma linha.'); if (ruim) throw new Error(`Confira “${ruim.linha.slice(0, 60)}”: ${ruim.erro}.`);
      for (const [n, x] of l.entries()) {
        if (x.tipo === 'prazo') { const k = `${n}|${x.linha}`; if (!refs.has(k)) refs.set(k, novoId()); await S.api.rpc('g9_rapido', { p_espaco: S.espaco, p: { ref: refs.get(k), cliente_id: null, nome: clienteDo(x.nome), telefone: '', item_id: null, texto: x.nome, dia: x.data, hora: '', responsavel: null, unidade_id: S.unidade } }); continue; }
        let c = achaCliente(x, S.D.clientes); if (!c) { [c] = await S.api.inserir('clientes', { nome: x.nome, telefone: x.telefone }); S.D.clientes.push(c); }
        const k = `${n}|${x.linha}`; if (!refs.has(k)) refs.set(k, novoId()); // se a internet cair no meio, repetir não lança em dobro
        await S.api.rpc('vender', { p_espaco: S.espaco, p: { ref: refs.get(k), unidade_id: S.unidade, titulo: 'Fiado do caderno', cliente_id: c.id, desconto: 0, responsavel: S.ctx.eu, itens: [{ item_id: null, descricao: 'Fiado do caderno', qtd: 1, preco: x.valor }] }, p_pagamentos: [{ valor: x.valor, forma: 'prazo', vencimento: x.data || hoje() }] });
      }
      if (pronta) { try { marcaLevados(JSON.parse(localStorage.getItem('anshar-lista') || '{}').ids || []); } catch { /* ok */ } largaLista(); } await Promise.all([carregar('clientes', 'pedidos', 'saldos', 'lancamentos'), lerResumo()]); const nd = l.filter((x) => x.tipo === 'deve').length, ns = l.length - nd; ir(nd ? '#/clientes?f=devendo' : '#/hoje'); await feito([nd && `${plural(nd, 'pessoa lançada', 'pessoas lançadas')}. Abra o nome para cobrar no WhatsApp`, ns && `${plural(ns, 'serviço lançado', 'serviços lançados')} na tela Hoje`].filter(Boolean).join('. '), 'clientes'); desenhar(true);
    } });
}
export const blocoTrazer = () => `<section class="bloco-p largo-t"><h2>Começar sem digitar tudo</h2><p>Os produtos entram pela nota do fornecedor, e o fiado entra colando a lista do caderno.</p><div class="cab-dir" style="justify-content:flex-start">${pode('estoque') ? `<button class="bt" data-a="notaXml">${ico('chegou')}Produtos pela nota (XML)</button>` : ''}${pode('vender') ? `<button class="bt" data-a="caderno">${ico('contas')}Lista de quem me deve</button>` : ''}</div></section>`;
export const acoesTrazer = { notaXml: trazerNota, caderno: trazerFiado, trazMov: trazerMov, largaMov() { largaMov(); desenhar(true); } };
