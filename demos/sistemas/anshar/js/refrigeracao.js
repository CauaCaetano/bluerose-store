// Anshar · ramo refrigeração: aparelho em 1 toque na visita, cadastro rápido do aparelho em botões e o PMOC de cada contrato.
// As contas e a folha do PMOC ficam em refrigeracao-regras.js. Quem confere tudo é o banco (21-refrigeracao.sql).
import { esc, ico, hoje, maisDias, dataBR, dataCurta, horaBR, plural, janela, toast, brl } from './util.js';
import { S, por, pode, tem, carregar } from './ponte.js';
import { papel } from './extra.js';
import { desenhar } from './app.js';
import { ramo } from './perfil.js';
import { TIPOS, BTUS, GASES, MARCAS, LOCAIS, OUTRO, escolha, nomeAparelho, fichaAparelho, pmocVencendo, pmocHTML, faltaNoPmoc, rotinasDaVisita, proximaDoContrato, ROTINAS, rotinasDoMes, SERVICOS, listaDoTipo, trocaLista, tipoDaLista, artAlerta, motivoFalha, identAparelho, bloqueioPmoc } from './refrigeracao-regras.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href="refrigeracao.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="refrigeracao.css">');
const eRefri = () => ramo() === 'refrigeracao';
const vertudo = () => S.ctx.cargo !== 'tecnico' && !S.ctx.so_meus && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const cadastra = () => S.ctx.grava && S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));

