// Hersa · Orçamento inteligente (#orcamento e #orcamento/<id da OS>): área do arquivo do produtor ou digitada,
// deslocamento de ida e volta, custo por hectare, preço mínimo e aviso vermelho quando o preço fica abaixo do custo.
// O orçamento já é uma OS (etapa Orçamento); "cliente já aprovou" leva direto para Contrato.
import * as N from '../nucleo.js';
import { $, esc, ic, ha, brl, n1, topo, toast, confirmar, lerForm, num, numIn, salvar, registrar, hoje, diaMais, dataBr } from '../nucleo.js';
import { areaHa, lerArquivo, centro, distM } from '../geo.js';
import { registrarTela, ir } from './roteador.js';
import * as OS from '../os.js';

const db = () => N.db;
// limites para pegar digitação errada (zero a mais, vírgula no lugar errado)
const LIM = { areaHa: 50000, km: 3000, precoHa: 2000 };
const mil = (n) => n.toLocaleString('pt-BR');
// confere o texto como foi digitado: número positivo, sem letra, dentro do limite. Devolve a mensagem ou ''.
function erroNumero(campo, rotulo, max, unidade, obrigatorio) {
  const t = campo.value.trim();
  if (t === '') return obrigatorio ? `Informe ${rotulo}.` : '';
  if (!/^\d[\d.,\s]*$/.test(t)) return `Confira ${rotulo}: digite só números, sem letra e sem sinal de menos.`;
  const n = num(t);
  if (obrigatorio && !(n > 0)) return `Informe ${rotulo} maior que zero.`;
  if (n > max) return `${rotulo[0].toUpperCase() + rotulo.slice(1)} de ${mil(n)} ${unidade} passa do limite de ${mil(max)} ${unidade}. Confira o número.`;
  return '';
}
const ponto = (x) => (Array.isArray(x) && x.length >= 2 ? [+x[0], +x[1]] : x && isFinite(+x.lat) && isFinite(+(x.lon == null ? x.lng : x.lon)) ? [+x.lat, +(x.lon == null ? x.lng : x.lon)] : null);

// distância em linha reta da base da empresa até a fazenda da OS (km), ou null se faltar um dos dois pontos
function kmDaBase(o) {
  const d = db(), base = ponto(d.empresa && d.empresa.base); if (!base || !o) return null;
  const f = N.fazenda(o.fazendaId), t = (o.talhaoIds || []).map((id) => N.talhao(id)).find((x) => x && x.pol && x.pol.length);
  const alvo = (t && centro(t.pol)) || ponto(f && f.ponto) || (f && f.perimetro && f.perimetro.length ? centro(f.perimetro) : null) || ponto(o.pedido && o.pedido.dados && o.pedido.dados.ponto);
  if (!alvo) return null;
  const km = distM(base, alvo) / 1000;
  return isFinite(km) && km > 0 ? Math.round(km) : null;
}

