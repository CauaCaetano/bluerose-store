// Anshar · ramo refrigeração: aparelho em 1 toque na visita, cadastro rápido do aparelho em botões e o PMOC de cada contrato.
// As contas e a folha do PMOC ficam em refrigeracao-regras.js. Quem confere tudo é o banco (21-refrigeracao.sql).
import { esc, ico, hoje, maisDias, dataBR, dataCurta, plural, janela, toast } from './util.js';
import { S, por, pode, tem, carregar } from './ponte.js';
import { papel } from './extra.js';
import { desenhar } from './app.js';
import { ramo } from './perfil.js';
import { TIPOS, BTUS, GASES, MARCAS, LOCAIS, nomeAparelho, fichaAparelho, pmocVencendo, pmocHTML, faltaNoPmoc, rotinasDaVisita, proximaDoContrato } from './refrigeracao-regras.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href="refrigeracao.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="refrigeracao.css">');
const eRefri = () => ramo() === 'refrigeracao';
const vertudo = () => S.ctx.cargo !== 'tecnico' && !S.ctx.so_meus && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const cadastra = () => S.ctx.grava && S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));

// ---------------------------------------------------------------- folha do pedido: o aparelho do cliente em 1 toque
export function campoAparelho(P, ed) {
  if (!eRefri()) return '';
  const eqs = P.cliente_id ? (S.D.equipamentos || []).filter((x) => x.cliente_id === P.cliente_id && (!P.local_id || !x.local_id || x.local_id === P.local_id)) : [], sel = String(P.objeto || '').toLowerCase();
  return `<div class="campo largo2 rf-apar"><span class="rot" id="rf-ap">Aparelho</span>
    ${!P.cliente_id ? '<p class="dica">Escolha o cliente para ver os aparelhos dele.</p>' : eqs.length || (ed && cadastra()) ? `<div class="rf-chips" role="group" aria-labelledby="rf-ap">${eqs.map((e) => { const f = fichaAparelho(e.extra); return `<button type="button" class="rf-chip" data-a="aparTroca" data-n="${esc(e.nome)}" aria-pressed="${e.nome.toLowerCase() === sel}" ${ed ? '' : 'disabled'}><b>${esc(e.nome)}</b>${f ? `<small>${esc(f)}</small>` : ''}</button>`; }).join('')}${ed && cadastra() ? `<button type="button" class="rf-chip rf-novo" data-a="aparNovo">${ico('mais')}<b>Cadastrar aparelho</b><small>Tipo, BTU e gás em botões</small></button>` : ''}</div>` : '<p class="dica">Este cliente ainda não tem aparelho cadastrado.</p>'}
    <label class="rf-outro">${eqs.length ? 'Ou escreva' : 'Aparelho, se quiser escrever'}<input data-p="objeto" maxlength="160" value="${esc(P.objeto)}" placeholder="Opcional" ${ed ? '' : 'disabled'}></label></div>`;
}
const grupo = (nome, legenda, l, marcado, naoSei = true) => `<fieldset class="rf-esc"><legend>${legenda}</legend><div class="rf-chips">${naoSei ? `<label class="rf-chip"><input type="radio" name="${nome}" value="" class="so-leitor" ${!marcado ? 'checked' : ''}><span>Não sei</span></label>` : ''}${l.map((x) => `<label class="rf-chip"><input type="radio" name="${nome}" value="${esc(x)}" class="so-leitor" ${x === marcado ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div></fieldset>`;
// cadastro rápido: só toques. O nome sai sozinho ("Split 12.000 BTU (Sala)")
export function novoAparelho(cliente, local, depois) {
  if (!cliente) throw new Error('Escolha o cliente primeiro.');
  const j = janela({ titulo: 'Cadastrar aparelho', largo: true, botao: 'Cadastrar aparelho', corpo: `<p class="rf-nome" aria-live="polite">Vai ficar: <b data-rf-nome>${esc(nomeAparelho({ tipo: TIPOS[0], btu: '12.000' }))}</b></p>
    ${grupo('tipo', 'Tipo', TIPOS, TIPOS[0], false)}${grupo('btu', 'Capacidade (BTU)', BTUS, '12.000')}${grupo('gas', 'Gás', GASES, 'R-410A')}
    ${grupo('local', 'Onde está', LOCAIS, '')}<label>Outro lugar<input name="local_txt" maxlength="60" placeholder="Ex.: quarto do casal, sala 2"></label>
    ${grupo('marca', 'Marca', MARCAS, '')}${grupo('meses', 'Higienizar a cada', ['3 meses', '6 meses', '12 meses'], '6 meses', false)}`,
  async envia(d) {
    const x = { tipo: d.tipo, btu: d.btu, gas: d.gas, local: d.local_txt.trim() || d.local }, nome = nomeAparelho(x), m = parseInt(d.meses, 10) || 6;
    const extra = Object.fromEntries(Object.entries(x).filter(([, v]) => v));
    await S.api.inserir('equipamentos', { cliente_id: cliente, nome, marca: d.marca || null, revisar_meses: m, proxima: maisDias(hoje(), m * 30), extra, ...(local ? { local_id: local } : {}) });
    await carregar('extras'); toast('Aparelho cadastrado'); depois?.(nome);
  } });
  const poe = () => { const f = new FormData(j.d.querySelector('form')); j.d.querySelector('[data-rf-nome]').textContent = nomeAparelho({ tipo: f.get('tipo'), btu: f.get('btu'), local: String(f.get('local_txt') || '').trim() || f.get('local') }); };
  j.d.addEventListener('change', poe); j.d.addEventListener('input', poe);
}
// ações da folha do pedido (t-pedidos.js): poe(nome) troca o aparelho e marca que tem mudança para salvar
export const acoesAparelho = (P, poe) => ({
  aparTroca(b) { const p = P(), n = b.dataset.n; poe(String(p.objeto || '').toLowerCase() === n.toLowerCase() ? '' : n); },
  aparNovo() { const p = P(); novoAparelho(p.cliente_id, p.local_id, poe); },
});

// ---------------------------------------------------------------- Administração, Empresa: responsável técnico do PMOC
// na refrigeração entra no lugar do bloco da dedetização (os campos são os mesmos); com licença sanitária preenchida, fica o outro
export function camposPmoc(c) {
  if (!eRefri() || c.licenca_sanitaria) return '';
  return `<fieldset class="rf-resp"><legend>Para o PMOC</legend><div class="dois"><label>Responsável técnico<input name="resp_tecnico" maxlength="120" value="${esc(c.resp_tecnico || '')}" placeholder="Nome do engenheiro ou técnico"></label><label>Registro no conselho<input name="resp_registro" maxlength="80" value="${esc(c.resp_registro || '')}" placeholder="Ex.: CREA-SP 5061234567 ou CFT 123456"></label></div><p class="dica">Sai no plano PMOC impresso de cada contrato.</p></fieldset>`;
}
export const pmocDados = (d) => (d.licenca_sanitaria !== undefined || d.resp_tecnico === undefined ? {} : Object.fromEntries(['resp_tecnico', 'resp_registro'].map((k) => [k, String(d[k] ?? '').trim() || null])));

// ---------------------------------------------------------------- o plano PMOC de um contrato: ver, completar e imprimir
export async function abrirPmoc(id) {
  const o = await S.api.rpc('pmoc_plano', { p_contrato: id }), k = o.contrato, x = o.pmoc || {}, falta = faltaNoPmoc(o), h = pmocHTML(o), muda = S.ctx.grava && pode('vender');
  const j = janela({ titulo: `PMOC do contrato ${k.numero}`, largo: true, botao: '', corpo: `<div class="rf-acoes"><button type="button" class="bt bt-pri" data-pm="papel">${ico('imprimir')}Imprimir ou salvar em PDF</button>${muda ? `<button type="button" class="bt" data-pm="dados">Dados do PMOC</button>` : ''}${muda && k.situacao === 'ativo' ? `<button type="button" class="link" data-pm="rotinas">Pôr as rotinas na lista de cada visita</button>` : ''}</div>
    ${falta.length ? `<div class="serv-alerta rf-falta"><b>Para o plano sair completo:</b><ul>${falta.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>${!o.empresa?.resp_tecnico && pode('admin') ? '<a class="link" href="#/ajustes?aba=empresa">Pôr o responsável técnico</a>' : ''}</div>` : ''}
    <div class="rf-previa" data-sem-termos>${h}</div>` });
  j.d.querySelectorAll('a[href^="#/"]').forEach((a) => a.addEventListener('click', () => j.fecha()));
  j.d.querySelectorAll('[data-pm]').forEach((b) => { b.onclick = () => ({
    papel: () => papel(h),
    dados: () => { j.fecha(); janela({ titulo: `Dados do PMOC, contrato ${k.numero}`, botao: 'Salvar', corpo: `<div class="dois"><label>Nº da ART ou TRT<input name="art" maxlength="60" value="${esc(x.art || '')}" placeholder="Ex.: 2620251234567"></label><label>Área climatizada<input name="area" maxlength="40" value="${esc(x.area || '')}" placeholder="Ex.: 180 m²"></label></div><div class="dois"><label>Ocupantes (pessoas no local)<input name="ocupantes" inputmode="numeric" maxlength="6" value="${esc(x.ocupantes ?? '')}"></label></div><label>Observação que sai no plano<textarea name="obs" rows="3" maxlength="1000">${esc(x.obs || '')}</textarea></label>`,
      async envia(d) { await S.api.rpc('pmoc_salvar', { p_contrato: k.id, p: d }); toast('Dados do PMOC salvos'); abrirPmoc(k.id).catch((e) => toast(e.message, 'erro')); } }); },
    rotinas: async () => { const l = rotinasDaVisita(k.cada_meses); try { await S.api.rpc('pmoc_salvar', { p_contrato: k.id, p: { lista: l } }); toast(`${plural(l.length, 'rotina entrou', 'rotinas entraram')} na lista das próximas visitas`); } catch (e) { toast(e.message, 'erro'); } },
  })[b.dataset.pm](); });
}
// botão do PMOC no contrato (novo-servicos.js)
export const botaoPmoc = (k) => (eRefri() || /pmoc/i.test(k.titulo || '') ? `<button type="button" class="bt" data-k="pmoc">${ico('imprimir')}Plano PMOC</button>` : '');

// ---------------------------------------------------------------- tela PMOC: o que vence primeiro e o plano de cada contrato
let M = { l: null, vez: 0 };
async function lerPmoc() { const v = ++M.vez, r = await S.api.rpc('contratos_painel', { p_espaco: S.espaco, p_texto: null, p_situacao: 'ativo' }); if (v !== M.vez) return; M.l = r.lista || []; if (location.hash.startsWith('#/pmoc')) desenhar(true); }
const quando = (k) => (k.prox ? `${dataBR(k.prox)}${k.falta != null ? `<small class="${k.falta < 0 ? 'tarde' : ''}">${k.falta < 0 ? `atrasada ${plural(-k.falta, 'dia', 'dias')}` : k.falta === 0 ? 'hoje' : `em ${plural(k.falta, 'dia', 'dias')}`}</small>` : ''}` : '<span class="nada">sem visita</span>');
const pmocT = {
  entra() { M.l = null; if (tem('agenda') && vertudo()) lerPmoc().catch((e) => toast(e.message, 'erro')); },
  render() {
    const cab = `<header class="cab"><div><h1>PMOC</h1><p>O plano de manutenção de cada contrato, pronto para imprimir. Em cima, o que vence primeiro.</p></div><div class="cab-dir"><a class="bt" href="#/contratos">Contratos</a></div></header>`;
    if (!tem('agenda')) return `${cab}<div class="vazio"><p>O PMOC sai dos contratos de manutenção, que fazem parte do plano Equipe.</p>${pode('dono') ? '<a class="bt bt-pri" href="#/ajustes?aba=plano">Ver os planos</a>' : ''}</div>`;
    if (!vertudo()) return `${cab}<p class="vazio">O PMOC é de quem cuida dos contratos. As suas visitas estão na agenda.</p>`;
    if (!M.l) return `${cab}<p class="nada">Buscando os contratos…</p>`;
    const h = hoje(), v = pmocVencendo(M.l, h), em = new Set(M.l.flatMap((k) => k.equipamentos || [])), clis = new Set(M.l.filter((k) => !(k.equipamentos || []).length).map((k) => k.cliente_id));
    const aps = (S.D.equipamentos || []).filter((e) => e.proxima && e.proxima <= maisDias(h, 30) && !em.has(e.id) && !clis.has(e.cliente_id)).sort((a, b) => a.proxima.localeCompare(b.proxima));
    const linha = (k) => `<tr><td>${k.numero}</td><td><b>${esc(k.cliente)}</b>${k.local_nome ? `<small>${esc(k.local_nome)}</small>` : ''}</td><td>${esc(k.titulo)}</td><td>${quando(k)}</td><td>${k.motivo ? `<span class="etq ${k.atrasada ? 'serv-atr' : 'serv-vence'}">${esc(k.motivo)}</span>` : '<span class="etq e-concluido">Em dia</span>'}${k.vence && k.atrasada ? `<small>termina ${dataCurta(k.vence)}</small>` : ''}</td><td><button class="bt bt-mini" data-a="pmocAbre" data-id="${k.id}">${ico('imprimir')}Plano PMOC</button></td></tr>`;
    const cabT = '<thead><tr><th>Nº</th><th>Cliente</th><th>O que cobre</th><th>Próxima visita</th><th>Situação</th><th><span class="so-leitor">Plano</span></th></tr></thead>';
    const resto = M.l.filter((k) => !v.some((y) => y.id === k.id)).map((k) => ({ ...k, prox: proximaDoContrato(k) })).sort((a, b) => (a.prox || '9').localeCompare(b.prox || '9'));
    return `${cab}<div class="tres-n"><div><b class="${v.filter((k) => k.atrasada).length ? 'deve' : ''}">${v.filter((k) => k.atrasada).length}</b><span>com visita atrasada</span></div><div><b>${v.filter((k) => !k.atrasada).length}</b><span>vencem em 30 dias</span></div><div><b>${M.l.length}</b><span>contratos ativos</span></div><div><b class="${aps.length ? 'deve' : ''}">${aps.length}</b><span>aparelhos fora de contrato para higienizar</span></div></div>
    <section class="bloco-p"><h2>PMOC vencendo <span>${v.length}</span></h2>${v.length ? `<div class="rola"><table class="tab serv-tab">${cabT}<tbody>${v.map(linha).join('')}</tbody></table></div>` : '<p class="vazio">Nada vence nos próximos 30 dias.</p>'}</section>
    ${resto.length ? `<section class="bloco-p"><h2>Os outros contratos <span>${resto.length}</span></h2><div class="rola"><table class="tab serv-tab">${cabT}<tbody>${resto.map(linha).join('')}</tbody></table></div></section>` : ''}
    ${aps.length ? `<section class="bloco-p"><h2>Aparelhos fora de contrato <span>${aps.length}</span></h2><p class="dica">Higienização chegando nos próximos 30 dias. Bom motivo para oferecer um contrato.</p><div class="rola"><table class="tab"><thead><tr><th>Aparelho</th><th>Cliente</th><th>Higienizar até</th></tr></thead><tbody>${aps.slice(0, 100).map((e) => `<tr><td>${esc(e.nome)}${fichaAparelho(e.extra) ? `<small>${esc(fichaAparelho(e.extra))}</small>` : ''}</td><td><a href="#/cliente/${e.cliente_id}">${esc(por('clientes', e.cliente_id)?.nome || '')}</a></td><td class="${e.proxima < h ? 'tarde' : ''}">${dataBR(e.proxima)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
  },
  acoes: { pmocAbre(b) { return abrirPmoc(b.dataset.id); } },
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
  }
  // hoje, para testar sem internet (entre como Jonas, técnico): duas visitas com lista de conferência
  for (const [h, titulo, c, n, lista] of [['08:30', 'Higienização de 2 splits', 'Escola Girassol', 'Limpeza de split', ['Lavar os filtros', 'Limpar bandeja e dreno', 'Aplicar bactericida', 'Medir a temperatura de saída', 'Foto do antes e do depois']], ['14:00', 'Manutenção preventiva da câmara fria', 'Mercado Bom Dia', 'Visita técnica', ['Limpar o condensador', 'Conferir a vedação da porta', 'Medir a temperatura interna', 'Conferir o degelo']]])
    await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { titulo, tipo: 'servico', etapa: 'fila', cliente_id: C[c], responsavel: T1, agendado: em(0, h), duracao: 120, garantia_dias: 90, itens: [li(n)], lista: lista.map((t) => ({ t })) } });
}
