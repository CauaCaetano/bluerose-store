// Vendas pelas notas: a empresa que já emite nota em outro sistema solta aqui o arquivo das notas e as vendas entram sozinhas, com cliente, produto e pagamento.
import { lerNotaVenda, juntaNotas, vendaDaNota, produtosNovos } from './notas-venda-regras.js'; import { abreZip, textoXML } from './importar-ler.js';
import { esc, $, ico, brl, num, plural, janela, novoId, hoje, dataBR } from './util.js';
import { S, tem, pode, carregar, lerResumo } from './ponte.js'; import { feito, desenhar, ir } from './app.js';
const MAX = 2000, soma = (l) => l.reduce((a, x) => a + x.total, 0);
export const podeNotas = () => S.ctx?.grava && pode('gestao') && pode('vender') && pode('receber') && pode('financeiro');

export async function textosDe(arqs) {
  const lidas = []; let n = 0;
  const um = (t) => { if (++n > MAX) throw new Error(`São mais de ${MAX} arquivos. Traga uma parte de cada vez.`); lidas.push(t); };
  for (const a of arqs) {
    if (a.size > 60e6) throw new Error('O arquivo passa de 60 MB. Traga um mês de cada vez.');
    const b = new Uint8Array(await a.arrayBuffer());
    if (/\.(rar|7z)$/i.test(a.name)) throw new Error('Esse arquivo está em .rar ou .7z. Abra no computador e escolha os arquivos .xml de dentro, ou peça em .zip.');
    if (b[0] === 0x50 && b[1] === 0x4b) { const z = await abreZip(b, 'Não consegui abrir esse .zip.'); for (const [nome, x] of Object.entries(z.arqs)) if (/\.xml$/i.test(nome) && !/(^|\/)(\.|__MACOSX)/.test(nome)) { if (x.cheio > 5e6) throw new Error('Tem um arquivo grande demais aí dentro. Escolha só as notas.'); um(await z.ler(nome, 5e6)); } }
    else if (/\.xml$/i.test(a.name)) um(textoXML(b));
  }
  if (!lidas.length) throw new Error('Não achei nenhuma nota aí dentro. Os arquivos das notas terminam em .xml.');
  return lidas;
}
// grava as vendas das notas, de 25 em 25; devolve quantas entraram e por que as outras ficaram
export async function lancarNotas(l, { novos, pagas, baixa, unidade = S.unidade }, passo = () => {}) {
  if (novos && pode('estoque')) { const g = produtosNovos(l, S.D.itens); for (let i = 0; i < g.length; i += 300) S.D.itens.push(...await S.api.inserir('itens', g.slice(i, i + 300).map((x) => ({ id: novoId(), ...x, custo: 0, tipo: 'produto' })))); }
  const v = l.map((x) => vendaDaNota(x, S.D.itens, hoje(), !!pagas)); let ok = 0; const fora = [];
  for (let i = 0; i < v.length; i += 25) { const x = await S.api.rpc('vendas_notas', { p_espaco: S.espaco, p: { unidade_id: unidade, baixa: !!baixa, notas: v.slice(i, i + 25) } }); ok += x.ok; fora.push(...x.fora); passo(Math.min(i + 25, v.length), v.length); }
  return { ok, fora };
}
export const trazerVendas = () => janelaVendas();
// pronto: notas já lidas de uma pasta; depois: guarda a escolha para as próximas entrarem sozinhas
export function janelaVendas({ pronto, pasta, depois } = {}) {
  if (!podeNotas()) throw new Error('Só o dono, o administrador ou o gerente traz as vendas.'); let r = null, ja = new Set(); const est = tem('estoque');
  const boas = (d) => { const e = $('[name=em]', d)?.value || r.emissores[0]?.doc; return r.boas.filter((x) => x.emissor === e && !ja.has(x.chave)); };
  const pinta = (d) => { const e = r.emissores, l = boas(d), nv = pode('estoque') ? produtosNovos(l, S.D.itens) : [], velhas = r.boas.length - r.boas.filter((x) => !ja.has(x.chave)).length, prazo = l.flatMap((x) => x.pg.filter((g) => g.venc)), venc = prazo.filter((g) => g.venc < hoje()), marcado = (k, p) => { const c = $(`[name=${k}]`, d); return (c ? c.checked : p) ? 'checked' : ''; };
    const m = { b: marcado('baixa', false), n: marcado('novos', true), v: marcado('pagas', true) };
    $('[data-r]', d).innerHTML = `${e.length > 1 ? `<label>Qual destas é a sua empresa?<select name="em">${e.map((x) => `<option value="${esc(x.doc)}"${x.doc === ($('[name=em]', d)?.value || e[0].doc) ? ' selected' : ''}>${esc(x.nome || x.doc)} (${plural(x.n, 'nota', 'notas')})</option>`).join('')}</select></label>` : ''}
      ${l.length ? `<p><b>${plural(l.length, 'venda', 'vendas')}, ${brl(soma(l))}</b><br>de ${dataBR(l[0].dia)} a ${dataBR(l.at(-1).dia)}, notas emitidas por ${esc(l[0].emissorNome || 'sua empresa')}${prazo.length ? `<br>A prazo: ${brl(prazo.reduce((a, g) => a + g.valor, 0))}` : ''}</p>
      <label class="tz-m"><input type="checkbox" name="minha"> ${esc(l[0].emissorNome || 'Quem emitiu')} é a minha empresa</label>
      ${venc.length ? `<label class="tz-m"><input type="checkbox" name="pagas" ${m.v}> As parcelas que já venceram (${brl(venc.reduce((a, g) => a + g.valor, 0))}) já foram recebidas</label>` : ''}
      ${nv.length ? `<label class="tz-m"><input type="checkbox" name="novos" ${m.n}> Cadastrar ${plural(nv.length, 'produto que ainda não está aqui', 'produtos que ainda não estão aqui')}, com o preço da nota</label>` : ''}
      ${est ? `<label class="tz-m"><input type="checkbox" name="baixa" ${m.b}> Tirar do estoque o que foi vendido</label><p class="dica">Marque só se a contagem do estoque foi feita antes destas vendas.</p>` : ''}
      <ul class="tz-l">${l.slice(-5).reverse().map((x) => `<li class="tz-p"><span><b>${esc(x.nome || x.itens[0].nome)}</b><small>nota ${esc(x.numero)}, ${dataBR(x.dia)}</small></span><span>${brl(x.total)}</span></li>`).join('')}</ul>${l.length > 5 ? `<p class="dica">Estas são as 5 mais novas. ${l.length === 6 ? 'A outra entra' : `As outras ${l.length - 5} entram`} junto.</p>` : ''}` : '<p>Nenhuma venda nova nesse arquivo.</p>'}
      ${velhas ? `<p>${plural(velhas, 'nota já estava aqui e não entra', 'notas já estavam aqui e não entram')} de novo.</p>` : ''}${r.fora.length ? `<p>Ficam de fora: ${r.fora.map((x) => `${x.n} (${esc(x.motivo)})`).join('; ')}.</p>` : ''}`;
    $('[type=submit]', d).hidden = !l.length; const em = $('[name=em]', d); if (em) em.onchange = () => pinta(d); };
  const mostra = async (d, pega) => { const er = $('[data-e]', d); er.hidden = true; $('[data-r]', d).innerHTML = '<p>Lendo as notas…</p>'; $('[type=submit]', d).hidden = true;
    try { r = await pega(); ja = new Set(r.boas.length ? await S.api.rpc('notas_ja', { p_espaco: S.espaco, p_chaves: r.boas.map((x) => x.chave) }) : []); pinta(d); } catch (x) { r = null; $('[data-r]', d).innerHTML = ''; er.textContent = x.message; er.hidden = false; } };
  janela({ titulo: 'Trazer as vendas pelas notas', botao: 'Lançar estas vendas', largo: true,
    corpo: pronto ? `<p>Notas da pasta <b>${esc(pasta)}</b>, dos últimos 90 dias.</p><p class="deve" data-e role="alert" hidden></p><div data-r aria-live="polite"></div><label class="tz-m"><input type="checkbox" name="segue" checked> Trazer sozinho as próximas, sempre que eu abrir o Anshar neste computador</label>` : `<p>Já emite nota em outro sistema? Escolha o arquivo das notas que ele gera (o mesmo que vai para o contador). Cada nota vira uma venda aqui, com o dia, o cliente, os produtos e o que ficou a prazo.</p><p class="dica">Serve nota de produto, cupom do caixa (NFC-e) e nota de serviço nacional, em .zip ou .xml. Nota que já entrou não entra de novo.</p>
      ${'showDirectoryPicker' in window ? `<p><button type="button" class="bt bt-pri" data-pt>${ico('chegou')}Apontar a pasta das notas</button></p><p class="dica">Aponte uma vez a pasta onde o seu sistema guarda os XML. Dali em diante as vendas novas entram sozinhas quando você abre o Anshar neste computador.</p>` : ''}<p><label class="bt">${ico('chegou')}Escolher as notas (.zip ou .xml)<input type="file" accept=".zip,.xml,application/zip,text/xml,application/xml" multiple data-x class="so-leitor"></label>${S.demo ? ` <button type="button" class="link" data-ex>Ver com notas de exemplo</button>` : ''}</p><p class="deve" data-e role="alert" hidden></p><div data-r aria-live="polite"></div>`,
    aoAbrir(d, fecha) { $('[type=submit]', d).hidden = true; if (pronto) { mostra(d, async () => pronto); return; } const pt = $('[data-pt]', d); if (pt) pt.onclick = async () => { const er = $('[data-e]', d); er.hidden = true; try { const m = await import('./pasta-notas.js'); const h = await window.showDirectoryPicker({ id: 'anshar-notas', mode: 'read' }); $('[data-r]', d).innerHTML = '<p>Lendo a pasta…</p>'; const nova = await m.prepararPasta(h); fecha(); nova(); } catch (x) { $('[data-r]', d).innerHTML = ''; if (x.name === 'AbortError') return; er.textContent = x.message; er.hidden = false; } }; $('[data-x]', d).onchange = async (e) => { const a = [...e.target.files]; e.target.value = ''; if (a.length) await mostra(d, async () => juntaNotas((await textosDe(a)).map(lerNotaVenda))); }; const ex = $('[data-ex]', d); if (ex) ex.onclick = () => mostra(d, async () => juntaNotas((await import('./notas-venda-exemplo.js')).notasExemplo(S.D.itens, S.D.config?.nome || S.perfil?.nome).map(lerNotaVenda))); },
    async envia(d) {
      const dlg = document.querySelector('dialog[open]'); if (!r) throw new Error('Escolha o arquivo das notas.'); const l = boas(dlg); if (!l.length) throw new Error('Nenhuma venda nova nesse arquivo.');
      if (!d.minha) throw new Error(`Confirme que ${l[0].emissorNome || 'quem emitiu as notas'} é a sua empresa. Nota de fornecedor não é venda.`);
      const bt = $('[type=submit]', dlg), fora = new Map(), segue = depois && $('[name=segue]', dlg)?.checked;
      const x = await lancarNotas(l, d, (n, t) => { if (t > 25) bt.textContent = `Lançando ${n} de ${t}`; }), ok = x.ok; for (const f of x.fora) { ja.delete(f.chave); fora.set(f.motivo, (fora.get(f.motivo) || 0) + 1); }
      if (ok && segue) await depois({ emissor: l[0].emissor, novos: !!d.novos, pagas: !!d.pagas, baixa: !!d.baixa });
      await Promise.all([carregar('clientes', 'pedidos', 'itens', 'saldos', 'lancamentos'), lerResumo()]); const f = [...fora].map(([m, n]) => `${n}: ${m}`).join('; ');
      if (!ok) throw new Error(`Nenhuma entrou. ${f}.`); ir(tem('financeiro') ? '#/resultado' : '#/dinheiro'); await feito(`${plural(ok, 'venda lançada', 'vendas lançadas')} pelas notas${f ? `. Ficaram de fora: ${f}` : ''}`); desenhar(true);
    } });
}