function telaOrcamento(id) {
  const d = db(), o = id ? OS.ordem(d, id) : null;
  if (id && !o) return `<div class="vazio"><h2>OS não encontrada</h2><a class="bt" href="#os">Ver todas as OS</a></div>`;
  if (o && (OS.DESVIOS.includes(o.etapa) || OS.ETAPAS.indexOf(o.etapa) > OS.ETAPAS.indexOf('contrato'))) {
    return `${topo(`Orçamento · ${esc(o.num)}`, '', '')}<section class="bloco"><p class="j-txt">Esta OS já está em <b>${esc(OS.ROTULO[o.etapa])}</b>: o orçamento não muda mais por aqui.</p><a class="bt" href="#os/${esc(o.id)}">Abrir a OS</a></section>`;
  }
  const orc = (o && o.orcamento) || {}, k = o ? OS.contatoDe(d, o) : { nome: '', tel: '' }, ped = (o && o.pedido && o.pedido.dados) || {};
  const area = o ? OS.areaDaOrdem(d, o) : 0, cu = d.cfg.custos || {}, km = kmDaBase(o);
  return `${topo(o ? `Orçamento · ${esc(o.num)}` : 'Novo orçamento', '', o ? `<a class="bt bt-p" href="#os/${esc(o.id)}">Voltar para a OS</a>` : '<a class="bt bt-p" href="#os">Ver as OS</a>')}
  <form class="form orc2" id="f-orc2" novalidate>
    <section class="bloco"><header class="bloco-cab">${ic('equipe')}<h2>Para quem</h2></header>
      <div class="duas"><label>Produtor<input name="cliente" required maxlength="120" list="orc2-clientes" value="${esc(k.nome)}" autocomplete="off"></label>
      <label>WhatsApp<input name="tel" inputmode="tel" maxlength="30" value="${esc(k.tel)}"></label></div>
      <datalist id="orc2-clientes">${d.clientes.map((c) => `<option value="${esc(c.nome)}"></option>`).join('')}</datalist>
    </section>
    <section class="bloco"><header class="bloco-cab">${ic('talhao')}<h2>Área e deslocamento</h2></header>
      <label class="soltar-arq">${ic('baixar')} <span><b>Tem o .zip do CAR ou o KML do produtor?</b> Escolha o arquivo e a área sai sozinha.</span><input type="file" id="orc2-arq" accept=".zip,.kml,.kmz,.geojson,.json"></label>
      <div class="duas"><label>Área (ha)<input name="areaHa" inputmode="decimal" required value="${esc(numIn(orc.areaHa || area || ped.areaHa || ''))}"></label>
      <label>Validade do orçamento<input type="date" name="validade" value="${esc(orc.validade || diaMais(hoje(), 10))}"></label></div>
      <div class="duas"><label>Deslocamento (km, só a ida)<input name="km" inputmode="decimal" value="${esc(numIn(orc.km == null ? 0 : orc.km))}"></label>
      <label>R$ por km rodado<input name="kmPreco" inputmode="decimal" value="${esc(numIn(orc.kmPreco == null ? d.cfg.kmPreco : orc.kmPreco))}"></label></div>
      ${km ? `<p class="dica">Da base até a fazenda: cerca de ${n1(km)} km em linha reta. <button type="button" class="bt bt-p" data-orc2-km="${km}">Usar ${n1(km)} km</button> Confira pela estrada.</p>` : '<p class="dica">O sistema cobra ida e volta: digite só a distância de ida.</p>'}
    </section>
    <section class="bloco"><header class="bloco-cab">${ic('dinheiro')}<h2>Custo e preço</h2></header>
      <div class="duas"><label>Seu custo por hectare (R$)<input name="custoHa" inputmode="decimal" value="${esc(numIn(orc.custoHa || ''))}" placeholder="falta informar custo"></label>
      <label>Margem que você quer (%)<input name="margemPct" inputmode="decimal" value="${esc(numIn(orc.margemPct == null ? (cu.margemAlvo == null ? '' : cu.margemAlvo) : orc.margemPct))}"></label></div>
      <p class="dica" id="orc2-origem">Procurando o custo informado pela empresa…</p>
      <label class="orc2-preco">Preço por hectare (R$)<input name="precoHa" inputmode="decimal" required value="${esc(numIn(orc.precoHa == null ? d.cfg.precoHa : orc.precoHa))}"></label>
      <div id="orc2-resumo" class="orc2-resumo" aria-live="polite"></div>
    </section>
    <div class="orc2-pe">
      <button class="bt bt-laranja os-prox" name="acao" value="salvar">Salvar orçamento</button>
      <button class="bt os-prox" name="acao" value="aprovado">Cliente já aprovou: virar OS</button>
    </div>
  </form>`;
}

