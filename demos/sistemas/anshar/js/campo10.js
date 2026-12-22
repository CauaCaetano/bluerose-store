// Anshar · campo, parte 10 (54-campo10.sql): refrigeração e assistência. Nada é tela nova: entra na OS, nos cilindros, na bancada e na troca com fornecedor.
// Contas e a página pública do link em campo10-regras.js. Quem confere tudo é o banco.
import { esc, ico, brl, hoje, maisDias, dataBR, horaBR, paraCampo, plural, janela, toast, zap } from './util.js';
import { S, por, pode, saldo } from './ponte.js';
import { desenhar } from './app.js';
import { ramo } from './perfil.js';
import { MOTIVOS_VISITA, DESTINOS_PECA, ESTADOS_CIL, naRua, motivoDaFalha, lerRegioes, textoRegioes, resumoCil, linkAssinar, msgAssinar, situacaoLink, valorKm } from './campo10-regras.js';

const NAVEGA = typeof document !== 'undefined';
if (NAVEGA && !document.querySelector('link[href$="campo10.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="campo10.css">');
export const rotas = {}, menu = [];
export const financeiro = { rotas: {}, menu: [] }, estoque = { rotas: {}, menu: [] }, admin = { rotas: {}, menu: [] };
const rpc = (n, a) => S.api.rpc(n, a);
const quieto = (n, a) => (S.api.quieto || S.api).rpc(n, a);
const ehRefri = () => ramo() === 'refrigeracao';
const ehAssist = () => ramo() === 'assistencia';
const chips = (nome, lista, marcado) => `<div class="c10-chips">${lista.map(([v, n]) => `<label><input type="radio" name="${nome}" value="${esc(v)}" ${v === marcado ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div>`;

// dados que chegam depois do desenho: só redesenha quando mudam
const G = new Map();
function ler(k, f) {
  const chave = `${S.espaco}|${k}`, x = G.get(chave);
  if (x && (x.d === undefined || Date.now() - x.t < 15000)) return x.d;
  const n = x || { d: undefined }; n.t = Date.now(); G.set(chave, n);
  f().then((d) => { if (JSON.stringify(d) !== JSON.stringify(n.d)) { n.d = d; desenhar(true); } }).catch(() => { if (n.d === undefined) n.d = null; });
  return n.d;
}
const esquece = () => G.clear();

// ================================================================ 7) onde o aparelho está (também na etiqueta, na busca e na bancada)
const guardados = () => (S.api && ehAssist() ? ler('guardados', () => quieto('c10_guardados', { p_espaco: S.espaco })) : null);
export const lugarDe = (id) => guardados()?.mapa?.[id] || '';
export function seloLugar(id) {
  const d = guardados(); if (!d) return '';
  return `<button class="c10-lugar" data-c10="lugar" data-id="${esc(id)}" title="Mudar onde está guardado">${ico('local')}${esc(d.mapa[id] || 'Onde está?')}</button>`;
}
function escolheLugar(id) {
  const d = guardados(); if (!d) return;
  const j = janela({ titulo: 'Onde o aparelho está', botao: '', corpo: `<div class="c10-lugares">${d.lugares.map((l) => `<button type="button" class="bt${d.mapa[id] === l ? ' bt-pri' : ''}" data-l="${esc(l)}">${esc(l)}</button>`).join('')}</div>` });
  j.d.querySelectorAll('[data-l]').forEach((b) => { b.onclick = async () => { try { await rpc('c10_guardar', { p_pedido: id, p_lugar: b.dataset.l }); esquece(); j.fecha(); desenhar(true); toast(`Guardado em: ${b.dataset.l}`); } catch (e) { toast(e.message, 'erro'); } }; });
}

// ================================================================ 1) cilindros (no alto da tela de cilindros)
export function blocoCil() {
  if (!ehRefri()) return '';
  const d = ler('cil', () => quieto('c10_cilindros', { p_espaco: S.espaco }));
  if (!d?.lista?.length) return '';
  const opLocal = (c) => `<option value="">Loja</option>${d.locais.map((l) => `<option value="${esc(l.id)}" ${l.id === c.local_id ? 'selected' : ''}>${esc(l.nome)}</option>`).join('')}`;
  return `<section class="bloco-p c10-cil"><h2>Cheios, em uso e vazios</h2><div class="rola"><table class="tab"><thead><tr><th>Gás</th><th>Onde</th><th class="d">Cheios</th><th class="d">Em uso</th><th class="d">Vazios</th></tr></thead><tbody>${resumoCil(d.lista).map((x) => `<tr><td>${esc(x.gas)}</td><td>${esc(x.local)}</td><td class="d"><small class="c10-rm">Cheios</small>${x.cheio}</td><td class="d"><small class="c10-rm">Em uso</small>${x.uso}</td><td class="d"><small class="c10-rm">Vazios</small>${x.vazio}</td></tr>`).join('')}</tbody></table></div>
    <details><summary>Mudar situação ou lugar</summary><ul>${d.lista.map((c) => `<li><b>${esc(c.codigo)}</b><small>${esc(c.gas)}</small>${d.mexe ? `<span class="c10-seg">${ESTADOS_CIL.map(([v, n]) => `<button type="button" data-c10="estado" data-id="${esc(c.id)}" data-v="${v}" aria-pressed="${c.estado === v}">${n}</button>`).join('')}</span><select data-c10-local="${esc(c.id)}" aria-label="Onde está o cilindro ${esc(c.codigo)}">${opLocal(c)}</select>${c.estado === 'vazio' ? `<button type="button" class="bt bt-mini" data-c10="troquei" data-id="${esc(c.id)}">Troquei na loja</button>` : ''}` : `<span>${esc(ESTADOS_CIL.find(([v]) => v === c.estado)[1])}, ${esc(c.local)}</span>`}</li>`).join('')}</ul></details></section>`;
}
async function mudaCil(id, p) { try { await rpc('c10_cilindro', { p_cilindro: id, p }); esquece(); desenhar(true); } catch (e) { toast(e.message, 'erro'); } }
function troquei(id) {
  const c = G.get(`${S.espaco}|cil`)?.d?.lista.find((x) => x.id === id); if (!c) return;
  janela({ titulo: `Troquei na loja: cilindro ${c.codigo}`, botao: 'Marcar como cheio', corpo: `<p>O vazio de ${esc(c.gas)} virou um cheio, guardado na loja.</p><label>Número do cilindro novo <small>deixe em branco se é o mesmo</small><input name="codigo" maxlength="40" autocomplete="off"></label>`,
    async envia(f) { await rpc('c10_troquei', { p_cilindro: id, p_codigo: f.codigo }); esquece(); desenhar(true); toast('Cilindro cheio na loja'); } });
}

// ================================================================ 9) troca rápida de acessório com defeito
export const botaoTroca = () => (ehAssist() && S.ctx.grava && (pode('vender') || pode('estoque')) ? `<button class="bt bt-pri" data-a="c10Troca">${ico('repete')}Trocar acessório com defeito</button>` : '');
export function trocaRapida(depois) {
  const l = (S.D.itens || []).filter((i) => i.tipo === 'produto' && i.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome));
  if (!l.length) return toast('Cadastre os acessórios em Itens, como produto.', 'erro');
  janela({ titulo: 'Trocar acessório com defeito', botao: 'Fazer a troca', corpo: `<p class="dica">Entregue um bom ao cliente. Ele sai do estoque e o com defeito fica separado nesta lista, para o fornecedor. Não gera venda nem devolve dinheiro.</p>
    <label>Acessório<select name="item" required><option value="">Escolha</option>${l.map((i) => `<option value="${esc(i.id)}">${esc(i.nome)}${i.controla ? ` (estoque ${saldo(i.id, S.unidade)})` : ''}</option>`).join('')}</select></label>
    <label>Defeito<input name="motivo" required minlength="3" maxlength="300" placeholder="Ex.: cabo não carrega"></label><label>Fornecedor <small>se souber</small><input name="fornecedor" maxlength="80"></label>`,
    async envia(f) { await rpc('c10_troca_rapida', { p_espaco: S.espaco, p: { ...f, unidade: S.unidade } }); toast('Troca feita. O com defeito está na lista para o fornecedor.'); await depois?.(); } });
}

// ================================================================ na OS: assinar depois, onde está, passar, peças retiradas, taxas e horário
export function blocoC10(P) {
  if (!P?.id || !S.api || P.etapa === 'cancelado' || P.tipo === 'balcao') return '';
  const rua = naRua(ramo(), P), assist = ehAssist(), aberto = !['concluido', 'cancelado'].includes(P.etapa);
  if (!rua && !assist && !ehRefri()) return '';
  const d = ler(`ped:${P.id}|${P.etapa}|${P.total}|${P.chegou_em}|${P.saiu_em}|${P.responsavel}`, () => quieto('c10_pedido', { p_pedido: P.id }));
  if (!d) return '';
  const g = S.ctx.grava && pode('mover'), partes = [], mais = [];
  if (assist && aberto) partes.push(`<div><h3>Onde está o aparelho</h3><div class="c10-lugares">${d.lugares.map((l) => `<button type="button" class="bt bt-mini${d.guardado === l ? ' bt-pri' : ''}" data-a="c10Guarda" data-v="${esc(l)}" aria-pressed="${d.guardado === l}" ${g ? '' : 'disabled'}>${esc(l)}</button>`).join('')}</div>${d.gestao ? '<button type="button" class="link" data-a="c10Lugares">Mudar os lugares</button>' : ''}</div>`);
  if (assist && aberto && g && d.escritorio) partes.push(`<button type="button" class="bt" data-a="c10Passar">${ico('repete')}Passar para outro técnico</button>`);
  if (rua && ramo() !== 'dedetizacao' && ['fazendo', 'pronto', 'concluido'].includes(P.etapa)) {
    const st = situacaoLink(d.link);
    if (st || (!d.assinado && g)) partes.push(`<div>${st ? `<p class="${d.link.confirmou === false ? 'deve' : 'dica'}">${esc(st)}</p>` : ''}${!d.assinado && g && !d.link?.confirmou ? `<button type="button" class="bt" data-a="c10Link">${ico('zap')}Cliente assina depois (link)</button>` : ''}</div>`);
  }
  if (ehRefri() && d.pecas.length) partes.push(`<div><h3>Peça que saiu: onde foi parar?</h3>${d.pecas.map((x) => `<p class="c10-peca">${esc(x.componente)}</p><div class="c10-lugares">${DESTINOS_PECA.map(([v, n]) => `<button type="button" class="bt bt-mini${x.destino === v ? ' bt-pri' : ''}" data-a="c10Destino" data-id="${esc(x.id)}" data-v="${v}" aria-pressed="${x.destino === v}" ${g ? '' : 'disabled'}>${n}</button>`).join('')}</div>`).join('')}</div>`);
  if (rua && aberto && g && d.config) {
    if (P.etapa !== 'orcamento') mais.push(`<button type="button" class="bt" data-a="c10Visita">Cobrar visita perdida</button>`);
    mais.push(`<button type="button" class="bt" data-a="c10Desloc">Somar deslocamento</button>`);
    if (d.gestao) mais.push('<button type="button" class="link" data-a="c10Valores">Mudar os valores das taxas</button>');
  }
  if (rua && d.escritorio && g && P.etapa !== 'orcamento') mais.push('<button type="button" class="bt" data-a="c10Hora">Corrigir chegada e saída</button>');
  if (d.corrigido) partes.push(`<p class="c10-marca"><b>Horário corrigido pelo escritório</b> em ${dataBR(d.corrigido.em)}${d.corrigido.por ? ` por ${esc(d.corrigido.por)}` : ''}: ${esc(d.corrigido.motivo)}${d.chegou_em ? `<br>Chegada ${horaBR(d.chegou_em)}` : ''}${d.saiu_em ? `, saída ${horaBR(d.saiu_em)}` : ''}</p>`);
  if (mais.length) partes.push(`<details><summary>Taxas e horário</summary><div class="pilha">${mais.join('')}</div></details>`);
  return partes.length ? `<section class="bloco c10-bloco">${partes.join('')}</section>` : '';
}

export const acoesC10 = (getP, rele, emDia) => {
  const dados = async () => { await emDia(); return rpc('c10_pedido', { p_pedido: getP().id }); };
  const depois = async (txt) => { esquece(); await rele(); toast(txt); };
  const valores = (d, segue) => janela({ titulo: 'Valores das taxas', botao: 'Salvar valores', corpo: `<label>Visita perdida (R$)<input name="visita" inputmode="decimal" value="${esc(String(d.config.visita ?? '').replace('.', ','))}"></label><label>Deslocamento por km (R$)<input name="km" inputmode="decimal" value="${esc(String(d.config.km ?? '').replace('.', ','))}"></label><label>Ou por região, uma por linha (até 10)<textarea name="regioes" rows="4" placeholder="Centro = 20&#10;Zona norte = 35">${esc(textoRegioes(d.config.regioes))}</textarea></label><p class="dica">Preencha só o que a empresa cobra.</p>`,
    async envia(f) { const v = (t) => String(t || '').replace('R$', '').trim().replace(',', '.'); await rpc('c10_config_salvar', { p_espaco: S.espaco, p: { visita: v(f.visita), km: v(f.km), regioes: lerRegioes(f.regioes) } }); esquece(); toast('Valores salvos'); segue ? setTimeout(segue, 50) : desenhar(true); } });
  const semValor = (d, o, segue) => (d.gestao ? valores(d, segue) : toast(`Peça à gestão para definir o valor ${o}.`, 'erro'));
  const acoes = {
    async c10Visita() {
      const d = await dados(); if (!d.config.visita) return semValor(d, 'da visita', () => acoes.c10Visita());
      janela({ titulo: 'Cobrar visita perdida', botao: `Somar ${brl(d.config.visita)} na conta`, corpo: `<p>Por que a visita foi perdida?</p>${chips('motivo', MOTIVOS_VISITA.map((m) => [m, m[0].toUpperCase() + m.slice(1)]), motivoDaFalha(d.falha))}`,
        async envia(f) { if (!f.motivo) throw new Error('Toque no motivo.'); await rpc('c10_visita', { p_pedido: getP().id, p_motivo: f.motivo }); await depois('Taxa de visita na conta'); } });
    },
    async c10Desloc() {
      const d = await dados(), c = d.config; if (!c.km && !c.regioes.length) return semValor(d, 'do deslocamento', () => acoes.c10Desloc());
      janela({ titulo: 'Somar deslocamento', botao: 'Somar na conta', corpo: `${c.regioes.length ? chips('regiao', c.regioes.map((r) => [r.nome, `${r.nome}, ${brl(r.valor)}`])) : ''}${c.km ? `<label>${c.regioes.length ? 'Ou pelos km rodados' : 'Quantos km'}<input name="km" inputmode="decimal" autocomplete="off"></label><p class="dica" data-c10km>${brl(c.km)} por km</p>` : ''}`,
        aoAbrir(j) { const i = j.querySelector('[name=km]'); i?.addEventListener('input', () => { j.querySelectorAll('[name=regiao]').forEach((r) => { r.checked = false; }); j.querySelector('[data-c10km]').textContent = `Vai somar ${valorKm(i.value, c.km)}`; }); j.querySelectorAll('[name=regiao]').forEach((r) => { r.onchange = () => { if (i) i.value = ''; }; }); },
        async envia(f) { if (!f.km && !f.regiao) throw new Error('Escolha a região ou escreva os km.'); await rpc('c10_deslocar', { p_pedido: getP().id, p: f.km ? { km: f.km } : { regiao: f.regiao } }); await depois('Deslocamento na conta'); } });
    },
    async c10Valores() { valores(await dados()); },
    async c10Hora() {
      await emDia(); const P = getP();
      janela({ titulo: `Corrigir horário, pedido ${P.numero}`, botao: 'Corrigir horário', corpo: `<div class="dois"><label>Chegada<input type="datetime-local" name="chegou" value="${paraCampo(P.chegou_em)}"></label><label>Saída<input type="datetime-local" name="saiu" value="${paraCampo(P.saiu_em)}"></label></div><label>Motivo<input name="motivo" required minlength="3" maxlength="200" placeholder="Ex.: esqueceu de tocar em Cheguei"></label><p class="dica">Fica marcado como corrigido pelo escritório.</p>`,
        async envia(f) { const iso = (v) => (v ? new Date(v).toISOString() : ''); const ch = f.chegou !== paraCampo(P.chegou_em) ? iso(f.chegou) : '', sa = f.saiu !== paraCampo(P.saiu_em) ? iso(f.saiu) : '';
          await rpc('c10_horario', { p_pedido: P.id, p: { chegou: ch, saiu: sa, motivo: f.motivo } }); await depois('Horário corrigido'); } });
    },
    async c10Link() {
      await emDia(); const P = getP(), c = por('clientes', P.cliente_id);
      const link = linkAssinar(await rpc('c10_assinar_link', { p_pedido: P.id }), location.href); esquece(); desenhar(true);
      janela({ titulo: 'Link para o cliente assinar', botao: c?.telefone ? 'Abrir o WhatsApp' : 'Copiar o link', corpo: `<label>Link<input value="${esc(link)}" readonly></label><p class="dica">Vale 7 dias e só uma vez. Gerar outro cancela este.</p>`,
        async envia() { if (c?.telefone) return zap(c.telefone, msgAssinar({ cliente: c.nome, empresa: S.cfg.nome, numero: P.numero, link })); await navigator.clipboard.writeText(link); toast('Link copiado'); } });
    },
    async c10Guarda(b) { await rpc('c10_guardar', { p_pedido: getP().id, p_lugar: b.dataset.v }); esquece(); desenhar(true); toast(`Guardado em: ${b.dataset.v}`); },
    async c10Lugares() {
      const d = await dados();
      janela({ titulo: 'Lugares da loja', botao: 'Salvar lugares', corpo: `<label>Um por linha, até 10<textarea name="l" rows="6">${esc(d.lugares.join('\n'))}</textarea></label>`,
        async envia(f) { await rpc('c10_config_salvar', { p_espaco: S.espaco, p: { lugares: f.l.split('\n') } }); esquece(); desenhar(true); toast('Lugares salvos'); } });
    },
    async c10Destino(b) { await rpc('c10_destino', { p_peca: b.dataset.id, p_destino: b.getAttribute('aria-pressed') === 'true' ? null : b.dataset.v }); esquece(); desenhar(true); },
    async c10Passar() {
      const d = await dados(), P = getP(), eq = (S.ctx.equipe || []).filter((p) => p.id !== P.responsavel).sort((a, b) => (b.cargo === 'tecnico') - (a.cargo === 'tecnico') || a.nome.localeCompare(b.nome));
      janela({ titulo: `Passar a OS ${P.numero}`, botao: 'Passar a OS', corpo: `<label>Quem vai assumir<select name="para" required><option value="">Escolha</option>${eq.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label>${d.divide && P.responsavel ? `<p>Comissão</p>${chips('como', [['tudo', 'Vai toda para quem assume'], ['meio', 'Metade para cada um']], 'tudo')}` : ''}`,
        async envia(f) { await rpc('c10_passar', { p_pedido: P.id, p_para: f.para, p_como: f.como || 'tudo' }); await depois('OS passada'); } });
    },
  };
  return acoes;
};

// cliques fora da folha do pedido (cilindros e bancada)
if (NAVEGA) {
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-c10]'); if (!b) return; e.preventDefault();
    if (b.dataset.c10 === 'lugar') escolheLugar(b.dataset.id);
    else if (b.dataset.c10 === 'estado') mudaCil(b.dataset.id, { estado: b.dataset.v });
    else if (b.dataset.c10 === 'troquei') troquei(b.dataset.id);
  });
  document.addEventListener('change', (e) => { const id = e.target.dataset?.c10Local; if (id !== undefined) mudaCil(id, { local: e.target.value }); });
}

// ================================================================ exemplo (só refrigeração e assistência)
export async function demo(api, { ESPACO, db }) {
  if (typeof location === 'undefined') return;
  const r = new URLSearchParams(location.search).get('ramo');
  if (r === 'refrigeracao') {
    await api.rpc('c10_config_salvar', { p_espaco: ESPACO, p: { visita: '80', km: '2.5', regioes: [{ nome: 'Centro', valor: 20 }, { nome: 'Zona Norte', valor: 40 }] } });
    const cil = (await db.query('select id from ans_rf_cilindros c where espaco = $1 and ativo and not exists (select 1 from ans_rf_pesagens w where w.cilindro_id = c.id and w.volta_em is null) order by codigo', [ESPACO])).rows;
    if (cil[0]) await api.rpc('c10_cilindro', { p_cilindro: cil[0].id, p: { estado: 'vazio' } });
    await db.query("update ans_rf_pecas set destino = 'descarte' where espaco = $1 and componente ilike '%capacitor%'", [ESPACO]);
  }
  if (r === 'assistencia') {
    const os = (await db.query("select p.id from ans_pedidos p join ans_os_entrada f on f.pedido_id = p.id where p.espaco = $1 and p.etapa in ('fila','fazendo','pronto') order by p.numero", [ESPACO])).rows;
    const l = { 0: 'Bancada', 1: 'Prateleira de prontos', 2: 'Armário' };
    for (const i of [0, 1, 2]) if (os[i]) await api.rpc('c10_guardar', { p_pedido: os[i].id, p_lugar: l[i] });
  }
}
