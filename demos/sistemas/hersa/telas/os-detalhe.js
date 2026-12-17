// Hersa · detalhe da OS (#os/<id>): faixa de etapas, próximo passo em um botão, cliente e área, pedido do produtor,
// orçamento, aplicações, cobrança, liberações e histórico (quem e quando). Quem registra a rota é telas/os.js.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, ha, brl, n1, dataBr, abrir, fechar, cab, toast, lerForm, num, numIn, salvar, registrar, wa, hoje, diaMais } from '../nucleo.js';
import { ir, mostra } from './roteador.js';
import * as OS from '../os.js';
import { utcParaLocal } from '../tempo.js';
import { escalarDrone, podeEscalar, STATUS_DRONE } from '../frota.js';
import { painelRegras } from './_regras.js';
import { avisoDaOS } from '../financeiro.js';
import { opcoesReceita, receitaSugerida } from './_comum.js';

const db = () => N.db;
const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
export const optUf = (sel) => `<option value="">UF</option>${UFS.map((u) => `<option${u === sel ? ' selected' : ''}>${u}</option>`).join('')}`;
const opcoes = () => ({ por: N.quem() });

// ---------------------------------------------------------------- pedaços usados também na lista
export function faixaEtapas(o, mini) {
  const desvio = OS.DESVIOS.includes(o.etapa), ref = desvio ? OS.etapaNormalAnterior(o) : o.etapa, i = OS.ETAPAS.indexOf(ref);
  const seg = OS.ETAPAS.map((e, k) => `<li class="os-seg os-e-${e}${k < i ? ' feita' : k === i ? (desvio ? ' parada' : ' atual') : ''}"${k === i ? ' aria-current="step"' : ''}><i>${k + 1}</i>${mini ? '' : `<span>${OS.ROTULO[e]}</span>`}</li>`).join('');
  return `<ol class="os-faixa${mini ? ' mini' : ''}" aria-label="Etapa ${i + 1} de ${OS.ETAPAS.length}: ${esc(OS.ROTULO[o.etapa] || o.etapa)}">${seg}</ol>`;
}
export const chipEtapa = (o) => `<span class="os-chip os-e-${esc(o.etapa)}">${esc(OS.ROTULO[o.etapa] || o.etapa)}</span>`;
export function resumoOrdem(o) {
  const d = db(), f = N.fazenda(o.fazendaId), area = OS.areaDaOrdem(d, o), valor = OS.valorDaOrdem(d, o), p = (o.pedido && o.pedido.dados) || {};
  return { nome: OS.contatoDe(d, o).nome || 'Sem nome', lugar: f ? `${f.nome}${f.municipio ? ` · ${f.municipio}${f.uf ? `-${f.uf}` : ''}` : ''}` : [p.municipio, p.uf].filter(Boolean).join('-'), area, valor };
}

// limite de crédito / atraso do cliente (financeiro.js): avisa, não bloqueia
function blocoCredito(o) {
  let av = null;
  try { av = avisoDaOS(db(), o, { por: N.quem(), valorAp: (a) => N.valorAp(a) }); } catch (e) { return ''; }
  if (!av || !av.textos || !av.textos.length) return '';
  return `<section class="bloco os-credito"><p class="${av.nivel === 'atencao' ? 'aviso-a' : 'aviso-r'}">${ic('alerta')} <span>${av.textos.map(esc).join(' ')}</span></p></section>`;
}

// ---------------------------------------------------------------- tela
export function telaDetalhe(id) {
  const d = db();
  if (OS.sincronizar(d)) salvar();
  const o = OS.ordem(d, id);
  if (!o) return `<div class="vazio"><h2>OS não encontrada</h2><p>Ela pode ter sido apagada em outro aparelho.</p><a class="bt" href="#os">Ver todas as OS</a></div>`;
  const r = resumoOrdem(o), desvio = OS.DESVIOS.includes(o.etapa), i = OS.ETAPAS.indexOf(o.etapa);
  return `<div class="os-det">
  <header class="os-cab"><a class="os-voltar" href="#os" aria-label="Voltar para as OS">‹</a><div><h1>${esc(o.num)} · ${esc(r.nome)}</h1><p>${esc(r.lugar || 'fazenda a cadastrar')}${o.cultura ? ` · ${esc(o.cultura)}` : ''}${r.area ? ` · ${ha(r.area)}` : ''}</p></div></header>
  <section class="bloco os-passo">
    ${faixaEtapas(o)}
    <p class="os-onde">${chipEtapa(o)} ${desvio ? `<span>parou em ${esc(OS.ROTULO[OS.etapaNormalAnterior(o)])}</span>` : `<span>etapa ${i + 1} de ${OS.ETAPAS.length}</span>`}</p>
    ${proximo(o)}
    <div class="os-outros">${outros(o)}</div>
  </section>
  ${blocoCredito(o)}
  ${blocoPendencias(o)}
  ${blocoPedido(o)}
  ${blocoOrcamento(o)}
  ${blocoAplicacoes(o)}
  ${blocoCobranca(o)}
  ${blocoHistorico(o)}
  </div>`;
}

