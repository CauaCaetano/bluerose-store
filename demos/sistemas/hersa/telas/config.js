// Hersa · Configurações (#config): empresa, regras de clima, conta, cópia e restauração, importação de clientes e histórico.
import * as N from '../nucleo.js';
import { optUf, $, $$, esc, ic, dataBr, hoje, topo, confirmar, toast, lerForm, num, numIn, uid, salvar, registrar } from '../nucleo.js';
import { vazio } from '../dados.js';
import { TIPOS, AVISO_NORMA } from '../sensiveis.js';
import { registrarTela, mostra } from './roteador.js';
import { db, conta } from './_comum.js';
import { exportarTudo, lerExportacao, tabelasTudo, geojsonTalhoes, kmlDe, pdfRelatorio } from '../relatorios.js';
import { gerarXlsx } from '../../base/xlsx.js';
import { entregar, HERSA } from '../pdf.js';

function telaConfig() {
  const d = db(), e = d.empresa, c = d.cfg;
  return `${topo('Configurações', '', '')}
  <div class="cfg-grade">
  <section class="bloco"><header class="bloco-cab">${ic('casa')}<h2>Empresa (aparece no relatório e no contrato)</h2></header><form class="form" id="f-emp">
    <label>Nome<input name="nome" required value="${esc(e.nome)}"></label><div class="duas"><label>CNPJ<input name="cnpj" value="${esc(e.cnpj)}"></label><label>WhatsApp<input name="tel" value="${esc(e.tel)}"></label></div>
    <div class="duas"><label>Cidade<input name="cidade" value="${esc(e.cidade)}"></label><label>UF<select name="uf">${optUf(e.uf)}</select></label></div>
    <div class="duas"><label>Registro MAPA<input name="regMapa" value="${esc(e.regMapa)}"></label><label>SIPEAGRO<input name="sipeagro" value="${esc(e.sipeagro)}"></label></div>
    <div class="j-acoes"><button class="bt bt-laranja">Salvar</button></div></form></section>
  <section class="bloco"><header class="bloco-cab">${ic('vento')}<h2>Regras de clima (liberam ou travam o voo)</h2></header><form class="form" id="f-cl">
    <div class="duas"><label>Vento máximo (km/h)<input name="ventoMax" inputmode="decimal" value="${numIn(c.ventoMax)}"></label><label>Vento mínimo (km/h)<input name="ventoMin" inputmode="decimal" value="${numIn(c.ventoMin)}"></label></div>
    <div class="duas"><label>Delta T mínimo (°C)<input name="deltaMin" inputmode="decimal" value="${numIn(c.deltaMin)}"></label><label>Delta T máximo (°C)<input name="deltaMax" inputmode="decimal" value="${numIn(c.deltaMax)}"></label></div>
    <div class="duas"><label>Temperatura máxima (°C)<input name="tempMax" inputmode="decimal" value="${numIn(c.tempMax)}"></label><label>Umidade mínima (%)<input name="umidMin" inputmode="decimal" value="${numIn(c.umidMin)}"></label></div>
    <div class="duas"><label>Largura da faixa (m)<input name="largura" inputmode="decimal" value="${numIn(c.largura)}"></label><label>Contestação do produtor (h)<input name="contestacaoH" inputmode="numeric" value="${esc(c.contestacaoH)}"></label></div>
    <div class="duas"><label>Preço padrão por ha (R$)<input name="precoHa" inputmode="decimal" value="${numIn(c.precoHa)}"></label><label>Pagamento padrão (dias após o aceite)<input name="pagamentoDias" inputmode="numeric" value="${esc(c.pagamentoDias)}"></label></div>
    <div class="j-acoes"><button class="bt bt-laranja">Salvar regras</button></div></form></section>
  <section class="bloco"><header class="bloco-cab">${ic('arvore')}<h2>Faixas de segurança (m)</h2></header><form class="form" id="f-fx">
    <p class="dica">${esc(AVISO_NORMA)}${c.exemplo && c.exemplo.faixas ? ' <b>Os números abaixo são exemplo da demonstração.</b>' : ''}</p>
    <div class="cfg-faixas">${Object.entries(TIPOS).map(([k, t]) => `<label>${esc(t.rotulo)}<input name="${k}" inputmode="numeric" value="${numIn((c.faixas || {})[k])}" placeholder="não definida"></label>`).join('')}</div>
    <div class="j-acoes"><button class="bt bt-laranja">Salvar faixas</button></div></form></section>
  <section class="bloco"><header class="bloco-cab">${ic('equipe')}<h2>Minha conta</h2></header>
    ${conta() ? `<div class="cfg-bts"><button type="button" class="bt" data-conta="perfil">Meu perfil</button><button type="button" class="bt" data-conta="equipe">Equipe e convites</button><button type="button" class="bt" data-conta="assinatura">Minha assinatura</button><button type="button" class="bt" data-conta="configuracoes">Conta e segurança</button><button type="button" class="bt bt-verm" data-conta="sair">Sair</button></div>`
    : '<p>Esta é a demonstração: os dados ficam só neste aparelho. Para usar de verdade, assine o Hersa e entre com o seu e-mail; a conta começa em branco e a equipe entra por convite.</p><a class="bt bt-laranja" target="_top" href="../../../app/hersa/">Assinar o Hersa</a>'}
    <p><button type="button" class="bt" data-letra>Aa · tamanho da letra</button></p></section>
  <section class="bloco cfg-marca"><header class="bloco-cab">${ic('receita')}<h2>Marca no relatório</h2></header>
    <p class="dica">O logo e a cor da empresa saem no PDF do relatório, no dossiê e no relatório MAPA.</p>
    <div class="cfg-marca-linha"><div class="cfg-logo" id="cfg-logo">${e.logoMini ? `<img src="${esc(e.logoMini)}" alt="Logo da empresa">` : '<span>sem logo</span>'}</div>
      <div class="cfg-bts"><label class="bt">Escolher logo (PNG ou JPG)<input type="file" id="logo-arq" accept="image/png,image/jpeg,image/webp" hidden></label>${e.logoMini ? '<button type="button" class="bt" data-tira-logo>Tirar logo</button>' : ''}
      <label class="cfg-cor">Cor da marca<input type="color" id="marca-cor" value="${esc(/^#[0-9a-f]{6}$/i.test(e.marcaCor || '') ? e.marcaCor : HERSA.verde)}"></label><button type="button" class="bt" data-pdf-exemplo>Ver PDF de exemplo</button></div></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('baixar')}<h2>Cópia, exportação e trazer dados</h2></header>
    <p class="dica">Os dados são seus. “Exportar tudo” junta num .zip: a cópia que o Hersa restaura, planilhas (CSV e Excel), mapas (KML, GeoJSON e shapefile), trajetos e anexos. Na conta, os dados já ficam na nuvem; a cópia é uma garantia a mais.</p>
    <div class="cfg-bts"><button type="button" class="bt bt-laranja" data-exportar>${ic('baixar')} Exportar tudo (.zip)</button><button type="button" class="bt" data-excel>Excel</button><button type="button" class="bt" data-kml>Talhões (KML)</button><button type="button" class="bt" data-copia>${ic('baixar')} Só a cópia (.json)</button><label class="bt">Restaurar cópia (.zip ou .json)<input type="file" id="restaura" accept=".json,.zip,application/json,application/zip" hidden></label><label class="bt">Trazer clientes (CSV)<input type="file" id="cli-csv" accept=".csv,.txt" hidden></label></div>
    ${conta() ? '' : '<p><button type="button" class="bt" data-recomecar>Recomeçar a demonstração</button> <button type="button" class="bt" data-branco>Ver a conta em branco</button></p>'}</section>
  <section class="bloco"><header class="bloco-cab">${ic('receita')}<h2>Histórico de alterações</h2></header><ul class="log">${d.log.slice(0, 30).map((l) => `<li><small>${dataBr(l.em)} ${esc(String(l.em || '').slice(11, 16))} · ${esc(l.quem)}</small> ${esc(l.acao)}</li>`).join('') || '<li class="vazio-p">Nada ainda.</li>'}</ul></section>
  </div>`;
}
const depoisConfig = () => {
  const d = db();
  $('#f-emp').addEventListener('submit', (e) => { e.preventDefault(); Object.assign(d.empresa, lerForm(e.target)); d.empresa.uf = (d.empresa.uf || '').toUpperCase(); registrar('alterou os dados da empresa'); salvar(); { const b = $('#demo-emp'); if (b && d.empresa.nome) b.textContent = d.empresa.nome; } toast('Empresa salva.'); });
  $('#f-cl').addEventListener('submit', (e) => { e.preventDefault(); const o = lerForm(e.target); Object.keys(o).forEach((k) => { d.cfg[k] = num(o[k]); }); registrar('alterou as regras de clima'); salvar(); toast('Regras salvas.'); });
  $('#f-fx').addEventListener('submit', (e) => { e.preventDefault(); const o = lerForm(e.target); d.cfg.faixas = d.cfg.faixas || {}; Object.keys(TIPOS).forEach((k) => { const v = num(o[k]); d.cfg.faixas[k] = v != null && v > 0 ? v : null; }); if (d.cfg.exemplo) d.cfg.exemplo.faixas = false; registrar('alterou as faixas de segurança'); salvar(); toast('Faixas salvas.'); mostra(); });
  $$('[data-conta]').forEach((b) => b.addEventListener('click', () => { const f = window.veltriaAbrir && window.veltriaAbrir[b.dataset.conta]; if (f) f(); }));
  $('[data-copia]').addEventListener('click', () => N.baixar(`hersa-copia-${hoje()}.json`, JSON.stringify(d), 'application/json'));
  ligarMarca(d); ligarExportacao(d);
  $('#restaura').addEventListener('change', async (e) => { const arq = e.target.files[0]; if (!arq) return; e.target.value = '';
    let r; try { r = await lerExportacao(await arq.arrayBuffer()); } catch (x2) { console.error(x2); r = null; }
    if (!r || !r.ok) { toast((r && r.erros && r.erros[0]) || 'Esse arquivo não é uma cópia do Hersa.', true); return; }
    // antes de trocar, mostra o que muda: quantos itens de cada lista existem hoje e quantos vêm na cópia
    const muda = N.compararCopia(N.db, r.db).map((m) => (m.colecao === 'empresa' ? `empresa: “${m.antes || 'sem nome'}” vira “${m.depois || 'sem nome'}”` : `${m.rotulo}: ${m.antes} hoje, ${m.depois} na cópia`));
    const texto = `Os dados atuais são trocados pelos da cópia. ${muda.length ? `O que muda: ${muda.join('; ')}.` : 'A cópia tem as mesmas quantidades de hoje.'}${(r.avisos || []).length ? ` Atenção: ${r.avisos.join(' ')}` : ''}`;
    confirmar('Restaurar a cópia?', texto, 'Restaurar', async () => {
      N.trocarDados(r.db);
      const f = window.hersaFila; let tj = 0;
      if (f && f.guardarTrajeto) for (const t of r.trajetos || []) { try { await f.guardarTrajeto(t.vooId, t.linha); tj++; } catch (x) { /* segue */ } }
      toast(`Cópia restaurada.${tj ? ` ${tj} ${tj === 1 ? 'trajeto de volta' : 'trajetos de volta'}.` : ''}`); mostra();
    });
  });
  $('#cli-csv').addEventListener('change', async (e) => {
    const arq = e.target.files[0]; if (!arq) return; const ls = (await arq.text()).split(/\r?\n/).filter((l) => l.trim()); const sep = ls[0].includes(';') ? ';' : ',';
    const cab0 = ls[0].split(sep).map((x) => x.trim().toLowerCase()), i = (re) => cab0.findIndex((x) => re.test(x));
    const iN = i(/nome|cliente|produtor/), iT = i(/tel|whats|cel/), iD = i(/cpf|cnpj|doc/); if (iN < 0) { toast('Não achei a coluna “nome” no arquivo.', true); return; }
    let n = 0; ls.slice(1).forEach((l) => { const c = l.split(sep); const nome = (c[iN] || '').trim(); if (!nome || d.clientes.some((x) => x.nome.toLowerCase() === nome.toLowerCase())) return; d.clientes.push({ id: uid('c'), nome, tel: iT >= 0 ? c[iT] : '', doc: iD >= 0 ? c[iD] : '', contato: '' }); n++; });
    registrar(`trouxe ${n} clientes de planilha`); salvar(); toast(`${n} clientes trazidos.`);
  });
  $('[data-recomecar]') && $('[data-recomecar]').addEventListener('click', () => { const r = $('#recomecar'); if (r) r.click(); });
  $('[data-branco]') && $('[data-branco]').addEventListener('click', () => confirmar('Ver a conta em branco?', 'É como a conta começa depois de assinar. Para voltar ao exemplo, use “Recomeçar a demonstração”.', 'Ver em branco', () => { N.trocarDados(vazio('Minha empresa de aplicação')); mostra(); }));
};

