// Hersa · Começar (#comecar): a primeira OS com o mínimo, numa tela só. Seis passos: empresa, cliente, fazenda
// (o fuso sai do município), área, data e preço por hectare. Receita, drone e piloto ficam como pendência da OS
// e só travam na hora de ir a campo.
import * as N from '../nucleo.js';
import { $, esc, ic, ha, toast, lerForm, num, numIn, salvar, registrar, hoje, diaMais, dataBr } from '../nucleo.js';
import { areaHa, lerArquivo } from '../geo.js';
import { fusoDe, rotuloFuso } from '../tempo.js';
import { registrarTela, ir } from './roteador.js';
import * as OS from '../os.js';
import { optUf } from './os-detalhe.js';

const db = () => N.db;
const PADRAO = 'Minha empresa de aplicação';

function telaComecar() {
  const d = db(), nome = d.empresa.nome && d.empresa.nome !== PADRAO ? d.empresa.nome : '';
  const passo = (n, tit, corpo) => `<section class="cm-passo"><h2><i>${n}</i>${tit}</h2>${corpo}</section>`;
  return `<div class="cm">
  <header class="cm-cab"><h1>Sua primeira OS</h1><p>Seis respostas e a aplicação já está agendada. O resto você completa depois.</p></header>
  <form class="form" id="f-cm" novalidate>
    ${passo(1, 'Sua empresa', `<label>Nome da empresa<input name="empresa" required maxlength="120" value="${esc(nome)}" autocomplete="organization"></label>`)}
    ${passo(2, 'O cliente', `<label>Nome do produtor<input name="cliente" required maxlength="120" autocomplete="off"></label><label>WhatsApp dele<input name="tel" inputmode="tel" maxlength="30" autocomplete="off"></label>`)}
    ${passo(3, 'A fazenda', `<div class="os-mun"><label>Município<input name="municipio" required maxlength="80" autocomplete="off"></label><label>UF<select name="uf" required>${optUf(d.empresa.uf)}</select></label></div><p class="dica" id="cm-fuso">O horário da OS segue o município da fazenda.</p>`)}
    ${passo(4, 'A área', `<label>Hectares<input name="areaHa" inputmode="decimal" required placeholder="ex.: 120"></label>
      <label class="cm-arq">${ic('baixar')}<span>Ou escolha o KML ou o .zip do CAR</span><input type="file" id="cm-arq" accept=".zip,.kml,.kmz,.geojson,.json"></label>`)}
    ${passo(5, 'A data', `<label>Dia da aplicação<input type="date" name="dia" required value="${esc(diaMais(hoje(), 1))}"></label>`)}
    ${passo(6, 'O preço', `<label>Preço por hectare (R$)<input name="precoHa" inputmode="decimal" required value="${esc(numIn(d.cfg.precoHa))}"></label>`)}
    <p class="cm-erro" id="cm-erro" role="alert" hidden></p>
    <button class="bt bt-laranja os-prox cm-criar">Criar a OS</button>
    <p class="dica">Receita agronômica, piloto e drone entram como pendências da OS. Elas só travam na hora de voar.</p>
  </form></div>`;
}

function depoisComecar() {
  const d = db(), f = $('#f-cm'); if (!f) return;
  const erro = $('#cm-erro'), aviso = $('#cm-fuso');
  let pol = null;
  const fuso = () => { const z = fusoDe({ uf: f.uf.value, municipio: f.municipio.value }); aviso.textContent = z ? `Horário da fazenda: ${rotuloFuso(z)}.` : 'O horário da OS segue o município da fazenda.'; };
  f.uf.addEventListener('change', fuso); f.municipio.addEventListener('change', fuso); fuso();
  $('#cm-arq').addEventListener('change', async (e) => {
    const arq = e.target.files[0]; if (!arq) return;
    try {
      const r = await lerArquivo(arq), ps = r.areas.filter((a) => !/APP|RESERVA|VEGETACAO|HIDRO|NASCENTE/i.test(a.camada || '')), maior = ps.slice().sort((a, b) => areaHa(b.pol) - areaHa(a.pol))[0];
      if (!maior) throw new Error('Não achei área de lavoura nesse arquivo.');
      pol = maior.pol; f.areaHa.value = numIn(Math.round(areaHa(pol) * 10) / 10); toast(`Área lida do arquivo: ${ha(areaHa(pol))}.`);
    } catch (x) { toast(x.message, true); }
  });
  f.areaHa.addEventListener('input', () => { pol = null; }); // digitou a área: vale o número, não o desenho do arquivo
  f.addEventListener('submit', (e) => {
    e.preventDefault(); const v = lerForm(f);
    const falta = [['empresa', 'o nome da empresa'], ['cliente', 'o nome do produtor'], ['municipio', 'o município'], ['uf', 'a UF'], ['areaHa', 'a área'], ['dia', 'a data'], ['precoHa', 'o preço por hectare']]
      .find(([k]) => !v[k] || ((k === 'areaHa' || k === 'precoHa') && !(num(v[k]) > 0)));
    if (falta) { erro.textContent = `Falta ${falta[1]}.`; erro.hidden = false; f[falta[0]].focus(); return; }
    let r;
    try {
      r = OS.primeiraOS(d, { empresa: v.empresa, cliente: v.cliente, tel: v.tel, municipio: v.municipio, uf: v.uf, areaHa: num(v.areaHa), pol, dia: v.dia, precoHa: num(v.precoHa) }, { por: N.quem() });
      if (!d.empresa.uf) d.empresa.uf = v.uf;
      registrar(`primeira OS ${r.ordem.num} para ${r.cliente.nome}`);
    } catch (x) { erro.textContent = x.message; erro.hidden = false; return; }
    if (!salvar()) return;
    toast(`${r.ordem.num} criada e agendada para ${dataBr(v.dia)}.`);
    ir(`os/${r.ordem.id}`);
  });
}

registrarTela('comecar', telaComecar, { depois: depoisComecar, nav: 'os', css: 'css/os.css' });