function proximo(o) {
  const d = db(), id = esc(o.id), p = OS.proximoPasso(o);
  if (OS.DESVIOS.includes(o.etapa)) return `<button type="button" class="bt bt-verde os-prox" data-os-reabrir>Reabrir em ${esc(OS.ROTULO[OS.etapaNormalAnterior(o)])}</button>`;
  if (!p) return `<p class="os-fim">${ic('ok')} Recebida. Nada pendente nesta OS.</p>`;
  if (o.etapa === 'pedido') return `<a class="bt bt-laranja os-prox" href="#orcamento/${id}">${ic('orc')} ${esc(p.rotulo)}</a>`;
  if (o.etapa === 'contrato' && !(o.talhaoIds || []).length) return `<button type="button" class="bt bt-laranja os-prox" data-os-ligar>${ic('talhao')} Cadastrar a fazenda e a área</button><p class="dica">Depois disso é só agendar.</p>`;
  if (o.etapa === 'campo') {
    const aps = OS.aplicacoesDaOrdem(d, o).filter((a) => a.status !== 'cancelada'), aberta = aps.find((a) => a.status !== 'concluida');
    if (aberta) return `<a class="bt bt-laranja os-prox" href="#piloto/${esc(aberta.id)}">${ic('piloto')} Abrir no modo piloto</a><p class="dica">Quando o piloto encerrar o talhão, o registro é lacrado e a OS conclui sozinha.</p>`;
  }
  return `<button type="button" class="bt bt-laranja os-prox" data-os-prox="${esc(p.para)}">${esc(p.rotulo)}</button>`;
}
function outros(o) {
  const i = OS.ETAPAS.indexOf(o.etapa), b = [], tel = OS.contatoDe(db(), o).tel;
  if (OS.DESVIOS.includes(o.etapa)) return '';
  if (o.etapa === 'orcamento') {
    b.push(`<a class="bt" href="#orcamento/${esc(o.id)}">${ic('lapis')} Editar orçamento</a>`);
    if (OS.valorDaOrdem(db(), o) != null) b.push(`<a class="bt bt-verde" target="_blank" rel="noopener" href="${esc(wa(tel, OS.textoOrcamento(db(), o, { brl, n1 })))}">${ic('zap')} Mandar no WhatsApp</a>`);
  }
  if (i <= 1) b.push('<button type="button" class="bt" data-os-desvio="recusada">Cliente recusou</button>');
  if (i > 0 && !(OS.ETAPAS[i - 1] === 'pedido' && !(o.pedido && o.pedido.dados))) b.push(`<button type="button" class="bt" data-os-voltar>Voltar para ${esc(OS.ROTULO[OS.ETAPAS[i - 1]])}</button>`);
  if (i >= 2 && i <= OS.ETAPAS.indexOf('campo')) b.push('<button type="button" class="bt bt-verm" data-os-desvio="cancelada">Cancelar OS</button>');
  if (i >= OS.ETAPAS.indexOf('concluida')) b.push('<button type="button" class="bt" data-os-desvio="contestada">Registrar contestação</button>');
  return b.join('');
}