// logo: reduz no aparelho para até 256 px (PNG) e guarda em empresa.logoMini (até 100 KB)
function ligarMarca(d) {
  const arq = $('#logo-arq'); if (!arq) return;
  arq.addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { toast('Use um arquivo PNG ou JPG.', true); return; }
    try {
      const url = URL.createObjectURL(f), img = new Image();
      await new Promise((ok, erro) => { img.onload = ok; img.onerror = erro; img.src = url; });
      let lado = 256, dado = '';
      for (let i = 0; i < 4; i++) {
        const k = Math.min(1, lado / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); dado = cv.toDataURL('image/png');
        if (dado.length <= 100 * 1024 * 1.37) break; lado = Math.round(lado * 0.7);
      }
      URL.revokeObjectURL(url);
      d.empresa.logoMini = dado; registrar('trocou o logo da empresa'); salvar(); toast('Logo salvo.'); mostra();
    } catch (x) { toast('Não consegui ler essa imagem.', true); }
  });
  const tira = $('[data-tira-logo]'); if (tira) tira.addEventListener('click', () => { delete d.empresa.logoMini; registrar('tirou o logo da empresa'); salvar(); mostra(); });
  $('#marca-cor').addEventListener('change', (e) => { d.empresa.marcaCor = e.target.value; registrar('trocou a cor da marca'); salvar(); toast('Cor salva.'); });
  $('[data-pdf-exemplo]').addEventListener('click', async (e) => {
    const a = (d.aplicacoes || []).find((x) => x.status === 'concluida' && x.lacre) || (d.aplicacoes || []).find((x) => x.status === 'concluida');
    if (!a) { toast('Encerre uma aplicação para ver o PDF de exemplo.', true); return; }
    e.currentTarget.disabled = true;
    try { const r = await pdfRelatorio(d, a, {}); await entregar(r.blob, r.nome, {}); } catch (x) { toast('Não consegui gerar o PDF.', true); } finally { e.currentTarget.disabled = false; }
  });
}
// exportação: trajetos guardados fora do documento e anexos vêm da fila (armazém do aparelho), quando houver
function ligarExportacao(d) {
  $('[data-exportar]').addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true; const txt = b.innerHTML; b.textContent = 'Juntando…';
    try {
      const f = window.hersaFila, trajetos = {}, anexos = [];
      if (f && f.buscarTrajeto) for (const a of d.aplicacoes || []) for (const v of a.voos || []) { if ((v.linha || []).length > 1 && !v.linhaSimplificada) continue; try { const l = await f.buscarTrajeto(v.id, v.trajeto && v.trajeto.caminho); if (l && l.length > 1) trajetos[v.id] = l; } catch (x) { /* sem trajeto guardado */ } }
      if (f && f.listarAnexos) { try { (await f.listarAnexos()).forEach((x) => anexos.push(x)); } catch (x) { /* sem anexos */ } }
      const r = await exportarTudo(d, { trajetos, anexos });
      await entregar(r.blob, r.nome, {}); registrar('exportou todos os dados'); salvar(); toast(`Exportação pronta: ${r.arquivos.length} arquivos.`);
    } catch (x) { console.error(x); toast('Não consegui exportar.', true); } finally { b.disabled = false; b.innerHTML = txt; }
  });
  $('[data-excel]').addEventListener('click', async () => { const t = tabelasTudo(d); await entregar(gerarXlsx(Object.entries(t).map(([nome, linhas]) => ({ nome, linhas }))), `hersa-dados-${hoje()}.xlsx`, {}); });
  $('[data-kml]').addEventListener('click', async () => { await entregar(new Blob([kmlDe(geojsonTalhoes(d), 'Talhões')], { type: 'application/vnd.google-earth.kml+xml' }), `talhoes-${hoje()}.kml`, {}); });
}
registrarTela('config', telaConfig, { depois: depoisConfig, css: 'css/config.css' });