// ---------------------------------------------------------------- folha do pedido: o aparelho do cliente em 1 toque
export function campoAparelho(P, ed) {
  if (!eRefri()) return '';
  const eqs = P.cliente_id ? (S.D.equipamentos || []).filter((x) => x.cliente_id === P.cliente_id && (!P.local_id || !x.local_id || x.local_id === P.local_id)) : [], sel = String(P.objeto || '').toLowerCase();
  return `<div class="campo largo2 rf-apar"><span class="rot" id="rf-ap">Aparelho</span>
    ${!P.cliente_id ? '<p class="dica">Escolha o cliente para ver os aparelhos dele.</p>' : eqs.length || (ed && cadastra()) ? `<div class="rf-chips" role="group" aria-labelledby="rf-ap">${eqs.map((e) => { const f = [identAparelho(e), fichaAparelho(e.extra)].filter(Boolean).join(' · '); return `<button type="button" class="rf-chip" data-a="aparTroca" data-n="${esc(e.nome)}" aria-pressed="${e.nome.toLowerCase() === sel}" ${ed ? '' : 'disabled'}><b>${esc(e.nome)}</b>${f ? `<small>${esc(f)}</small>` : ''}</button>`; }).join('')}${ed && cadastra() ? `<button type="button" class="rf-chip rf-novo" data-a="aparNovo">${ico('mais')}<b>Cadastrar aparelho</b><small>Tipo, BTU e gás em botões</small></button>` : ''}</div>` : '<p class="dica">Este cliente ainda não tem aparelho cadastrado.</p>'}
    <label class="rf-outro">${eqs.length ? 'Ou escreva' : 'Aparelho, se quiser escrever'}<input data-p="objeto" maxlength="160" value="${esc(P.objeto)}" placeholder="Opcional" ${ed ? '' : 'disabled'}></label>${ed ? servicoHTML(P) : ''}</div>`;
}
// tipo de serviço: escolher põe a lista de conferência padrão daquele tipo (Ajustes muda as listas)
const LS = { l: null, vez: null };
export function listas() { if (!LS.l && !LS.vez && S.api && S.espaco) LS.vez = (S.api.quieto || S.api).rpc('rf_listas', { p_espaco: S.espaco }).then((r) => { LS.l = r || {}; }).catch(() => { LS.vez = null; }); return LS.l || {}; }
const servicoHTML = (P) => { const k = tipoDaLista(P.lista || [], listas()); return `<div class="rf-serv"><span class="rot" id="rf-sv">Tipo de serviço <small>põe a lista de conferência certa</small></span><div class="rf-chips" role="group" aria-labelledby="rf-sv">${SERVICOS.map(([c, n]) => `<button type="button" class="rf-chip" data-a="rfServ" data-k="${c}" aria-pressed="${k === c}">${esc(n)}</button>`).join('')}</div></div>`; };
const grupo = (nome, legenda, l, marcado, naoSei = true, outro = true) => `<fieldset class="rf-esc"><legend>${legenda}</legend><div class="rf-chips">${naoSei ? `<label class="rf-chip"><input type="radio" name="${nome}" value="" class="so-leitor" ${!marcado ? 'checked' : ''}><span>Não sei</span></label>` : ''}${l.map((x) => `<label class="rf-chip"><input type="radio" name="${nome}" value="${esc(x)}" class="so-leitor" ${x === marcado ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}${outro ? `<label class="rf-chip"><input type="radio" name="${nome}" value="${OUTRO}" class="so-leitor"><span>Outro</span></label>` : ''}</div>${outro ? `<label class="rf-livre">Se for outro, qual<input name="${nome}_outro" maxlength="40" data-rf-outro="${nome}" placeholder="Escreva aqui"></label>` : ''}</fieldset>`;
const pega = (d, k, nome) => { if (d[k] === OUTRO && !escolha(d[k], d[k + '_outro'])) throw new Error(`Escreva qual é ${nome}, ou escolha um dos botões.`); return escolha(d[k], d[k + '_outro']); };
// cadastro rápido: só toques. O nome sai sozinho ("Split 12.000 BTU (Sala)")
export function novoAparelho(cliente, local, depois) {
  if (!cliente) throw new Error('Escolha o cliente primeiro.');
  const j = janela({ titulo: 'Cadastrar aparelho', largo: true, botao: 'Cadastrar aparelho', corpo: `<p class="rf-nome" aria-live="polite">Vai ficar: <b data-rf-nome>${esc(nomeAparelho({ tipo: TIPOS[0], btu: '12.000' }))}</b></p>
    ${grupo('tipo', 'Tipo', TIPOS, TIPOS[0], false)}${grupo('btu', 'Capacidade (BTU)', BTUS, '12.000')}${grupo('gas', 'Gás', GASES, 'R-410A')}
    ${grupo('local', 'Onde está', LOCAIS, '')}<label>Outro lugar<input name="local_txt" maxlength="60" placeholder="Ex.: quarto do casal, sala 2"></label>
    <label>Identificação ou etiqueta <small>o que está escrito no aparelho ou como o cliente chama</small><input name="etiqueta" maxlength="80" data-rf-et placeholder="Ex.: Sala 2 - evaporadora 3"></label>
    ${grupo('marca', 'Marca', MARCAS, '')}<div class="dois"><label>Modelo<input name="modelo" maxlength="80" placeholder="Ex.: 42MACA12S5"></label><label>Número de série<input name="serie" maxlength="80" placeholder="Na etiqueta do aparelho"></label></div>
    ${grupo('meses', 'Higienizar a cada', ['1 mês', '3 meses', '6 meses', '12 meses'], '6 meses', false, false)}`,
  async envia(d) {
    const x = { tipo: pega(d, 'tipo', 'o tipo'), btu: pega(d, 'btu', 'a capacidade'), gas: pega(d, 'gas', 'o gás'), local: d.local_txt.trim() || d.local, etiqueta: d.etiqueta.trim().slice(0, 80), modelo: d.modelo.trim().slice(0, 80) }, nome = nomeAparelho(x), m = parseInt(d.meses, 10) || 6;
    const extra = Object.fromEntries(Object.entries(x).filter(([, v]) => v)), marca = pega(d, 'marca', 'a marca'), serie = d.serie.trim().slice(0, 80);
    await S.api.inserir('equipamentos', { cliente_id: cliente, nome, marca: marca || null, serie: serie || null, revisar_meses: m, proxima: maisDias(hoje(), m * 30), extra, ...(local ? { local_id: local } : {}) });
    await carregar('extras'); toast('Aparelho cadastrado'); depois?.(nome);
  } });
  const poe = (e) => { const o = e?.target?.dataset?.rfOutro; if (o && e.target.value.trim()) { const r = j.d.querySelector(`input[name="${o}"][value="${OUTRO}"]`); if (r) r.checked = true; }
    const f = new FormData(j.d.querySelector('form')), v = (k) => escolha(f.get(k), f.get(k + '_outro')); j.d.querySelector('[data-rf-nome]').textContent = nomeAparelho({ tipo: v('tipo'), btu: v('btu'), local: String(f.get('local_txt') || '').trim() || f.get('local'), etiqueta: f.get('etiqueta') }); };
  j.d.addEventListener('change', poe); j.d.addEventListener('input', poe);
}
// ações da folha do pedido (t-pedidos.js): poe(nome) troca o aparelho e marca que tem mudança para salvar
export const acoesAparelho = (P, poe) => ({
  aparTroca(b) { const p = P(), n = b.dataset.n; poe(String(p.objeto || '').toLowerCase() === n.toLowerCase() ? '' : n); },
  aparNovo() { const p = P(); novoAparelho(p.cliente_id, p.local_id, poe); },
  rfServ(b) { const p = P(), k = b.dataset.k, n = SERVICOS.find((x) => x[0] === k)?.[1] || ''; p.lista = trocaLista(p.lista || [], listaDoTipo(k, listas())); if (!p.titulo) p.titulo = n; poe(p.objeto ?? null); toast(p.lista.length ? `Lista de ${n.toLowerCase()} no pedido: ${plural(p.lista.length, 'item', 'itens')}` : `${n}: sem lista de conferência`); },
});

// ---------------------------------------------------------------- Administração, Empresa: responsável técnico do PMOC
// na refrigeração entra no lugar do bloco da dedetização (os campos são os mesmos); com licença sanitária preenchida, fica o outro
export function camposPmoc(c) {
  if (!eRefri() || c.licenca_sanitaria) return '';
  return `<fieldset class="rf-resp"><legend>Para o PMOC</legend><div class="dois"><label>Responsável técnico<input name="resp_tecnico" maxlength="120" value="${esc(c.resp_tecnico || '')}" placeholder="Nome do engenheiro ou técnico"></label><label>Registro no conselho<input name="resp_registro" maxlength="80" value="${esc(c.resp_registro || '')}" placeholder="Ex.: CREA-SP 5061234567 ou CFT 123456"></label></div><p class="dica">Sai no plano PMOC impresso de cada contrato. Contrato com outro responsável: mude no PMOC do contrato.</p><p><button type="button" class="bt" data-rf-listas>${ico('ok')}Listas de conferência por tipo de serviço</button></p></fieldset>`;
}
// editar as listas padrão de cada tipo de serviço (só a gestão)
export async function editarListas() {
  if (!pode('gestao')) return toast('Só a gestão muda as listas padrão.', 'erro');
  let sal; try { sal = (await S.api.rpc('rf_listas', { p_espaco: S.espaco })) || {}; } catch (e) { return toast(e.message, 'erro'); }
  const igual = (a, b) => a.length === b.length && a.every((t, i) => t === b[i]);
  janela({ titulo: 'Listas de conferência por tipo de serviço', largo: true, botao: S.ctx.grava ? 'Salvar listas' : '', corpo: `<p class="dica">No pedido, ao tocar no tipo de serviço, a lista dele entra sozinha. Um item por linha, até 60. Apague tudo para o tipo ficar sem lista.</p>${SERVICOS.map(([k, n]) => `<fieldset class="rf-lt"><legend>${esc(n)}${Array.isArray(sal[k]) ? ' <small>mudada pela empresa</small>' : ''}</legend><label class="so-leitor" for="rfl-${k}">Itens de ${esc(n)}</label><textarea id="rfl-${k}" name="${k}" rows="6">${esc(listaDoTipo(k, sal).join('\n'))}</textarea>${Array.isArray(sal[k]) ? `<label class="caixinha"><input type="checkbox" name="${k}_pad"><span>Voltar à lista padrão do sistema</span></label>` : ''}</fieldset>`).join('')}`,
    async envia(d) {
      for (const [k, n, pad] of SERVICOS) {
        const l = String(d[k] || '').split('\n').map((t) => t.trim()).filter(Boolean);
        if (l.length > 60) throw new Error(`${n}: a lista vai até 60 itens.`); if (l.some((t) => t.length > 120)) throw new Error(`${n}: cada item vai até 120 letras.`);
        const volta = !!d[k + '_pad'] || igual(l, pad), tinha = Array.isArray(sal[k]);
        if (volta ? !tinha : tinha && igual(l, sal[k])) continue;
        await S.api.rpc('rf_listas_salvar', { p_espaco: S.espaco, p_tipo: k, p_lista: volta ? null : l });
      }
      LS.l = null; LS.vez = null; toast('Listas salvas');
    } });
}
if (typeof document !== 'undefined') document.addEventListener('click', (e) => { if (e.target.closest?.('[data-rf-listas]')) { e.preventDefault(); editarListas(); } });
export const pmocDados = (d) => (d.licenca_sanitaria !== undefined || d.resp_tecnico === undefined ? {} : Object.fromEntries(['resp_tecnico', 'resp_registro'].map((k) => [k, String(d[k] ?? '').trim() || null])));

// ---------------------------------------------------------------- o plano PMOC de um contrato: ver, completar e imprimir
export async function abrirPmoc(id) {
  const o = await S.api.rpc('pmoc_completo', { p_contrato: id }).catch((e) => (/pmoc_completo/.test(e.message) ? S.api.rpc('pmoc_plano', { p_contrato: id }) : Promise.reject(e))), k = o.contrato, x = o.pmoc || {}, falta = faltaNoPmoc(o), h = pmocHTML(o), muda = S.ctx.grava && pode('vender'), vs = o.versoes || [], art = artAlerta(x.art_validade, o.hoje), alt = o.alteracoes || [], bloq = bloqueioPmoc(o);
  const j = janela({ titulo: `PMOC do contrato ${k.numero}`, largo: true, botao: '', corpo: `<div class="rf-acoes">${muda ? `<button type="button" class="bt bt-pri" data-pm="emite" ${bloq ? 'disabled aria-describedby="rf-bloq"' : ''}>${ico('imprimir')}Emitir a versão ${(vs[0]?.versao || 0) + 1} e imprimir</button>` : ''}<button type="button" class="bt ${muda ? '' : 'bt-pri'}" data-pm="papel">${muda ? 'Imprimir só a prévia' : `${ico('imprimir')}Imprimir ou salvar em PDF`}</button>${muda ? `<button type="button" class="bt" data-pm="dados">Responsável, ART e dados</button>` : ''}${muda && k.situacao === 'ativo' ? `<button type="button" class="link" data-pm="rotinas">Pôr as rotinas na lista de cada visita</button>` : ''}</div>
    ${bloq ? `<div class="serv-alerta rf-bloq" id="rf-bloq" role="alert"><b>Emissão bloqueada.</b> ${esc(bloq)}${muda ? ' <button type="button" class="bt bt-mini" data-pm="dados">Arrumar agora</button>' : ''}</div>` : ''}
    ${art && !bloq ? `<p class="serv-alerta rf-art" role="alert"><b>${esc(x.art_tipo || 'ART ou TRT')} ${esc(art)}.</b> Renove e ponha o número novo em “Responsável, ART e dados”.</p>` : ''}
    ${falta.filter((t) => !bloq || !/ART|responsável técnico/.test(t)).length ? `<div class="serv-alerta rf-falta"><b>Para o plano sair completo:</b><ul>${falta.filter((t) => !bloq || !/ART|responsável técnico/.test(t)).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>${!o.empresa?.resp_tecnico && !x.resp_tecnico && pode('admin') ? '<a class="link" href="#/ajustes?aba=empresa">Pôr o responsável técnico da empresa</a>' : ''}</div>` : ''}
    ${vs.length ? `<details class="rf-vers" open><summary>Versões emitidas <span>${vs.length}</span></summary><ul class="curta">${vs.map((v) => `<li><span><b>Versão ${esc(v.versao)}</b><small>${dataBR(v.emitido)} às ${horaBR(v.emitido)}${v.por ? `, ${esc(v.por)}` : ''}</small></span><button type="button" class="bt bt-mini" data-pv="${esc(v.id)}">Abrir como foi emitida</button></li>`).join('')}</ul></details>` : '<p class="dica">Nenhuma versão emitida ainda. Ao emitir, o sistema guarda uma cópia que não muda mais e dá para reabrir igual.</p>'}
    ${alt.length ? `<details class="rf-vers"><summary>O que mudou no plano <span>${alt.length}</span></summary><ul class="curta">${alt.slice(0, 20).map((a) => `<li><span>${esc(a.texto)}<small>${dataBR(a.em)} às ${horaBR(a.em)}${a.por ? `, ${esc(a.por)}` : ''}</small></span></li>`).join('')}</ul></details>` : ''}
    <div class="rf-previa" data-sem-termos>${h}</div>` });
  j.d.querySelectorAll('a[href^="#/"]').forEach((a) => a.addEventListener('click', () => j.fecha()));
  j.d.querySelectorAll('[data-pv]').forEach((b) => { b.onclick = () => verVersao(b.dataset.pv).catch((e) => toast(e.message, 'erro')); });
  j.d.querySelectorAll('[data-pm]').forEach((b) => { b.onclick = async () => { b.disabled = true; try { await ({
    papel: () => papel(h),
    emite: async () => { if (bloq) throw new Error(bloq); const r = await S.api.rpc('pmoc_emitir', { p_contrato: k.id, p_rotinas: ROTINAS }); const v = await S.api.rpc('pmoc_versao', { p_id: r.id }); j.fecha(); toast(`Versão ${r.versao} emitida e guardada`); papel(pmocHTML(v)); abrirPmoc(k.id).catch((e) => toast(e.message, 'erro')); },
    dados: () => { j.fecha(); dadosPmoc(o); },
    rotinas: async () => { const l = rotinasDaVisita(k.cada_meses); await S.api.rpc('pmoc_salvar', { p_contrato: k.id, p: { lista: l } }); toast(`${plural(l.length, 'rotina entrou', 'rotinas entraram')} na lista das próximas visitas`); },
  })[b.dataset.pm](); } catch (e) { toast(e.message, 'erro'); } finally { b.disabled = false; } }; });
}
// responsável técnico do contrato, ART ou TRT com validade, área e ocupantes
function dadosPmoc(o) {
  const k = o.contrato, x = o.pmoc || {}, e = o.empresa || {};
  janela({ titulo: `PMOC do contrato ${k.numero}: responsável e ART`, botao: 'Salvar', corpo: `<fieldset class="rf-resp"><legend>Responsável técnico deste contrato</legend><p class="dica">Em branco, sai o da empresa${e.resp_tecnico ? ` (${esc(e.resp_tecnico)})` : ''}.</p><div class="dois"><label>Nome<input name="resp_tecnico" maxlength="120" value="${esc(x.resp_tecnico || '')}" placeholder="Nome do engenheiro ou técnico"></label><label>Registro no conselho<input name="resp_registro" maxlength="80" value="${esc(x.resp_registro || '')}" placeholder="Ex.: CREA-SP 5061234567"></label></div></fieldset>
    <fieldset class="rf-esc"><legend>Documento de responsabilidade</legend><div class="rf-chips">${['ART', 'TRT'].map((t) => `<label class="rf-chip"><input type="radio" name="art_tipo" value="${t}" class="so-leitor" ${(x.art_tipo || 'ART') === t ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>
    <div class="dois"><label>Número<input name="art" maxlength="60" value="${esc(x.art || '')}" placeholder="Ex.: 2620251234567"></label><label>Válida até<input type="date" name="art_validade" value="${esc(x.art_validade || '')}"></label></div>
    <div class="dois"><label>Área climatizada<input name="area" maxlength="40" value="${esc(x.area || '')}" placeholder="Ex.: 180 m²"></label><label>Ocupantes (pessoas no local)<input name="ocupantes" inputmode="numeric" maxlength="6" value="${esc(x.ocupantes ?? '')}"></label></div>
    <label>Observação que sai no plano<textarea name="obs" rows="3" maxlength="1000">${esc(x.obs || '')}</textarea></label><p class="dica">Toda mudança fica no histórico do plano.</p>`,
  async envia(d) { await S.api.rpc('pmoc_salvar', { p_contrato: k.id, p: d }); toast('Dados do PMOC salvos'); abrirPmoc(k.id).catch((x2) => toast(x2.message, 'erro')); } });
}
// uma versão emitida, exatamente como saiu
async function verVersao(id) {
  const v = await S.api.rpc('pmoc_versao', { p_id: id }), h = pmocHTML(v);
  const j = janela({ titulo: `PMOC do contrato ${v.contrato?.numero ?? ''}, versão ${v.versao}`, largo: true, botao: '', corpo: `<div class="rf-acoes"><button type="button" class="bt bt-pri" data-pp>${ico('imprimir')}Imprimir esta versão</button><span class="dica">Emitida em ${dataBR(v.emitido)} às ${horaBR(v.emitido)}. Esta cópia não muda.</span></div><div class="rf-previa" data-sem-termos>${h}</div>` });
  j.d.querySelector('[data-pp]').onclick = () => papel(h);
}
// resumo na janela do contrato (novo-servicos.js): aparelhos, visitas previstas e feitas, renovação, vencido e inadimplência
export async function infoContrato(k) {
  let r; try { r = await S.api.rpc('contrato_resumo', { p_contrato: k.id }); } catch { return ''; }
  if (!r) return ''; const art = artAlerta(r.pmoc?.art_validade, hoje());
  const situ = [r.vencido ? `<span class="etq serv-atr">Vencido desde ${dataBR(r.fim)}</span>` : r.fim && r.dias <= 60 && k.situacao === 'ativo' ? `<span class="etq serv-vence">Renovar: termina em ${plural(r.dias, 'dia', 'dias')}</span>` : '',
    r.inadimplente ? `<span class="etq serv-atr">Inadimplente: ${plural(r.inadimplente.n, 'mensalidade atrasada', 'mensalidades atrasadas')}</span>` : r.ve_dinheiro && Number(r.valor) > 0 ? '<span class="etq e-concluido">Mensalidades em dia</span>' : '',
    r.atrasadas ? `<span class="etq serv-atr">${plural(r.atrasadas, 'visita atrasada', 'visitas atrasadas')}</span>` : '', Number(r.nao_concluidas) ? `<span class="etq serv-atr">${plural(Number(r.nao_concluidas), 'visita não concluída', 'visitas não concluídas')}</span>` : '', r.bloqueio ? '<span class="etq serv-atr">Plano PMOC bloqueado: veja a ART</span>' : art ? `<span class="etq serv-vence">${esc(r.pmoc.art_tipo || 'ART')} ${esc(art)}</span>` : ''].filter(Boolean).join(' ');
  return `<section class="rf-kres" aria-label="Resumo do contrato"><div class="tres-n"><div><b>${r.aparelhos.length}</b><span>${r.aparelhos.length === 1 ? 'aparelho incluído' : 'aparelhos incluídos'}</span></div><div><b class="${r.feitas < r.previstas ? 'deve' : ''}">${r.feitas} de ${r.previstas}</b><span>visitas feitas de ${r.previstas} previstas (${dataCurta(r.de)} a ${dataCurta(r.ate)})${Number(r.nao_concluidas) ? `; ${plural(Number(r.nao_concluidas), 'não concluída fica de fora', 'não concluídas ficam de fora')}` : ''}</span></div><div><b>${Number(r.valor) > 0 ? brl(r.valor) : '—'}</b><span>valor mensal</span></div>${r.ve_dinheiro ? `<div><b class="${r.inadimplente ? 'deve' : ''}">${brl(r.inadimplente?.valor || 0)}</b><span>${r.inadimplente ? `em atraso desde ${dataCurta(r.inadimplente.desde)}` : 'em atraso'}</span></div>` : ''}</div>
    ${situ ? `<p class="rf-situ">${situ}</p>` : ''}<p class="rf-aps"><b>Aparelhos:</b> ${r.aparelhos.length ? esc(r.aparelhos.map((a) => a.nome).join(', ')) : 'nenhum cadastrado'}${r.todos_do_cliente && r.aparelhos.length ? ' <small>(todos os do cliente neste local)</small>' : ''}</p></section>`;
}
// botão do PMOC no contrato (novo-servicos.js)
export const botaoPmoc = (k) => (eRefri() || /pmoc/i.test(k.titulo || '') ? `<button type="button" class="bt" data-k="pmoc">${ico('imprimir')}Plano PMOC</button>` : '');