// travas e avisos de cada aplicação (motor de regras, telas/_regras.js): motivo, como resolver e liberação com justificativa
function blocoPendencias(o) {
  if (!['contrato', 'agendada'].includes(o.etapa)) return '';
  const aps = OS.aplicacoesDaOrdem(db(), o).filter((a) => a.status !== 'cancelada' && a.status !== 'concluida');
  if (!aps.length) return '';
  return `<section class="bloco" id="os-regras"><header class="bloco-cab">${ic('alerta')}<h2>Antes de ir a campo</h2></header>
    ${aps.map((a) => `${aps.length > 1 ? `<h3 class="os-sub">${esc(N.nomeTalhao(N.talhao(a.talhaoId)))}</h3>` : ''}<div class="os-regras" data-os-regras="${esc(a.id)}"><p class="dica">Conferindo as regras…</p></div>`).join('')}
    <p class="dica">Nada disso impede de orçar nem de agendar: só trava na hora de voar. Receita, piloto e drone entram pelo botão Escalar, na aplicação. A decisão de aplicar é do responsável técnico e do piloto.</p></section>`;
}
function blocoPedido(o) {
  const p = o.pedido && o.pedido.dados; if (!p || o.origem !== 'pedido') return ''; // OS do escritório também guarda o município aqui (para o fuso): não é pedido do produtor
  const linha = (rot, v) => (v ? `<div><dt>${rot}</dt><dd>${esc(v)}</dd></div>` : '');
  return `<section class="bloco"><header class="bloco-cab">${ic('receita')}<h2>Pedido do produtor</h2>${p.tel ? `<a class="bt bt-p" target="_blank" rel="noopener" href="${esc(wa(p.tel, `Olá${p.nome ? `, ${p.nome}` : ''}! Recebemos o seu pedido de aplicação.`))}">${ic('zap')} Chamar</a>` : ''}</header>
    <dl class="os-dados">${linha('Nome', p.nome)}${linha('Telefone', p.tel)}${linha('Município', [p.municipio, p.uf].filter(Boolean).join('-'))}${linha('Cultura', p.cultura)}${linha('Área aproximada', p.areaHa ? ha(p.areaHa) : '')}${linha('Produto ou alvo', p.alvo)}${linha('Data desejada', p.data ? dataBr(p.data) : '')}${linha('Ponto marcado', p.ponto ? `${p.ponto.lat}, ${p.ponto.lon}` : '')}${linha('Recado', p.obs)}</dl>
    <p class="dica">Preenchido pelo produtor no link de pedido. Confira a área antes de orçar.</p></section>`;
}
function blocoOrcamento(o) {
  const d = db(), orc = o.orcamento; if (!orc && o.etapa === 'pedido') return '';
  const c = OS.calcularOrcamento({ areaHa: OS.areaDaOrdem(d, o), precoHa: orc && orc.precoHa, km: orc && orc.km, kmPreco: orc && orc.kmPreco, custoHa: orc && orc.custoHa,
    impostoPct: d.cfg.custos && d.cfg.custos.imposto, taxaPct: d.cfg.custos && d.cfg.custos.taxaCartao });
  const editavel = OS.ETAPAS.indexOf(o.etapa) <= OS.ETAPAS.indexOf('contrato') && !OS.DESVIOS.includes(o.etapa);
  return `<section class="bloco"><header class="bloco-cab">${ic('orc')}<h2>Orçamento</h2>${editavel ? `<a class="bt bt-p" href="#orcamento/${esc(o.id)}">${ic('lapis')} Editar</a>` : ''}</header>
    ${c.precoHa ? `<dl class="os-dados"><div><dt>Serviço</dt><dd>${ha(c.areaHa)} × ${brl(c.precoHa)}/ha = <b>${brl(c.servico)}</b></dd></div>
      ${c.deslocamento ? `<div><dt>Deslocamento</dt><dd>${n1(c.kmRodado)} km (ida e volta) = <b>${brl(c.deslocamento)}</b></dd></div>` : ''}
      <div><dt>Total</dt><dd><b class="os-total">${brl(c.total)}</b></dd></div>${orc.validade ? `<div><dt>Validade</dt><dd>${dataBr(orc.validade)}</dd></div>` : ''}</dl>
      ${c.abaixoDoCusto ? `<p class="os-vermelho" role="alert">${ic('alerta')}<span><b>Preço abaixo do custo.</b> Esta OS perde ${brl(c.perda)}. Preço mínimo: <b>${brl(c.precoMinimo)}/ha</b>.</span></p>`
    : c.faltaCusto ? `<p class="dica">${ic('alerta')} Falta informar custo: sem o custo por hectare não dá para saber se este preço dá lucro.</p>`
      : `<p class="os-verde">${ic('ok')}<span>Acima do preço mínimo de ${brl(c.precoMinimo)}/ha. Sobra ${brl(c.resultado)} nesta OS.</span></p>`}`
    : '<p class="vazio-p">Sem preço ainda.</p>'}</section>`;
}
function blocoAplicacoes(o) {
  const d = db(), aps = OS.aplicacoesDaOrdem(d, o);
  if (!aps.length) return OS.ETAPAS.indexOf(o.etapa) >= OS.ETAPAS.indexOf('agendada') ? `<section class="bloco"><header class="bloco-cab">${ic('drone')}<h2>Aplicações</h2></header><p class="vazio-p">Nenhuma aplicação ligada a esta OS.</p></section>` : '';
  return `<section class="bloco"><header class="bloco-cab">${ic('drone')}<h2>Aplicações</h2><span class="cab-info">${aps.length} ${aps.length === 1 ? 'talhão' : 'talhões'}</span></header>
    <ul class="os-aps">${aps.map((a) => { const t = N.talhao(a.talhaoId), s = N.STATUS_AP[a.status] || ['—', 'cinza'], feita = a.status === 'concluida', ar = feita ? N.areaAp(a) : N.areaTalhao(t);
    return `<li><div><b>${esc(N.nomeTalhao(t))}</b><small>${a.dia ? dataBr(a.dia) : 'sem data'}${a.ini ? ` · ${esc(a.ini)}` : ''}${ar ? ` · ${ha(ar)}${feita ? ' aplicados' : ''}` : ''}${a.lacre ? ' · registro lacrado' : ''}</small></div>${chip(s[0], s[1])}
      <span class="os-pend-bts">${feita || a.status === 'cancelada' ? '' : `<button type="button" class="bt bt-p" data-os-escalar="${esc(a.id)}">Escalar</button>`}<a class="bt bt-p" href="#${feita ? 'aplicacao' : 'piloto'}/${esc(a.id)}">${feita ? 'Relatório' : 'Abrir'}</a></span>
      ${feita ? '' : `<small class="os-escala">${esc(escalaDe(a))}</small>`}</li>`; }).join('')}</ul>
    ${o.migrado ? '<p class="dica">Aplicações que já existiam antes das OS em etapas: nada foi alterado nelas.</p>' : ''}</section>`;
}
const escalaDe = (a) => {
  const ps = (a.equipe || []).map((id) => (N.pessoa(id) || {}).nome).filter(Boolean), ds = (a.drones || []).map((id) => (N.drone(id) || {}).nome).filter(Boolean);
  return `${ps.length ? ps.join(' e ') : 'sem piloto'} · ${ds.length ? ds.join(' e ') : 'sem drone'}${a.separado === false ? ' · produto não separado' : a.separado === true ? ' · produto separado' : ''}`;
};
// deslocamento combinado no orçamento (ida e volta × R$/km): entra na cobrança junto com a área aplicada
const deslocamentoOS = (o) => { const orc = o.orcamento || {}; return OS.calcularOrcamento({ km: orc.km, kmPreco: orc.kmPreco }).deslocamento || 0; };
function blocoCobranca(o) {
  const d = db(); if (OS.ETAPAS.indexOf(o.etapa) < OS.ETAPAS.indexOf('concluida') && !o.cobranca) return '';
  const ps = (o.cobranca && o.cobranca.parcelas) || [], valor = OS.valorDaOrdem(d, o), aps = OS.aplicacoesDaOrdem(d, o).filter((a) => a.status === 'concluida');
  const desl = aps.length ? deslocamentoOS(o) : 0, aplicado = aps.reduce((s, a) => s + N.valorAp(a), 0) + desl;
  return `<section class="bloco"><header class="bloco-cab">${ic('dinheiro')}<h2>Cobrança</h2></header>
    ${ps.length ? `<ul class="os-aps">${ps.map((p) => `<li><div><b>${p.valor == null ? 'Valor a definir' : brl(p.valor)}</b><small>${p.pagoEm ? `recebido em ${dataBr(p.pagoEm)}${p.forma ? ` · ${esc(p.forma)}` : ''}` : p.naColheita ? 'vence na colheita' : p.vence ? `vence em ${dataBr(p.vence)}` : 'sem vencimento'}</small></div>${chip(p.pagoEm ? 'Recebida' : 'Em aberto', p.pagoEm ? 'verde' : 'ambar')}</li>`).join('')}</ul>`
    : `<p class="vazio-p">${valor != null ? `Combinado: <b>${brl(valor)}</b>.` : ''}${aplicado ? ` Pela área aplicada${desl ? ' (com o deslocamento)' : ''}: <b>${brl(aplicado)}</b>.` : ''} Ainda não faturada.</p>`}
    ${o.fiscal && o.fiscal.numero ? `<p class="dica">Nota fiscal nº ${esc(o.fiscal.numero)}</p>` : ''}</section>`;
}
function blocoHistorico(o) {
  const h = OS.historico(db(), o), fz = OS.fusoDaOrdem(db(), o), libs = (o.liberacoes || []).concat(OS.aplicacoesDaOrdem(db(), o).flatMap((a) => a.liberacoes || []));
  const quandoLib = (l) => { const x = l.local || (l.em && isFinite(Date.parse(l.em)) ? utcParaLocal(l.em, fz).local : ''); return x ? `${dataBr(x)} ${x.slice(11, 16)}` : ''; };
  return `<section class="bloco"><header class="bloco-cab">${ic('relogio')}<h2>Histórico</h2></header>
    <ol class="os-hist">${h.map((x) => `<li><span class="os-ponto os-e-${esc(x.etapa)}"></span><div><b>${esc(x.rotulo)}</b><small>${esc(x.por)} · ${esc(x.quando)}${x.em ? ` (${esc(x.fuso)})` : ''}</small>${x.motivo ? `<p>${esc(x.motivo)}</p>` : ''}</div></li>`).join('') || '<li class="vazio-p">Sem registro.</li>'}</ol>
    ${libs.length ? `<h3 class="os-sub">Liberações com justificativa</h3><ul class="os-libs">${libs.map((l) => `<li><b>${esc(l.texto || l.regra)}</b>: ${esc(l.motivo)}<small>${esc(l.por || 'sem nome')} · ${esc(quandoLib(l))}</small></li>`).join('')}</ul>` : ''}</section>`;
}