function depoisOrcamento(id) {
  const d = db(), f = $('#f-orc2'); if (!f) return;
  const o = id ? OS.ordem(d, id) : null, cu = d.cfg.custos || {}, caixa = $('#orc2-resumo'), origem = $('#orc2-origem');
  const entrada = () => ({ areaHa: num(f.areaHa.value), precoHa: num(f.precoHa.value), km: num(f.km.value), kmPreco: num(f.kmPreco.value),
    custoHa: f.custoHa.value.trim() === '' ? null : num(f.custoHa.value), margemPct: f.margemPct.value.trim() === '' ? null : num(f.margemPct.value),
    impostoPct: cu.imposto, taxaPct: cu.taxaCartao, validade: f.validade.value || null });
  const pintar = () => {
    const c = OS.calcularOrcamento(entrada());
    caixa.innerHTML = `<p class="orc2-total">Total para o cliente <b>${brl(c.total)}</b><small>${ha(c.areaHa)} × ${brl(c.precoHa)}/ha${c.deslocamento ? ` + ${n1(c.kmRodado)} km rodados (${brl(c.deslocamento)})` : ''}</small></p>
      ${c.faltaCusto ? `<p class="orc2-falta">${ic('alerta')}<span><b>Falta informar custo.</b> Sem o seu custo por hectare o sistema não sabe dizer se este preço dá lucro.</span></p>`
    : c.abaixoDoCusto ? `<p class="os-vermelho" role="alert" data-abaixo>${ic('alerta')}<span><b>Preço abaixo do custo.</b> Com ${brl(c.precoHa)}/ha você perde ${brl(c.perda)} nesta OS. Preço mínimo para não perder: <b data-minimo>${brl(c.precoMinimo)}/ha</b>.</span></p>`
      : `<p class="os-verde">${ic('ok')}<span>Preço mínimo para não perder: <b data-minimo>${brl(c.precoMinimo)}/ha</b>. Com ${brl(c.precoHa)}/ha ${c.resultado < 0 ? `faltam ${brl(-c.resultado)}` : `sobram ${brl(c.resultado)}`} nesta OS${c.descontosPct ? ` (já tirando ${n1(c.descontosPct)}% de imposto e taxa)` : ''}.</span></p>`}
      ${c.sugerido != null && Math.abs(c.sugerido - c.precoHa) > 0.004 ? `<p class="orc2-sug">Preço mínimo com a sua margem: <b data-sugerido>${brl(c.sugerido)}/ha</b> <button type="button" class="bt bt-p" data-orc2-sug="${c.sugerido}">Usar</button></p>` : ''}`;
    return c;
  };
  ['areaHa', 'precoHa', 'km', 'kmPreco', 'custoHa', 'margemPct'].forEach((k) => f[k].addEventListener('input', pintar));
  pintar();
  f.addEventListener('click', (e) => {
    const s = e.target.closest('[data-orc2-sug]'), k = e.target.closest('[data-orc2-km]');
    if (s) { f.precoHa.value = numIn(s.dataset.orc2Sug); pintar(); }
    if (k) { f.km.value = numIn(k.dataset.orc2Km); pintar(); }
  });
  // custo informado pela empresa (custos.js). Se o módulo não existir ou não houver custo, fica o campo para digitar.
  OS.carregarCustos().then((mod) => {
    if (!origem.isConnected) return;
    const c = OS.custoInformado(mod, db(), { ordem: o });
    if (c && f.custoHa.value.trim() === '') { f.custoHa.value = numIn(c.custoHa.toFixed(2)); pintar(); }
    origem.innerHTML = c ? `Custo de ${brl(c.custoHa)}/ha: ${esc(c.origem)}${c.incompleto ? `. <b>Falta informar custo</b>${c.faltam && c.faltam.length ? ` (${esc(c.faltam.slice(0, 3).join(', '))}${c.faltam.length > 3 ? ` e mais ${c.faltam.length - 3}` : ''})` : ''}: este valor está incompleto. Complete em <a href="#resultado">Custos da empresa</a>` : ''}.`
      : 'Falta informar custo: digite o seu custo por hectare aqui ou preencha em <a href="#resultado">Custos da empresa</a>.';
  });
  $('#orc2-arq').addEventListener('change', async (e) => {
    const arq = e.target.files[0]; if (!arq) return;
    try {
      const r = await lerArquivo(arq), ps = r.areas.filter((a) => !/APP|RESERVA|VEGETACAO|HIDRO|NASCENTE/i.test(a.camada || '')), im = ps.find((a) => /IMOVEL/i.test(a.camada || ''));
      const area = im ? areaHa(im.pol) : ps.reduce((s, a) => s + areaHa(a.pol), 0);
      f.areaHa.value = numIn(Math.round(area * 10) / 10); pintar(); toast(`Área lida do arquivo: ${ha(area)}.`);
    } catch (x) { toast(x.message, true); }
  });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = lerForm(f), en = entrada(), aprovado = e.submitter && e.submitter.value === 'aprovado', por = { por: N.quem() };
    if (!v.cliente) { toast('Informe o nome do produtor.', true); f.cliente.focus(); return; }
    const erros = [[f.areaHa, erroNumero(f.areaHa, 'a área', LIM.areaHa, 'ha', true)], [f.km, erroNumero(f.km, 'o deslocamento', LIM.km, 'km', false)], [f.precoHa, erroNumero(f.precoHa, 'o preço por hectare', LIM.precoHa, 'reais por hectare', true)]].find((x) => x[1]);
    if (erros) { toast(erros[1], true); erros[0].focus(); return; }
    // virar OS com preço abaixo do custo pede confirmação (antes passava direto)
    if (aprovado) { const c0 = OS.calcularOrcamento(en); if (c0.abaixoDoCusto) { confirmar('Preço abaixo do custo', `Com ${brl(c0.precoHa)}/ha você perde ${brl(c0.perda)} nesta OS. Quer virar OS assim mesmo?`, 'Virar OS assim mesmo', () => gravar(true)); return; } }
    gravar(aprovado);
  });
  function gravar(aprovado) {
    const v = lerForm(f), en = entrada(), por = { por: N.quem() };
    let os = o;
    try {
      const conhecido = d.clientes.find((c) => c.nome.trim().toLowerCase() === v.cliente.toLowerCase());
      if (!os) os = OS.novaOrdem(d, { etapa: 'orcamento', clienteId: conhecido ? conhecido.id : null, contato: { nome: v.cliente, tel: v.tel } }, por);
      else { if (!os.clienteId) os.contato = { nome: v.cliente, tel: v.tel }; if (os.etapa === 'pedido') OS.mudarEtapa(d, os, 'orcamento', por); }
      const c = OS.guardarOrcamento(d, os, en);
      if (aprovado && os.etapa === 'orcamento') OS.mudarEtapa(d, os, 'contrato', por);
      registrar(`orçamento ${os.num}: ${brl(c.total)}${c.abaixoDoCusto ? ' (abaixo do custo)' : ''}`);
    } catch (x) { toast(x.message, true); return; }
    if (!salvar()) return;
    toast(aprovado ? `${os.num} aprovada. Agora é agendar.` : `Orçamento ${os.num} salvo${en.validade ? `, vale até ${dataBr(en.validade)}` : ''}.`);
    ir(`os/${os.id}`);
  }
}

registrarTela('orcamento', telaOrcamento, { depois: depoisOrcamento, nav: 'os', css: 'css/os.css' });
