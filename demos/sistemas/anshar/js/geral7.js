// Anshar · geral, parte 7 (43-geral7.sql): mudanças em dinheiro, ocupação da agenda, contratos mês a mês, serviços sem nota,
// km e divisão da comissão no pedido, e a explicação do plano. Contas e textos sem tela: geral7-regras.js.
import { esc, ico, brl, hoje, maisDias, dataBR, dataCurta, horaBR, janela, toast, plural } from './util.js';
import { S, pode, tem, amigavel, nomePessoa } from './ponte.js';
import { desenhar } from './app.js';
import { somaSemana } from './jornada-lei.js';
import { ocupacao, horas, DIAS, textoNota, oQue, valorTxt } from './geral7-regras.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="geral7.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'geral7.css'; document.head.append(l); }

const aqui = (h) => location.hash.startsWith('#/' + h);
const cab = (t, dica, dir = '') => `<header class="cab"><div><h1>${t}</h1>${dica ? `<p class="dica">${dica}</p>` : ''}</div>${dir ? `<div class="cab-dir">${dir}</div>` : ''}</header>`;
const esperando = (t, st) => `${cab(t)}<p class="vazio">${st.erro ? esc(st.erro) : 'Carregando…'}</p>`;
const ler = (st, rota, f) => async () => { st.erro = ''; try { st.d = await f(); } catch (e) { st.erro = amigavel ? amigavel(e) : e.message; st.d = null; } if (aqui(rota)) desenhar(true); };
const tabela = (cols, linhas) => `<div class="rola"><table class="tab g7-tab"><thead><tr>${cols.map(([n, d]) => `<th${d ? ' class="d"' : ''}>${n}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((v, i) => `<td${cols[i][1] ? ' class="d"' : ''} data-l="${cols[i][0]}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const linhaHist = (h) => [`${dataCurta(h.em)} ${horaBR(h.em)}`, esc(h.quem), `${oQue(h)}<small>${h.pedido_id ? `<a href="#/pedido/${esc(h.pedido_id)}">${esc(h.rotulo)}</a>` : esc(h.rotulo)}</small>`,
  h.campo === 'estorno' || h.campo === 'apagou' || h.campo === 'tirou' ? `${esc(valorTxt(h, h.de, brl))}` : `${esc(valorTxt(h, h.de, brl)) || 'vazio'} → <b>${esc(valorTxt(h, h.para, brl)) || 'vazio'}</b>`];
const COLS_H = [['Quando'], ['Quem'], ['O que mudou'], ['De → para', 1]];

// ================================================================ 1 · mudanças em dinheiro
const HD = { d: null, erro: '' };
const lerHD = ler(HD, 'mudancas-dinheiro', () => S.api.rpc('hist_dinheiro', { p_espaco: S.espaco, p_limite: 500 }));
const mudancas = {
  entra() { HD.d = null; if (pode('gestao')) lerHD(); },
  render() {
    const T = 'Mudanças em dinheiro';
    if (!pode('gestao')) return `${cab(T)}<p class="vazio">Este histórico é só para a gestão.</p>`;
    if (!HD.d) return esperando(T, HD);
    return `${cab(T, 'Quem mudou valor, vencimento, forma, preço ou total, quando e de quanto para quanto. Estornos e exclusões também. Ninguém apaga esta lista.')}
    ${HD.d.length ? tabela(COLS_H, HD.d.map(linhaHist)) : '<p class="vazio">Nada foi mudado ainda.</p>'}`;
  },
};

// ================================================================ 4 · ocupação da agenda
const segundaDe = (d) => maisDias(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7));
const OC = { d: null, erro: '', seg: segundaDe(hoje()) };
const lerOC = ler(OC, 'ocupacao', () => S.api.rpc('ocupacao', { p_espaco: S.espaco, p_segunda: OC.seg }));
function pessoaHTML(p) {
  const o = ocupacao(p, OC.d.segunda, OC.d.padrao), gestor = pode('gestao') && S.ctx.grava;
  const bt = gestor ? `<button class="link" data-a="g7jornada" data-id="${esc(p.usuario)}">${p.jornada ? 'Jornada própria' : 'Mudar jornada'}</button>` : '';
  if (!o) return `<section class="bloco-p"><h2>${esc(p.nome)}</h2><p class="nada">Sem jornada cadastrada. ${bt}</p></section>`;
  return `<section class="bloco-p g7-pessoa"><h2>${esc(p.nome)} <span>${o.pct}%</span></h2>
    <progress max="100" value="${Math.min(o.pct, 100)}" aria-label="Ocupação de ${esc(p.nome)}"></progress>
    <p class="dica">${horas(o.ocupado)} marcadas de ${horas(o.total)} da jornada${o.fora ? `, mais ${horas(o.fora)} fora da jornada` : ''}. ${bt}</p>
    <ul class="g7-dias">${o.dias.map((d) => `<li><b>${DIAS[d.semana]} ${dataCurta(d.dia)}</b><span>${d.trabalha ? `${horas(d.ocupado)} de ${horas(d.cabe)}` : `fora da jornada: ${horas(d.fora)}`}</span>
      <small>${d.buracos.length ? `Livre: ${d.buracos.map(([a, b]) => `${a} às ${b}`).join(', ')}` : d.trabalha ? 'Sem buraco' : ''}</small></li>`).join('')}</ul></section>`;
}
function jornada(usuario) {
  const p = usuario ? OC.d.pessoas.find((x) => x.usuario === usuario) : null, j = (p ? p.jornada : OC.d.padrao) || { dias: [1, 2, 3, 4, 5], ini: '08:00', fim: '17:00', pausa_ini: '12:00', pausa_fim: '13:00' };
  janela({ titulo: p ? `Jornada de ${p.nome}` : 'Jornada padrão da empresa', botao: 'Salvar jornada', corpo: `<fieldset class="g7-semana"><legend>Dias de trabalho</legend>${DIAS.map((n, i) => `<label><input type="checkbox" name="d${i}" ${j.dias.includes(i) ? 'checked' : ''}> ${n}</label>`).join('')}</fieldset>
    <div class="dois"><label>Começa<input type="time" name="ini" value="${j.ini}" required></label><label>Termina<input type="time" name="fim" value="${j.fim}" required></label></div>
    <div class="dois"><label>Almoço de<input type="time" name="pausa_ini" value="${j.pausa_ini || ''}"></label><label>até<input type="time" name="pausa_fim" value="${j.pausa_fim || ''}"></label></div>
    <p class="g7-soma" role="status"></p>
    ${p ? '<p class="dica">Desmarque todos os dias para essa pessoa voltar à jornada padrão.</p>' : '<p class="dica">Vale para quem não tem jornada própria.</p>'}`,
    envia: async (f) => { await S.api.rpc('jornada_salvar', { p_espaco: S.espaco, p_usuario: usuario || null, p: { dias: DIAS.map((_, i) => i).filter((i) => f['d' + i]).map(String), ini: f.ini, fim: f.fim, pausa_ini: f.pausa_ini, pausa_fim: f.pausa_fim } }); toast('Jornada salva'); await lerOC(); } });
  const f = document.querySelector('.g7-semana')?.closest('form'), s = f?.querySelector('.g7-soma'); if (!s) return;
  const soma = () => { const r = somaSemana({ dias: DIAS.map((_, i) => i).filter((i) => f['d' + i].checked), ini: f.ini.value, fim: f.fim.value, pausa_ini: f.pausa_ini.value, pausa_fim: f.pausa_fim.value }, hoje()); s.innerHTML = r ? `<b>${r.texto}</b>${r.avisos.map((a) => ` <span>${a}</span>`).join('')}` : ''; };
  f.addEventListener('input', soma); soma();
}
const semana = {
  entra() { OC.d = null; lerOC(); },
  render() {
    const T = 'Ocupação da agenda';
    if (!OC.d) return esperando(T, OC);
    const d = OC.d, gestor = pode('gestao') && S.ctx.grava;
    return `${cab(T, 'Horas marcadas contra a jornada, por pessoa, e os horários livres. Conta pelo responsável do pedido e pela duração marcada.', gestor ? '<button class="bt" data-a="g7jornada" data-id="">Jornada padrão</button>' : '')}
    <div class="filtros"><button class="bt" data-a="g7sem" data-v="-7">Semana anterior</button><b>${dataBR(d.segunda)} a ${dataBR(maisDias(d.segunda, 6))}</b><button class="bt" data-a="g7sem" data-v="7">Próxima semana</button></div>
    ${!d.padrao && gestor ? '<p class="aviso-p">Cadastre a jornada padrão para ver a ocupação.</p>' : ''}
    <div class="g7-grade">${d.pessoas.map(pessoaHTML).join('') || '<p class="vazio">Ninguém com serviço marcado nesta semana.</p>'}</div>`;
  },
  acoes: { g7jornada(b) { jornada(b.dataset.id); }, g7sem(b) { OC.seg = maisDias(OC.seg, Number(b.dataset.v)); OC.d = null; desenhar(true); lerOC(); } },
};

// ================================================================ 5 · contratos mês a mês
const CM = { d: null, erro: '', mes: '' };
const lerCM = ler(CM, 'contratos-meses', () => S.api.rpc('contratos_meses', { p_espaco: S.espaco, p_meses: 6 }));
const nomeMes = (m) => new Date(m + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const meses = {
  entra() { CM.d = null; CM.mes = ''; if (pode('financeiro')) lerCM(); },
  render() {
    const T = 'Contratos mês a mês';
    if (!pode('financeiro')) return `${cab(T)}<p class="vazio">Esta tela é de quem cuida do Financeiro.</p>`;
    if (!CM.d) return esperando(T, CM);
    const L = CM.d.meses, m = L.find((x) => x.mes === CM.mes) || L[0];
    return `${cab(T, 'O que os contratos deveriam render em cada mês, o que entrou e as visitas feitas para o cliente por fora do contrato.')}
    ${tabela([['Mês'], ['Previsto', 1], ['Recebido', 1], ['Falta', 1], ['Visitas extras', 1], ['', 1]], L.map((x) => [esc(nomeMes(x.mes)), brl(x.previsto), brl(x.recebido), brl(Math.max(0, x.previsto - x.recebido)), x.extras.length, `<button class="link" data-a="g7mes" data-v="${x.mes}" aria-pressed="${x.mes === m.mes}">Ver detalhes</button>`]))}
    <section class="bloco-p"><h2>Contratos em ${esc(nomeMes(m.mes))}</h2>${m.contratos.length ? tabela([['Contrato'], ['Cliente'], ['Previsto', 1], ['Recebido', 1]], m.contratos.map((c) => [`${c.numero} ${esc(c.titulo)}`, esc(c.cliente), brl(c.previsto), brl(c.recebido)])) : '<p class="nada">Sem mensalidade neste mês.</p>'}</section>
    <section class="bloco-p"><h2>Visitas extras fora do contrato</h2>${m.extras.length ? tabela([['Pedido'], ['Cliente'], ['Valor', 1]], m.extras.map((x) => [`<a href="#/pedido/${esc(x.id)}">${x.numero} ${esc(x.titulo)}</a>`, esc(x.cliente), brl(x.total)])) : '<p class="nada">Nenhuma.</p>'}</section>`;
  },
  acoes: { g7mes(b) { CM.mes = b.dataset.v; desenhar(true); } },
};

// ================================================================ 6 · serviços entregues sem nota
const SN = { d: null, erro: '' };
const lerSN = ler(SN, 'sem-nota', () => S.api.rpc('sem_nota', { p_espaco: S.espaco, p_dias: 90 }));
async function copiar(txt) {
  try { await navigator.clipboard.writeText(txt); toast('Dados copiados. Cole onde você emite a nota.'); }
  catch { janela({ titulo: 'Dados para a nota', botao: 'Fechar', corpo: `<p class="dica">Selecione e copie.</p><textarea rows="8" readonly>${esc(txt)}</textarea>`, envia: async () => {} }); }
}
const semNota = {
  entra() { SN.d = null; lerSN(); },
  render() {
    const T = 'Serviços sem nota';
    if (!SN.d) return esperando(T, SN);
    return `${cab(T, 'Entregues nos últimos 90 dias sem número de nota anotado. O Anshar junta os dados; você emite a nota onde já emite e anota o número aqui.')}
    ${SN.d.length ? tabela([['Pedido'], ['Cliente'], ['Valor', 1], ['', 1]], SN.d.map((x) => [`<a href="#/pedido/${esc(x.id)}">${x.numero} ${esc(x.titulo)}</a><small>${dataBR(x.dia)}</small>`, `${esc(x.cliente || 'Sem cliente')}<small>${esc(x.documento || 'sem CPF/CNPJ')}</small>`, brl(x.total),
      `<span class="g7-bts"><button class="bt bt-mini" data-a="g7copia" data-id="${esc(x.id)}">Copiar dados para a nota</button>${S.ctx.grava ? `<button class="bt bt-mini" data-a="g7num" data-id="${esc(x.id)}">Anotar número</button>` : ''}</span>`])) : '<p class="vazio">Nenhum serviço entregue esperando nota.</p>'}`;
  },
  acoes: {
    g7copia(b) { return copiar(textoNota(SN.d.find((x) => x.id === b.dataset.id), brl)); },
    g7num(b) {
      const x = SN.d.find((y) => y.id === b.dataset.id);
      janela({ titulo: `Número da nota do pedido ${x.numero}`, botao: 'Anotar', corpo: '<label>Número da nota<input name="n" maxlength="30" required></label>', envia: async (f) => { await S.api.rpc('nota_prefeitura', { p_pedido: x.id, p_numero: f.n }); toast('Número anotado'); await lerSN(); } });
    },
  },
};

// ================================================================ no pedido: km, divisão da comissão e mudanças de valor
const PD = {};
const chave = (P) => `${P.id}|${P.total}|${P.etapa}|${P.desconto}`;
async function lerPedido(P) {
  const k = chave(P), d = PD[P.id] = { k };
  const tenta = async (n, f) => { try { d[n] = await f(); } catch (e) { console.warn('%s:', n, e.message); } };
  await Promise.all([tenta('km', () => S.api.rpc('km_pedido', { p_pedido: P.id })),
    pode('gestao') ? tenta('hist', () => S.api.rpc('hist_dinheiro', { p_espaco: S.espaco, p_pedido: P.id })) : null,
    podeDividir() ? tenta('partes', () => S.api.listar('comissao_partes', { eq: { pedido_id: P.id } })) : null]);
  if (aqui('pedido/' + P.id)) desenhar(true);
}
const podeDividir = () => pode('gestao') && pode('financeiro') && tem('comissao');
export function blocoG7(P) {
  if (!P?.id || P.etapa === 'cancelado' || P.etapa === 'orcamento') return '';
  if (PD[P.id]?.k !== chave(P)) lerPedido(P);
  const d = PD[P.id] || {}, k = d.km, grava = S.ctx.grava;
  const km = k ? `<p>${k.km ? `<b>${String(Number(k.km)).replace('.', ',')} km</b> rodados${k.custo != null ? `, custo de ${brl(k.custo)}` : ''}` : '<span class="nada">Km não anotado</span>'}
    ${grava && pode('mover') ? '<button class="link" data-a="g7km">Anotar km</button>' : ''}${k.ve_custo && k.valor_km == null && grava && pode('gestao') ? ' <button class="link" data-a="g7kmValor">Cadastrar valor do km</button>' : ''}</p>` : '';
  const com = podeDividir() && d.partes ? `<p>Comissão: ${d.partes.length ? d.partes.map((x) => `${esc(nomePessoa(x.usuario))} ${String(Number(x.parte)).replace('.', ',')}%`).join(' · ') : 'toda para o responsável'}
    ${grava ? '<button class="link" data-a="g7divide">Dividir entre técnicos</button>' : ''}</p>` : '';
  const h = d.hist?.length ? `<details><summary>Mudanças de valor neste pedido (${d.hist.length})</summary>${tabela(COLS_H, d.hist.map(linhaHist))}</details>` : '';
  return km || com || h ? `<section class="bloco g7-bloco">${km}${com}${h}</section>` : '';
}
export const acoesG7 = (getP) => ({
  g7km() {
    const P = getP(), k = PD[P.id]?.km;
    janela({ titulo: 'Quilômetros deste serviço', botao: 'Salvar km', corpo: `<label>Km rodados (ida e volta)<input name="km" type="number" min="0" max="100000" step="0.1" inputmode="decimal" value="${k?.km ?? ''}"></label><p class="dica">Deixe vazio para tirar.</p>`,
      envia: async (f) => { await S.api.rpc('km_anotar', { p_pedido: P.id, p_km: f.km ? Number(String(f.km).replace(',', '.')) : null }); toast('Km anotado'); delete PD[P.id]; desenhar(true); } });
  },
  g7kmValor() {
    const P = getP();
    janela({ titulo: 'Valor do quilômetro', botao: 'Salvar', corpo: '<label>Quanto custa 1 km (R$)<input name="v" type="number" min="0" max="1000" step="0.01" inputmode="decimal" required></label><p class="dica">Some combustível e desgaste do carro. Vale para os próximos km anotados e para os que ainda não tinham valor.</p>',
      envia: async (f) => { await S.api.rpc('km_valor', { p_espaco: S.espaco, p_valor: Number(String(f.v).replace(',', '.')) }); toast('Valor do km salvo'); delete PD[P.id]; desenhar(true); } });
  },
  g7divide() {
    const P = getP(), atuais = PD[P.id]?.partes || [], L = atuais.length ? atuais : [{ usuario: P.responsavel, parte: 100 }], n = Math.max(3, L.length);
    janela({ titulo: `Dividir a comissão do pedido ${P.numero}`, botao: 'Salvar divisão', corpo: `<p class="dica">As partes somam 100%. A porcentagem de cada serviço fica nas regras da tela Comissões.</p>${Array.from({ length: n }, (_, i) => `<div class="dois"><label>Pessoa<select name="u${i}"><option value="">Ninguém</option>${S.ctx.equipe.map((p) => `<option value="${p.id}" ${p.id === L[i]?.usuario ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label><label>Parte (%)<input name="p${i}" type="number" min="0" max="100" step="0.01" inputmode="decimal" value="${L[i]?.parte ?? ''}"></label></div>`).join('')}
      <label class="caixinha"><input type="checkbox" name="tira"><span>Tirar a divisão<small>A comissão volta toda para o responsável.</small></span></label>`,
      envia: async (f) => { const partes = f.tira ? [] : Array.from({ length: n }, (_, i) => i).filter((i) => f['u' + i]).map((i) => ({ usuario: f['u' + i], parte: Number(String(f['p' + i]).replace(',', '.')) })); await S.api.rpc('dividir_comissao', { p_pedido: P.id, p_partes: partes }); toast(partes.length ? 'Comissão dividida' : 'Divisão tirada'); delete PD[P.id]; desenhar(true); } });
  },
});