// ---------------------------------------------------------------- ações
function fazer(acao, certo) {
  try { acao(); } catch (e) { toast(e.message, true); return false; }
  if (!salvar()) return false;
  fechar(); if (certo) toast(certo); mostra(); return true;
}
function pedirMotivo(tit, sub, botao, aoConfirmar) {
  abrir(`${cab(tit, sub)}<form class="form" id="f-os-mot"><label>Motivo (fica no histórico)<textarea name="motivo" rows="3" required minlength="3" maxlength="300"></textarea></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">${esc(botao)}</button></div></form>`,
  (j) => $('#f-os-mot', j).addEventListener('submit', (e) => { e.preventDefault(); aoConfirmar(lerForm(e.target).motivo); }));
}
function mudar(o, para, motivo, certo) {
  return fazer(() => { OS.mudarEtapa(db(), o, para, { ...opcoes(), motivo }); registrar(`${o.num}: ${OS.ROTULO[para]}`); }, certo || `${o.num} agora está em ${OS.ROTULO[para]}.`);
}

function janelaAgendar(o) {
  const d = db(), p = (o.pedido && o.pedido.dados) || {}, fz = OS.fusoDaOrdem(d, o), min = hoje(fz);
  const dia = (o.agenda && o.agenda.dia) || (p.data && p.data >= min ? p.data : diaMais(min, 1));
  abrir(`${cab(`Agendar ${o.num}`, `Horário da fazenda (${N.rotuloFuso(fz)}).`)}<form class="form" id="f-os-ag">
    <div class="duas"><label>Data<input type="date" name="dia" required value="${esc(dia)}"></label><label>Início<input type="time" name="ini" required value="${esc((o.agenda && o.agenda.ini) || '06:00')}"></label></div>
    <p class="dica">A aplicação entra na agenda e no modo piloto. Receita, piloto e drone podem ser escolhidos depois.</p>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Agendar</button></div></form>`,
  (j) => $('#f-os-ag', j).addEventListener('submit', (e) => {
    e.preventDefault(); const f = lerForm(e.target);
    fazer(() => { OS.agendar(d, o, f, opcoes()); registrar(`${o.num}: agendada para ${dataBr(f.dia)}`); }, `Agendada para ${dataBr(f.dia)}.`);
  }));
}
function janelaLigar(o) {
  const d = db(), p = (o.pedido && o.pedido.dados) || {}, k = OS.contatoDe(d, o), orc = o.orcamento || {};
  const livres = d.talhoes.filter((t) => !o.clienteId || (N.fazenda(t.fazendaId) || {}).clienteId === o.clienteId);
  abrir(`${cab('Fazenda e área', 'O mínimo para agendar. O desenho do talhão pode entrar depois.')}<form class="form" id="f-os-lg">
    ${livres.length ? `<label>Talhão<select name="talhaoId"><option value="">Novo (só com a área)</option>${livres.map((t) => `<option value="${esc(t.id)}"${o.clienteId && livres.length === 1 ? " selected" : ""}>${esc(N.nomeTalhao(t))} · ${ha(N.areaTalhao(t))}</option>`).join('')}</select></label>` : ''}
    <div data-novo><div class="duas"><label>Cliente<input name="cliente" value="${esc(k.nome)}" maxlength="120"></label><label>WhatsApp<input name="tel" inputmode="tel" value="${esc(k.tel)}" maxlength="30"></label></div>
    <div class="os-mun"><label>Município da fazenda<input name="municipio" value="${esc(p.municipio || '')}" maxlength="80"></label><label>UF<select name="uf">${optUf(p.uf)}</select></label></div>
    <label>Área (ha)<input name="areaHa" inputmode="decimal" value="${esc(numIn(orc.areaHa || p.areaHa || ''))}"></label></div>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`,
  (j) => {
    const f = $('#f-os-lg', j), sel = f.talhaoId, aviso = document.createElement('p');
    aviso.className = 'aviso-a'; aviso.hidden = true; if (sel) sel.closest('label').after(aviso);
    const troca = () => {
      $('[data-novo]', f).hidden = !!(sel && sel.value);
      const t = sel && sel.value && N.talhao(sel.value), fa = t && N.fazenda(t.fazendaId), dono = fa && N.cliente(fa.clienteId), msgs = [];
      // município e UF vêm da fazenda do talhão escolhido
      if (fa) { f.municipio.value = fa.municipio || ''; f.uf.value = fa.uf || ''; if (dono && dono.nome) f.cliente.value = dono.nome; }
      if (t) {
        msgs.push(`${esc(fa ? fa.nome : '')}${fa && fa.municipio ? ` · ${esc(fa.municipio)}${fa.uf ? '/' + esc(fa.uf) : ''}` : ''}`);
        const at = N.areaTalhao(t), oh = +orc.areaHa || 0;
        if (dono && !o.clienteId && k.nome && dono.nome && dono.nome.trim().toLowerCase() !== k.nome.trim().toLowerCase()) msgs.push(`Este talhão é de <b>${esc(dono.nome)}</b>. A OS vai passar para esse cliente no lugar de “${esc(k.nome)}”.`);
        if (oh > 0 && at > 0 && Math.abs(at - oh) / oh > 0.05) msgs.push(`O orçamento é de <b>${ha(oh)}</b> e o talhão tem <b>${ha(at)}</b>. O valor combinado continua pelo orçamento.`);
      }
      aviso.innerHTML = `<span>${msgs.join('<br>')}</span>`; aviso.hidden = !msgs.length;
    };
    if (sel) { sel.addEventListener('change', troca); troca(); }
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const v = lerForm(f);
      fazer(() => {
        if (v.talhaoId) { const t = N.talhao(v.talhaoId), fa = N.fazenda(t.fazendaId); o.talhaoIds = [t.id]; o.fazendaId = t.fazendaId; if (fa && fa.clienteId) o.clienteId = fa.clienteId; if (!o.cultura) o.cultura = t.cultura || ''; if (fa && fa.municipio) { o.pedido = o.pedido || {}; o.pedido.dados = o.pedido.dados || {}; if (!o.pedido.dados.municipio) o.pedido.dados.municipio = fa.municipio; if (!o.pedido.dados.uf && fa.uf) o.pedido.dados.uf = fa.uf; } return; }
        const r = OS.cadastroMinimo(d, { clienteId: o.clienteId, cliente: v.cliente, tel: v.tel, municipio: v.municipio, uf: v.uf, areaHa: num(v.areaHa), cultura: o.cultura, ponto: p.ponto });
        o.clienteId = r.cliente.id; o.fazendaId = r.fazenda.id; o.talhaoIds = [r.talhao.id];
        registrar(`${o.num}: fazenda e área cadastradas`);
      }, 'Fazenda ligada à OS. Agora é só agendar.');
    });
  });
}
function janelaFaturar(o) {
  const d = db(), valor = OS.valorDaOrdem(d, o), feitas = OS.aplicacoesDaOrdem(d, o).filter((a) => a.status === 'concluida');
  const aplicado = feitas.reduce((s, a) => s + N.valorAp(a), 0) + (feitas.length ? deslocamentoOS(o) : 0);
  abrir(`${cab(`Faturar ${o.num}`, 'A cobrança é pela área aplicada de verdade.')}<form class="form" id="f-os-ft">
    <label>Valor (R$)<input name="valor" inputmode="decimal" required value="${esc(numIn((aplicado || valor || 0).toFixed(2)))}"></label>
    <div class="duas"><label>Vencimento<input type="date" name="vence" value="${esc(diaMais(hoje(), +d.cfg.pagamentoDias || 15))}"></label><label>Nota fiscal nº (se tiver)<input name="numero" maxlength="40"></label></div>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Faturar</button></div></form>`,
  (j) => $('#f-os-ft', j).addEventListener('submit', (e) => {
    e.preventDefault(); const f = lerForm(e.target);
    fazer(() => { OS.faturar(d, o, { valor: num(f.valor), vence: f.vence, numero: f.numero }, opcoes()); registrar(`${o.num}: faturada`); }, `${o.num} faturada.`);
  }));
}
function janelaReceber(o) {
  abrir(`${cab(`Recebimento de ${o.num}`)}<form class="form" id="f-os-rc">
    <div class="duas"><label>Recebido em<input type="date" name="dia" required value="${esc(hoje())}"></label><label>Forma<select name="forma"><option>Pix</option><option>Boleto</option><option>Transferência</option><option>Dinheiro</option><option>Cheque</option><option>Cartão</option></select></label></div>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Marcar recebido</button></div></form>`,
  (j) => $('#f-os-rc', j).addEventListener('submit', (e) => {
    e.preventDefault(); const f = lerForm(e.target);
    fazer(() => { OS.receber(db(), o, f, opcoes()); registrar(`${o.num}: recebida`); }, `${o.num} recebida.`);
  }));
}