// ---------------------------------------------------------------- tela PMOC: o que vence primeiro e o plano de cada contrato
let M = { l: null, p: null, vez: 0 };
async function lerPmoc() { const v = ++M.vez, [r, p] = await Promise.all([S.api.rpc('contratos_painel', { p_espaco: S.espaco, p_texto: null, p_situacao: 'ativo' }), S.api.rpc('pmoc_painel', { p_espaco: S.espaco }).catch(() => ({ contratos: [], falhas: [] }))]); if (v !== M.vez) return; M.p = p || { contratos: [], falhas: [] }; M.l = (r.lista || []).map((k) => ({ ...k, ...Object.fromEntries(Object.entries((M.p.contratos || []).find((y) => y.id === k.id) || {}).filter(([c]) => c !== 'id').map(([c, x]) => ['pm_' + c, x])) })); if (location.hash.startsWith('#/pmoc')) desenhar(true); }
const quando = (k) => (k.prox ? `${dataBR(k.prox)}${k.falta != null ? `<small class="${k.falta < 0 ? 'tarde' : ''}">${k.falta < 0 ? `atrasada ${plural(-k.falta, 'dia', 'dias')}` : k.falta === 0 ? 'hoje' : `em ${plural(k.falta, 'dia', 'dias')}`}</small>` : ''}` : '<span class="nada">sem visita</span>');
const artCel = (k, h) => { const a = artAlerta(k.pm_art_validade, h); return k.pm_art ? `${esc(k.pm_art_tipo || 'ART')} ${esc(k.pm_art)}${k.pm_art_validade ? `<small class="${a ? 'tarde' : ''}">${a || `até ${dataCurta(k.pm_art_validade)}`}</small>` : ''}` : '<span class="nada">sem ART</span>'; };
const pmocT = {
  entra() { M.l = null; if (tem('agenda') && vertudo()) lerPmoc().catch((e) => toast(e.message, 'erro')); },
  render() {
    const cab = `<header class="cab"><div><h1>PMOC</h1><p>O plano de manutenção de cada contrato, pronto para imprimir. Em cima, o que vence primeiro.</p></div><div class="cab-dir">${pode('gestao') ? '<button type="button" class="bt" data-rf-listas>Listas por tipo de serviço</button>' : ''}<a class="bt" href="#/contratos">Contratos</a></div></header>`;
    if (!tem('agenda')) return `${cab}<div class="vazio"><p>O PMOC sai dos contratos de manutenção, que fazem parte do plano Equipe.</p>${pode('dono') ? '<a class="bt bt-pri" href="#/ajustes?aba=plano">Ver os planos</a>' : ''}</div>`;
    if (!vertudo()) return `${cab}<p class="vazio">O PMOC é de quem cuida dos contratos. As suas visitas estão na agenda.</p>`;
    if (!M.l) return `${cab}<p class="nada">Buscando os contratos…</p>`;
    const h = hoje(), v = pmocVencendo(M.l, h), em = new Set(M.l.flatMap((k) => k.equipamentos || [])), clis = new Set(M.l.filter((k) => !(k.equipamentos || []).length).map((k) => k.cliente_id));
    const aps = (S.D.equipamentos || []).filter((e) => e.proxima && e.proxima <= maisDias(h, 30) && !em.has(e.id) && !clis.has(e.cliente_id)).sort((a, b) => a.proxima.localeCompare(b.proxima));
    const arts = M.l.filter((k) => artAlerta(k.pm_art_validade, h)), fal = M.p?.falhas || [];
    const linha = (k) => `<tr><td>${k.numero}</td><td><b>${esc(k.cliente)}</b>${k.local_nome ? `<small>${esc(k.local_nome)}</small>` : ''}</td><td>${esc(k.titulo)}</td><td>${quando(k)}</td><td>${k.motivo ? `<span class="etq ${k.atrasada ? 'serv-atr' : 'serv-vence'}">${esc(k.motivo)}</span>` : '<span class="etq e-concluido">Em dia</span>'}${k.vence && k.atrasada ? `<small>termina ${dataCurta(k.vence)}</small>` : ''}</td><td>${artCel(k, h)}</td><td>${k.pm_versoes ? `v${esc(k.pm_versoes)}<small>${dataCurta(k.pm_ultima)}</small>` : '<span class="nada">não emitido</span>'}</td><td><button class="bt bt-mini" data-a="pmocAbre" data-id="${k.id}">${ico('imprimir')}Plano PMOC</button></td></tr>`;
    const cabT = '<thead><tr><th>Nº</th><th>Cliente</th><th>O que cobre</th><th>Próxima visita</th><th>Situação</th><th>ART ou TRT</th><th>Versão</th><th><span class="so-leitor">Plano</span></th></tr></thead>';
    const resto = M.l.filter((k) => !v.some((y) => y.id === k.id)).map((k) => ({ ...k, prox: proximaDoContrato(k) })).sort((a, b) => (a.prox || '9').localeCompare(b.prox || '9'));
    return `${cab}<div class="tres-n"><div><b class="${v.filter((k) => k.atrasada).length ? 'deve' : ''}">${v.filter((k) => k.atrasada).length}</b><span>com visita atrasada</span></div><div><b>${v.filter((k) => !k.atrasada).length}</b><span>vencem em 30 dias</span></div><div><b class="${arts.length ? 'deve' : ''}">${arts.length}</b><span>ART ou TRT vencendo ou vencida</span></div><div><b class="${fal.length ? 'deve' : ''}">${fal.length}</b><span>visitas que o técnico não concluiu</span></div><div><b class="${aps.length ? 'deve' : ''}">${aps.length}</b><span>aparelhos fora de contrato para higienizar</span></div></div>
    ${fal.length ? `<section class="bloco-p rf-fal"><h2>O técnico não conseguiu concluir <span>${fal.length}</span></h2><ul class="curta">${fal.map((f) => `<li><span><a href="#/pedido/${esc(f.pedido_id)}"><b>Pedido ${esc(f.numero)}: ${esc(f.titulo)}</b></a><small>${esc(f.cliente || '')}, ${esc(f.tecnico || '')}, ${dataBR(f.em)} às ${horaBR(f.em)}</small><small class="tarde">${esc(motivoFalha(f.motivo))}${f.texto ? `: ${esc(f.texto)}` : ''}</small>${f.nova_data ? `<small>Volta marcada para ${dataBR(f.nova_data)} às ${horaBR(f.nova_data)}</small>` : ''}</span>${S.ctx.grava && pode('vender') ? `<button class="bt bt-mini" data-a="rfResolve" data-id="${esc(f.id)}">Já resolvi</button>` : ''}</li>`).join('')}</ul></section>` : ''}
    ${arts.length ? `<section class="bloco-p"><h2>ART ou TRT para renovar <span>${arts.length}</span></h2><ul class="curta">${arts.map((k) => `<li><span><b>Contrato ${k.numero}, ${esc(k.cliente)}</b><small class="tarde">${esc(k.pm_art_tipo || 'ART')} ${esc(k.pm_art || '')} ${esc(artAlerta(k.pm_art_validade, h))}</small></span><button class="bt bt-mini" data-a="pmocAbre" data-id="${k.id}">Abrir o PMOC</button></li>`).join('')}</ul></section>` : ''}
    <section class="bloco-p"><h2>PMOC vencendo <span>${v.length}</span></h2>${v.length ? `<div class="rola"><table class="tab serv-tab">${cabT}<tbody>${v.map(linha).join('')}</tbody></table></div>` : '<p class="vazio">Nada vence nos próximos 30 dias.</p>'}</section>
    ${resto.length ? `<section class="bloco-p"><h2>Os outros contratos <span>${resto.length}</span></h2><div class="rola"><table class="tab serv-tab">${cabT}<tbody>${resto.map(linha).join('')}</tbody></table></div></section>` : ''}
    ${aps.length ? `<section class="bloco-p"><h2>Aparelhos fora de contrato <span>${aps.length}</span></h2><p class="dica">Higienização chegando nos próximos 30 dias. Bom motivo para oferecer um contrato.</p><div class="rola"><table class="tab"><thead><tr><th>Aparelho</th><th>Cliente</th><th>Higienizar até</th></tr></thead><tbody>${aps.slice(0, 100).map((e) => `<tr><td>${esc(e.nome)}${fichaAparelho(e.extra) ? `<small>${esc(fichaAparelho(e.extra))}</small>` : ''}</td><td><a href="#/cliente/${e.cliente_id}">${esc(por('clientes', e.cliente_id)?.nome || '')}</a></td><td class="${e.proxima < h ? 'tarde' : ''}">${dataBR(e.proxima)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
  },
  acoes: { pmocAbre(b) { return abrirPmoc(b.dataset.id); }, async rfResolve(b) { await S.api.rpc('rf_falha_resolver', { p_id: b.dataset.id }); toast('Marcado como resolvido'); await lerPmoc(); } },
};
export const rotas = { pmoc: ['PMOC', 'repete', pmocT, 'agenda'] };
export const menu = [['pmoc', 'PMOC', 'repete', 'agenda']];

// ---------------------------------------------------------------- dados de exemplo (?ramo=refrigeracao)
export async function demo(api, { ESPACO, id, plano, qtos, db }) {
  if (new URLSearchParams(location.search).get('ramo') !== 'refrigeracao') return;
  const H = hoje(), em = (d, h) => new Date(`${maisDias(H, d)}T${h}:00`).toISOString(), T1 = qtos > 3 ? id(9, 3) : id(9, 1), T2 = qtos > 3 ? id(9, 4) : id(9, 2), sql = (q, a = []) => db.query(q, a);
  await api.alterar('config', ESPACO, { resp_tecnico: 'Eng. Paulo Andrade', resp_registro: 'CREA-SP 5062345678', documento: '12.345.678/0001-90' });
  const C = Object.fromEntries((await api.listar('clientes')).map((c) => [c.nome, c.id])), I = Object.fromEntries((await api.listar('itens')).map((i) => [i.nome, i]));
  const li = (n, q = 1) => ({ item_id: I[n].id, descricao: n, qtd: q, preco: Number(I[n].preco) }), rot = rotinasDaVisita(1).slice(0, 5).map((t) => ({ t }));
  // a clínica: 4 aparelhos com BTU, gás e local, ligados ao contrato de PMOC mensal
  const cli = C['Clínica Sorriso'], eqs = (await api.listar('equipamentos')).filter((e) => e.cliente_id === cli), ap = [['Split 12.000 BTU (Consultório 1)', '12.000', 'Consultório 1'], ['Split 12.000 BTU (Consultório 2)', '12.000', 'Consultório 2'], ['Split 18.000 BTU (Recepção)', '18.000', 'Recepção'], ['Piso-teto 36.000 BTU (Sala de espera)', '36.000', 'Sala de espera']];
  const ids = []; for (const [i, n] of ap.entries()) { const e = eqs[i], extra = { tipo: n[0].startsWith('Piso') ? 'Piso-teto' : 'Split hi-wall', btu: n[1], gas: i === 0 ? 'R-22' : 'R-410A', local: n[2] };
    if (e) { await api.alterar('equipamentos', e.id, { nome: n[0], marca: 'Midea', revisar_meses: 1, extra }); ids.push(e.id); } else ids.push((await api.inserir('equipamentos', { cliente_id: cli, nome: n[0], marca: i === 3 ? 'Gree' : 'LG', serie: `SN${48210 + i}`, revisar_meses: 1, extra }))[0].id); }
  const [k] = await sql("select id, unidade_id from ans_contratos where espaco = $1 and cliente_id = $2 and titulo like 'Manutenção mensal (PMOC)%'", [ESPACO, cli]).then((r) => r.rows);
  if (k) {
    await sql('update ans_contratos set equipamentos = $2::uuid[], lista = $3::jsonb where id = $1', [k.id, ids, JSON.stringify(rot)]);
    await api.rpc('pmoc_salvar', { p_contrato: k.id, p: { art: '28027230251234567', area: '180 m²', ocupantes: '25', obs: 'Filtros G4 na recepção. Bandejas com pastilha bactericida.' } });
    // duas visitas feitas, com a lista marcada (é o histórico que sai no plano)
    for (const [d, t] of [[-58, T2], [-28, T1]]) {
      const p = await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { titulo: 'Visita de PMOC mensal', tipo: 'servico', etapa: 'fila', cliente_id: cli, responsavel: t, agendado: em(d, '09:00'), duracao: 120, itens: [{ ...li('Visita técnica'), preco: 0 }], lista: rot.map((x) => ({ ...x, ok: true })) } });
      await sql('update ans_pedidos set contrato_id = $2, contrato_data = $3::date where id = $1', [p, k.id, maisDias(H, d)]);
      for (const e of ['fazendo', 'pronto', 'concluido']) await api.rpc('mover_pedido', { p_pedido: p, p_etapa: e }).catch(() => {});
      await sql("update ans_pedidos set concluido_em = agendado + interval '2 hours', etapa_desde = agendado + interval '2 hours' where id = $1", [p]);
    }
    await demo2(api, { ESPACO, H, em, T1, T2, sql, k, ids, cli, li }).catch((e) => console.warn('exemplo do PMOC (parte 2) não montou:', e.message));
  }
  // hoje, para testar sem internet (entre como Jonas, técnico): duas visitas com lista de conferência
  for (const [h, titulo, c, n, lista] of [['08:30', 'Higienização de 2 splits', 'Escola Girassol', 'Limpeza de split', ['Lavar os filtros', 'Limpar bandeja e dreno', 'Aplicar bactericida', 'Medir a temperatura de saída', 'Foto do antes e do depois']], ['14:00', 'Manutenção preventiva da câmara fria', 'Mercado Bom Dia', 'Visita técnica', ['Limpar o condensador', 'Conferir a vedação da porta', 'Medir a temperatura interna', 'Conferir o degelo']]])
    await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { titulo, tipo: 'servico', etapa: 'fila', cliente_id: C[c], responsavel: T1, agendado: em(0, h), duracao: 120, garantia_dias: 90, itens: [li(n)], lista: lista.map((t) => ({ t })) } });
}

// refrigeração parte 2 (24-refrigeracao2.sql): rotinas marcadas por aparelho, ART vencendo, versão emitida, visita de hoje para o técnico e um "não consegui concluir"
async function demo2(api, { ESPACO, H, em, T1, T2, sql, k, ids, cli, li }) {
  // parte 3: identificação (etiqueta), modelo e série de cada aparelho da clínica
  for (const [i, ap] of ids.entries()) await sql("update ans_equipamentos set serie = coalesce(serie, $2), marca = $4, extra = extra || $3::jsonb where id = $1", [ap, `SN${48210 + i}`, JSON.stringify({ etiqueta: ['Consultório 1 - evaporadora 1', 'Consultório 2 - evaporadora 2', 'Recepção - evaporadora 3', 'Sala de espera - piso-teto'][i], modelo: ['42MACA12S5', '42MACA12S5', 'S4-W18', 'GTH36'][i] }), ['Midea', 'Midea', 'LG', 'Gree'][i]]);
  const [kk] = (await sql('select inicio, cada_meses, fixo_id, valor from ans_contratos where id = $1', [k.id])).rows, kc = { inicio: kk.inicio instanceof Date ? kk.inicio.toISOString().slice(0, 10) : String(kk.inicio).slice(0, 10), cada_meses: kk.cada_meses };
  await api.rpc('pmoc_salvar', { p_contrato: k.id, p: { art_tipo: 'ART', art_validade: maisDias(H, 20), resp_tecnico: 'Eng. Carla Menezes', resp_registro: 'CREA-SP 5069876543' } });
  // as duas visitas feitas: tudo marcado na primeira; na segunda, uma rotina não se aplica e duas ficaram pendentes no piso-teto
  const vs = (await sql("select id, contrato_data::text d, responsavel, concluido_em from ans_pedidos where contrato_id = $1 and etapa = 'concluido' order by contrato_data", [k.id])).rows;
  for (const [n, v] of vs.entries()) {
    const rot = rotinasDoMesDemo(kc, v.d);
    for (const [ia, ap] of ids.entries()) for (const [ir, t] of rot.entries()) {
      const s = n === vs.length - 1 && ia === 3 && ir >= rot.length - 2 ? 'pendente' : n === vs.length - 1 && ia === 0 && ir === 4 ? 'nao_aplica' : 'feito';
      await sql('insert into ans_pmoc_exec (espaco, contrato_id, pedido_id, equipamento_id, rotina, situacao, motivo, por, em) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [ESPACO, k.id, v.id, ap, t, s, s === 'nao_aplica' ? 'Consultório fechado na visita: não deu para ligar o aparelho' : null, v.responsavel, v.concluido_em]);
    }
  }
  // a versão 1 foi emitida há 20 dias; depois disso, mudou o número de ocupantes (fica no histórico do plano)
  const r = await api.rpc('pmoc_emitir', { p_contrato: k.id, p_rotinas: ROTINAS });
  await sql("update ans_pmoc_versoes set emitido = now() - interval '20 days', dados = jsonb_set(dados, '{emitido}', to_jsonb(now() - interval '20 days')) where id = $1", [r.id]);
  await sql("update ans_pmoc_hist set em = now() - interval '20 days' where contrato_id = $1", [k.id]);
  await api.rpc('pmoc_salvar', { p_contrato: k.id, p: { ocupantes: '28' } });
  // uma mensalidade da clínica atrasada (aparece como inadimplente no contrato)
  if (kk.fixo_id && Number(kk.valor) > 0) await sql("insert into ans_lancamentos (espaco, tipo, descricao, categoria, valor, vencimento, cliente_id, fixo_id) values ($1, 'entrada', 'Mensalidade do contrato de PMOC', 'Contratos', $2, $3, $4, $5)", [ESPACO, kk.valor, maisDias(H, -16), cli, kk.fixo_id]);
  // hoje, 10h30, para o Jonas (técnico): visita de PMOC com 2 rotinas já marcadas no primeiro aparelho
  const p = await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { titulo: 'Visita de PMOC mensal', tipo: 'servico', etapa: 'fila', cliente_id: cli, responsavel: T1, agendado: em(0, '10:30'), duracao: 120, itens: [{ ...li('Visita técnica'), preco: 0 }], lista: rotinasDaVisita(1).slice(0, 5).map((t) => ({ t })) } });
  await sql('update ans_pedidos set contrato_id = $2, contrato_data = $3::date where id = $1', [p, k.id, H]);
  for (const t of rotinasDoMesDemo(kc, H).slice(0, 2)) await sql("insert into ans_pmoc_exec (espaco, contrato_id, pedido_id, equipamento_id, rotina, situacao, por, em) values ($1,$2,$3,$4,$5,'feito',$6, now() - interval '20 minutes')", [ESPACO, k.id, p, ids[0], t, T1]);
  // o Davi não conseguiu concluir a troca de filtros da academia: o escritório vê no PMOC e no sino
  const [tf] = (await sql("select id from ans_pedidos where espaco = $1 and titulo = 'Troca de filtros' and etapa = 'fila' limit 1", [ESPACO])).rows;
  if (tf) { await api.rpc('nao_concluiu', { p_pedido: tf.id, p: { motivo: 'falta_peca', texto: 'Só tinha 4 filtros na van; faltam 2.', nova_data: em(1, '08:00') } }).catch(() => api.rpc('nao_concluiu', { p_pedido: tf.id, p: { motivo: 'falta_peca', texto: 'Só tinha 4 filtros na van; faltam 2. Volto amanhã cedo.' } })); await sql('update ans_rf_falhas set por = $2 where pedido_id = $1', [tf.id, T2]); await sql("update ans_notas set criado_por = $2 where pedido_id = $1 and texto like 'Não consegui%'", [tf.id, T2]); }
}
const rotinasDoMesDemo = (k, d) => rotinasDoMes(k, d).map((x) => x.t);