// ================================================================ 7 · como funciona o plano (só o que o sistema faz)
export function planoG7() {
  const lim = S.ctx.limite >= 1000000 ? 0 : S.ctx.limite;
  return `<section class="bloco-p g7-plano"><h2>Como funciona o plano</h2>
    <h3>Quem conta nas pessoas</h3><ul><li>Toda conta da empresa conta: a principal, administradores, gerentes, equipe e técnicos. Convite enviado e ainda não aceito também ocupa vaga.</li>
    <li>Tirar o acesso de alguém libera a vaga. O que a pessoa fez continua no sistema. Clientes não contam.</li>
    <li>${lim ? `O seu plano vai até ${plural(lim, 'conta', 'contas')}. Se a equipe passar disso (ao mudar para um plano menor, por exemplo), gravam a conta principal e depois as contas mais antigas, até o limite; as outras só consultam.` : 'O seu plano não tem limite de contas.'}</li></ul>
    <h3>Quando o teste acaba ou o pagamento vence</h3><ul><li>O sistema para de gravar: não dá para criar nem mudar pedido, cliente, venda ou lançamento.</li>
    <li>Ver continua liberado, e baixar os seus dados também, em <a href="#/ajustes?aba=exportar">Importar e exportar</a>.</li><li>Com o pagamento em dia, a gravação volta.</li></ul></section>`;
}

