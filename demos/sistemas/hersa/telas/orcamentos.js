// Hersa · Orçamentos (#orcamentos): área lida do CAR ou KML, preço e envio pelo WhatsApp.
import { $, $$, esc, ic, n0, ha, brl, dataBr, hoje, topo, toast, lerForm, num, numIn, wa, uid, salvar, registrar } from '../nucleo.js';
import { areaHa, lerArquivo } from '../geo.js';
import { registrarTela, ir, mostra } from './roteador.js';
import { db } from './_comum.js';

function telaOrcamentos() {
  const d = db();
  return `${topo('Orçamentos', '· do arquivo do produtor ao preço em 2 minutos', '')}
  <div class="orc-grade"><section class="bloco"><header class="bloco-cab">${ic('orc')}<h2>Novo orçamento</h2></header><form class="form" id="f-orc">
    <div class="duas"><label>Produtor<input name="cliente" required></label><label>WhatsApp<input name="tel" inputmode="tel"></label></div>
    <label class="soltar-arq">${ic('baixar')} <span><b>Arraste o .zip do CAR ou o KML</b> que o produtor mandou: a área sai sozinha.</span><input type="file" id="orc-arq" accept=".zip,.kml,.kmz,.geojson,.json"></label>
    <div class="duas"><label>Área (ha)<input name="area" inputmode="decimal" required></label><label>Preço por hectare (R$)<input name="preco" inputmode="decimal" required value="${numIn(d.cfg.precoHa)}"></label></div>
    <div class="duas"><label>Deslocamento (km, ida)<input name="km" inputmode="decimal" value="0"></label><label>R$ por km rodado<input name="kmPreco" inputmode="decimal" value="${numIn(d.cfg.kmPreco)}"></label></div>
    <p class="total-form" id="orc-total"></p>
    <div class="j-acoes"><button class="bt bt-verde">${ic('zap')} Enviar no WhatsApp</button></div></form></section>
    <section class="bloco"><header class="bloco-cab">${ic('receita')}<h2>Enviados</h2></header><ul class="lista-orc">${d.orcamentos.slice().reverse().map((o) => `<li><div><b>${esc(o.numero)} · ${esc(o.cliente)}</b><small>${ha(o.areaHa)} × ${brl(o.precoHa)} + ${n0(o.km)} km · ${dataBr(o.criado)}</small></div><b>${brl(o.areaHa * o.precoHa + o.km * 2 * (o.kmPreco || d.cfg.kmPreco))}</b><button type="button" class="bt bt-p" data-virar="${esc(o.id)}">Virar contrato</button></li>`).join('') || '<li class="vazio-p">Nenhum orçamento ainda.</li>'}</ul></section></div>`;
}
const depoisOrcamentos = () => {
  const d = db(), f = $('#f-orc');
  const total = () => { const t = num(f.area.value) * num(f.preco.value) + num(f.km.value) * 2 * num(f.kmPreco.value); $('#orc-total').innerHTML = `Total: <b>${brl(t)}</b> <small>(${ha(num(f.area.value))} × ${brl(num(f.preco.value))} + ${n0(num(f.km.value) * 2)} km rodados)</small>`; return t; };
  ['area', 'preco', 'km', 'kmPreco'].forEach((k) => f[k].addEventListener('input', total)); total();
  $('#orc-arq').addEventListener('change', async (e) => { const arq = e.target.files[0]; if (!arq) return; try { const r = await lerArquivo(arq); const ps = r.areas.filter((a) => !/APP|RESERVA|VEGETACAO|HIDRO|NASCENTE/i.test(a.camada || '')); const im = ps.find((a) => /IMOVEL/i.test(a.camada || '')); const area = im ? areaHa(im.pol) : ps.reduce((s, a) => s + areaHa(a.pol), 0); f.area.value = numIn(Math.round(area * 10) / 10); total(); toast(`Área lida do arquivo: ${ha(area)}.`); } catch (x) { toast(x.message, true); } });
  f.addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(f), t = total(), n = d.seq.orc++;
    const orc = { id: uid('o'), numero: `ORC-${String(n).padStart(4, '0')}`, cliente: o.cliente, tel: o.tel, areaHa: num(o.area), precoHa: num(o.preco), km: num(o.km), kmPreco: num(o.kmPreco), criado: hoje(), status: 'enviado' };
    d.orcamentos.push(orc); registrar(`orçamento ${orc.numero}`); salvar();
    window.open(wa(o.tel, `Olá, ${o.cliente}! Orçamento ${orc.numero} da ${d.empresa.nome} para aplicação com drone:\n• Área: ${ha(orc.areaHa)} × ${brl(orc.precoHa)}/ha\n• Deslocamento: ${n0(orc.km * 2)} km\nTotal: ${brl(t)}\nInclui: relatório de cada talhão com o trajeto do drone, o clima de cada voo e a dose conferida; pausa sem custo se o vento passar de ${d.cfg.ventoMax} km/h; cobrança pela área aplicada de verdade. Validade: 10 dias.`), '_blank', 'noopener');
    mostra();
  });
  $$('[data-virar]').forEach((b) => b.addEventListener('click', () => { toast('Cadastre a fazenda do produtor e faça o contrato com a área do orçamento.'); ir('fazendas'); }));
};

registrarTela('orcamentos', telaOrcamentos, { depois: depoisOrcamentos });