// piloto, drone (drone em manutenção só entra com justificativa: regra de frota.js) e produto separado para a carga
function janelaEscalar(o, a) {
  const d = db(), pilotos = d.pessoas.filter((p) => p.papel === 'piloto' || p.funcao === 'piloto'), ds = d.drones.filter((x) => x.status !== 'baixado');
  const pAtual = (a.equipe || []).find((id) => pilotos.some((p) => p.id === id)) || '', dAtual = (a.drones || [])[0] || '';
  abrir(`${cab(`Escalar ${N.nomeTalhao(N.talhao(a.talhaoId))}`, `${o.num}${a.dia ? ` · ${dataBr(a.dia)}` : ''}`)}<form class="form" id="f-os-esc">
    <label>Receita agronômica<select name="receitaId"><option value="">Escolher depois</option>${opcoesReceita(d.receitas, (N.talhao(a.talhaoId) || {}).cultura || o.cultura, a.receitaId || receitaSugerida(d.receitas, { clienteId: o.clienteId, talhaoId: a.talhaoId, cultura: (N.talhao(a.talhaoId) || {}).cultura || o.cultura }),(r) => `nº ${r.numero || r.id}${r.cultura ? ` · ${r.cultura}` : ''}`)}</select></label>
    <label id="os-esc-prod" hidden>Produto (sem receita)<select name="produtoId"><option value="">Escolher depois</option>${d.produtos.map((x) => `<option value="${esc(x.id)}"${x.id === a.produtoId ? ' selected' : ''}>${esc(x.nome)}${x.tipo ? ` · ${esc(x.tipo)}` : ''}</option>`).join('')}</select><small>Fertilizante, inoculante, corretivo e semeadura não precisam de receita. Agrotóxico precisa.</small></label>
    <label>Piloto<select name="pilotoId"><option value="">Escolher depois</option>${pilotos.map((p) => `<option value="${esc(p.id)}"${p.id === pAtual ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
    <label>Drone<select name="droneId"><option value="">Escolher depois</option>${ds.map((x) => `<option value="${esc(x.id)}"${x.id === dAtual ? ' selected' : ''}>${esc(x.nome)}${x.status && x.status !== 'disponivel' ? ` (${esc((STATUS_DRONE[x.status] || x.status).toLowerCase())})` : ''}</option>`).join('')}</select></label>
    <p class="os-vermelho" id="os-esc-aviso" role="alert" hidden></p>
    <label id="os-esc-just" hidden>Justificativa da liberação (pelo menos 10 letras)<textarea name="motivo" rows="2" maxlength="300"></textarea></label>
    <label class="ck"><input type="checkbox" name="separado"${a.separado ? ' checked' : ''}> Produto já separado para a carga</label>
    ${!pilotos.length || !ds.length || !d.receitas.length ? '<p class="dica">Cadastre os pilotos em <a href="#equipe">Equipe</a>, os drones em <a href="#frota">Frota</a> e a receita em <a href="#receitas">Receitas</a>.</p>' : ''}
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar escala</button></div></form>`,
  (j) => {
    const f = $('#f-os-esc', j), aviso = $('#os-esc-aviso', j), just = $('#os-esc-just', j);
    const confere = () => {
      const id = f.droneId.value, p = id && !(a.drones || []).includes(id) ? podeEscalar(d, id) : { ok: true };
      aviso.hidden = p.ok; just.hidden = p.ok || !p.liberavel;
      if (!p.ok) aviso.textContent = `${p.motivo} ${p.comoResolver || ''}`;
    };
    f.droneId.addEventListener('change', confere); confere();
    const semRec = () => { $('#os-esc-prod', j).hidden = !!f.receitaId.value; };
    f.receitaId.addEventListener('change', semRec); semRec();
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const v = lerForm(f);
      if (v.droneId && !(a.drones || []).includes(v.droneId)) {
        const r = escalarDrone(d, a, v.droneId, { liberacao: { motivo: v.motivo || '', por: N.quem() } });
        if (!r.ok) { toast(r.erro, true); confere(); return; }
        a.drones = [v.droneId];
      } else if (!v.droneId) a.drones = [];
      const outros = (a.equipe || []).filter((id) => !pilotos.some((p) => p.id === id));
      a.equipe = (v.pilotoId ? [v.pilotoId] : []).concat(outros);
      a.receitaId = v.receitaId || ''; a.produtoId = v.receitaId ? '' : (v.produtoId || '');
      a.separado = f.separado.checked;
      fazer(() => registrar(`${o.num}: escala de ${N.nomeTalhao(N.talhao(a.talhaoId))}`), 'Escala salva.');
    });
  });
}

export function depoisDetalhe(id) {
  const d = db(), o = OS.ordem(d, id); if (!o) return;
  const raiz = $('.os-det'); if (!raiz) return;
  const regras = $$('[data-os-regras]', raiz).map((el) => painelRegras(el, { aplicacao: N.aplicacao(el.dataset.osRegras) }, { aoMudar: mostra }).catch((e) => { console.warn('Hersa: regras não conferidas.', e); el.textContent = 'Não consegui conferir as regras agora.'; return null; }));
  const irCampo = async () => {
    const rs = await Promise.all(regras);
    if (!rs.length || rs.some((r) => !r || r.pode !== true)) { toast('Antes de ir a campo, resolva ou libere as travas em vermelho.', true); const al = $('#os-regras'); if (al) al.scrollIntoView({ block: 'start' }); return; }
    const ap = OS.aplicacoesDaOrdem(d, o).find((a) => a.status !== 'concluida' && a.status !== 'cancelada');
    if (fazer(() => { OS.mudarEtapa(d, o, 'campo', { ...opcoes(), livre: true }); registrar(`${o.num}: ${OS.ROTULO.campo}`); }, `${o.num} em campo.`) && ap) ir(`piloto/${ap.id}`);
  };
  raiz.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.osProx) {
      const para = b.dataset.osProx;
      if (para === 'agendada') return janelaAgendar(o);
      if (para === 'faturada') return janelaFaturar(o);
      if (para === 'recebida') return janelaReceber(o);
      if (para === 'campo') { irCampo(); return undefined; }
      const p = OS.podeMudar(d, o, para);
      if (!p.ok) { toast(p.motivo, true); if (para === 'contrato') ir(`orcamento/${o.id}`); return undefined; }
      return mudar(o, para);
    }
    if (b.dataset.osEscalar) { const a = N.aplicacao(b.dataset.osEscalar); return a ? janelaEscalar(o, a) : undefined; }
    if (b.dataset.osLigar != null) return janelaLigar(o);
    if (b.dataset.osVoltar != null) { const ant = OS.ETAPAS[OS.ETAPAS.indexOf(o.etapa) - 1]; return pedirMotivo(`Voltar para ${OS.ROTULO[ant]}`, 'A volta fica registrada com o seu nome.', 'Voltar etapa', (m) => mudar(o, ant, m)); }
    if (b.dataset.osReabrir != null) { const ant = OS.etapaNormalAnterior(o); return pedirMotivo(`Reabrir ${o.num}`, `Ela volta para ${OS.ROTULO[ant]}.`, 'Reabrir', (m) => mudar(o, ant, m)); }
    if (b.dataset.osDesvio) { const para = b.dataset.osDesvio, t = { recusada: ['Cliente recusou', 'Marcar recusada'], cancelada: ['Cancelar OS', 'Cancelar OS'], contestada: ['Registrar contestação', 'Registrar'] }[para]; return pedirMotivo(t[0], `${o.num} sai do fluxo e pode ser reaberta depois.`, t[1], (m) => mudar(o, para, m)); }
    return undefined;
  });
}