// ================================================================ rotas, menus e demonstração
export const rotas = { 'mudancas-dinheiro': ['Mudanças em dinheiro', 'repete', mudancas], ocupacao: ['Ocupação da agenda', 'resultado', semana, 'agenda'], 'contratos-meses': ['Contratos mês a mês', 'contas', meses, 'fixos'], 'sem-nota': ['Serviços sem nota', 'baixar', semNota] };
const M = { muda: ['mudancas-dinheiro', 'Mudanças em dinheiro', 'repete'], ocup: ['ocupacao', 'Ocupação da agenda', 'resultado', 'agenda'], mes: ['contratos-meses', 'Contratos mês a mês', 'contas', 'fixos'], nota: ['sem-nota', 'Serviços sem nota', 'baixar'] };
export const menu = [M.ocup, M.nota];
export const financeiro = { rotas: {}, menu: [M.mes, M.nota, M.muda] };
export const admin = { rotas: {}, menu: [M.muda] };

export async function demo(api, { ESPACO, id, db }) {
  const dono = id(9, 0), H = hoje();
  const como = async (sql, a = []) => { await db.query("select set_config('app.uid', $1, false)", [dono]); try { return (await db.query(sql, a)).rows; } finally { await db.query("select set_config('app.uid', '', false)"); } };
  const parte = async (nome, f) => { try { await f(); } catch (e) { console.warn('Exemplo geral 7, %s:', nome, e.message); } };
  // o que a montagem do exemplo mexeu por dentro não é mudança de ninguém
  await db.query("select set_config('ans.limpando', '1', false)");
  // meses passados dos contratos: quase todos pagos em dia, um de novembro ainda em aberto
  await parte('contratos pagos', () => db.query("update ans_lancamentos l set pago_em = l.vencimento, forma = 'pix' where l.espaco = $1 and l.tipo = 'entrada' and l.pago_em is null and l.estorno_de is null and l.fixo_id in (select fixo_id from ans_contratos where espaco = $1) and l.vencimento < $2 and l.id not in (select x.id from ans_lancamentos x join ans_contratos k on k.fixo_id = x.fixo_id where x.espaco = $1 and x.vencimento < $2 and x.pago_em is null order by x.vencimento desc, x.valor limit 1)", [ESPACO, H.slice(0, 8) + '01']));
  await db.query('delete from ans_hist_dinheiro where espaco = $1', [ESPACO]); await db.query("select set_config('ans.limpando', '', false)");
  await parte('jornada', () => como('select ans_jornada_salvar($1, null, $2::jsonb)', [ESPACO, JSON.stringify({ dias: ['1', '2', '3', '4', '5'], ini: '08:00', fim: '17:00', pausa_ini: '12:00', pausa_fim: '13:00' })]));
  await parte('km', async () => {
    await como('select ans_km_valor($1, 1.2)', [ESPACO]);
    const os = (await db.query("select id from ans_pedidos where espaco = $1 and tipo = 'servico' and etapa in ('concluido','fila','fazendo') order by criado desc limit 8", [ESPACO])).rows;
    for (const [i, p] of os.entries()) await como('select ans_km_anotar($1, $2)', [p.id, [18, 32, 7.5, 24][i % 4]]);
  });
  await parte('mudanças', async () => {
    const [l] = (await db.query("select id from ans_lancamentos where espaco = $1 and tipo = 'entrada' and pago_em is null and estorno_de is null order by criado limit 1", [ESPACO])).rows;
    if (l) await como('update ans_lancamentos set vencimento = $2 where id = $1', [l.id, maisDias(H, 10)]);
    const [i] = (await db.query("select id, preco from ans_itens where espaco = $1 and tipo = 'servico' and ativo order by criado limit 1", [ESPACO])).rows;
    if (i) await como('update ans_itens set preco = $2 where id = $1', [i.id, Number(i.preco) + 20]);
  });
}
