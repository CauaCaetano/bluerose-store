// Hersa · Relatório MAPA do mês (#mapa): meses com situação, validação campo a campo por aplicação, completar o que falta,
// planilha oficial do MAPA preenchida, conferência (Excel e CSV) e PDF, mês sem voo ("NENHUMA ATIVIDADE REALIZADA"), protocolo do SEI e fechamento com lacre
// 'mapa_mes' no servidor. A lista de colunas mora em relatorios.js (COLUNAS_MAPA), num lugar só.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, ha, dataBr, topo, abrir, fechar, cab, lerForm, toast, salvar, registrar, confirmar, hoje } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db, pl } from './_comum.js';
import * as R from '../relatorios.js';
import * as M from '../planilha-mapa.js';
import { entregar, podeCompartilhar, carregarJsPDF } from '../pdf.js';

// o recibo 'mapa_mes' do servidor é tratado em app.js (fila.ao('lacre')) com registrarServidorMes

const ROT = { aberto: ['Aberto', 'ambar'], fechado: ['Fechado', 'verde'] };
const mesSel = () => { const ms = R.mesesDisponiveis(db(), hoje()); const s = sessionStorage.getItem('hersa-mapa-mes'); return ms.includes(s) ? s : R.mesAnterior(hoje()); };

function telaMapa() {
  const d = db(), mes = mesSel(), v = R.validarMes(d, mes), reg = (d.mapaMeses || {})[mes] || {}, est = R.estadoMes(d, mes);
  const meses = R.mesesDisponiveis(d, hoje()), lemb = R.lembretesMapa(d, hoje());
  const area = v.aplicacoes.reduce((s, x) => s + R.areaDe(d, x.a), 0), prontas = v.aplicacoes.filter((x) => !x.pendencias.length).length;
  const L = reg.lacre, rasc = !v.ok;
  return `${topo('Relatório MAPA', '· Portaria 298: relatório do mês pelo SEI até o dia 15 do mês seguinte')}
  ${lemb.map((l) => `<p class="mm-lembrete mm-${esc(l.nivel)}" role="status">${ic('relogio')} ${esc(l.texto)}</p>`).join('')}
  <div class="filtros mm-meses" role="tablist" aria-label="Mês">${meses.map((k) => `<button type="button" role="tab" aria-selected="${k === mes}" class="filtro ${k === mes ? 'ativo' : ''}" data-mes="${esc(k)}">${esc(k.split('-').reverse().join('/'))}${R.estadoMes(d, k) === 'fechado' ? ' ✓' : ''}</button>`).join('')}</div>
  <section class="mm-cab">
    <div><h2>${esc(R.nomeMes(mes))}</h2><p>Entrega até <b>${dataBr(R.prazoMes(mes))}</b> · ${chip(...(ROT[est] || ROT.aberto))}${reg.protocoloSei ? ` · protocolo SEI <b>${esc(reg.protocoloSei)}</b>` : ''}</p></div>
    <div class="mm-kpis"><div><small>Aplicações</small><b>${v.aplicacoes.length}</b></div><div><small>Área</small><b>${ha(area)}</b></div><div><small>Prontas</small><b class="verde-t">${prontas}</b></div><div><small>Pendências</small><b class="${v.pendencias ? 'laranja' : ''}" data-pendencias>${v.pendencias}</b></div></div>
  </section>
  ${v.semAtividade ? `<p class="mm-nenhuma" data-sem-atividade>${ic('receita')} Nenhuma aplicação concluída em ${esc(R.nomeMes(mes))}. O relatório é obrigatório mesmo assim: a planilha e o PDF saem com <b>${esc(R.NENHUMA)}</b>.</p>` : ''}
  ${v.empresa.length ? `<section class="bloco mm-pend"><header class="bloco-cab">${ic('alerta')}<h2>Dados da empresa</h2></header><ul>${v.empresa.map((p) => `<li><b>${esc(p.titulo)}</b>: ${esc(p.motivo)} <a href="#config">Configurações</a></li>`).join('')}</ul></section>` : ''}
  ${v.aplicacoes.length ? `<section class="bloco"><header class="bloco-cab">${ic('ok')}<h2>Conferência campo a campo</h2><span class="cab-info">${v.pendencias ? `${pl(v.pendencias, 'exigido')} faltando` : 'tudo que a Portaria exige está preenchido'}${v.recomendados ? ` · ${pl(v.recomendados, 'recomendado')}` : ''}</span></header>
    <p class="mm-legenda"><span class="mm-sel mm-sel-exige">Exigido pela Portaria</span> falta = o mês não fecha. <span class="mm-sel mm-sel-rec">Recomendado</span> falta = só um aviso, o mês fecha do mesmo jeito.</p>
    <ul class="mm-aps">${v.aplicacoes.map((x) => `<li class="mm-ap ${x.pendencias.length ? 'mm-falta' : 'mm-ok'}" data-ap="${esc(x.id)}">
      <div class="mm-ap-cab"><a href="#aplicacao/${esc(x.id)}"><b>${esc(x.rotulo)}</b></a><span>${esc(x.valores.area)} ha · ${esc(x.valores.produto || 'sem produto')}</span>${x.pendencias.length ? chip(`${x.pendencias.length} faltando`, 'laranja') : x.avisos.length ? chip(`pronta · ${pl(x.avisos.length, 'aviso')}`, 'ambar') : chip('pronta', 'verde')}</div>
      ${x.pendencias.length ? `<p class="mm-sub">Exigido pela Portaria, falta:</p><ul class="mm-campos" data-exigidos>${x.pendencias.map((p) => `<li data-campo="${esc(p.chave)}"><b>${esc(p.titulo)}</b> <span>${esc(p.motivo)}</span></li>`).join('')}</ul>` : ''}
      ${x.avisos.length ? `<p class="mm-sub">Recomendado (não bloqueia):</p><ul class="mm-campos mm-recom" data-recomendados>${x.avisos.map((p) => `<li data-aviso="${esc(p.chave)}"><b>${esc(p.titulo)}</b> <span>${esc(p.motivo)}</span></li>`).join('')}</ul>` : ''}
      ${x.pendencias.some((p) => p.complementa) ? `<button type="button" class="bt bt-laranja" data-completar="${esc(x.id)}">Completar ${pl(x.pendencias.filter((p) => p.complementa).length, 'campo')}</button>`
        : x.avisos.some((p) => p.complementa) ? `<button type="button" class="bt" data-completar="${esc(x.id)}">Completar ${pl(x.avisos.filter((p) => p.complementa).length, 'campo recomendado', 'campos recomendados')}</button>` : ''}
    </li>`).join('')}</ul></section>` : ''}
  <section class="bloco mm-gerar"><header class="bloco-cab">${ic('baixar')}<h2>Planilha oficial do MAPA</h2>${rasc && !v.semAtividade ? '<span class="cab-info laranja">sai como RASCUNHO até zerar as pendências</span>' : ''}</header>
    ${M.VERSOES[mes.slice(0, 4)] ? `<p class="dica">O Hersa preenche a aba de ${esc(R.nomeMes(mes).split(' ')[0])} na planilha do MAPA, versão ${esc(M.VERSOES[mes.slice(0, 4)].versao)}. Ela é uma só para o ano inteiro: se você já enviou outros meses, escolha a sua e eles continuam lá.</p>`
    : `<p class="dica">O Hersa ainda não tem a planilha de ${esc(mes.slice(0, 4))}. Baixe a nova na <a href="${esc(M.PASTA_MAPA)}" target="_blank" rel="noopener">página do MAPA</a> e escolha o arquivo aqui: o Hersa preenche nela.</p>`}
    <div class="mm-bts">${M.VERSOES[mes.slice(0, 4)] ? `<button type="button" class="bt bt-laranja" data-oficial>${ic('baixar')} Preencher uma planilha nova</button>` : ''}<button type="button" class="bt" data-minha>Preencher a minha planilha do ano</button><input type="file" data-arquivo accept=".xlsx" hidden aria-label="Sua planilha do MAPA"></div>
    <h3 class="mm-h3">Para conferir e guardar</h3>
    <div class="mm-bts"><button type="button" class="bt" data-pdf>${ic('receita')} PDF</button><button type="button" class="bt" data-xlsx>Excel de conferência</button><button type="button" class="bt" data-csv>CSV</button></div>
    <p class="dica">Estes saem com os campos da Portaria MAPA 298/2021 (art. 10 e 11), inclusive altura, ponta e clima. O MAPA recebe a planilha oficial.</p></section>
  <section class="bloco mm-fechar"><header class="bloco-cab">${ic('lacre')}<h2>${L ? 'Mês fechado' : 'Fechar o mês'}</h2></header>
    ${L ? `<p data-mes-fechado>Fechado em ${esc(R.quandoLocal(L.em, N.fuso()))}${L.por ? ` por ${esc(L.por)}` : ''}. Código <b class="verde-t">${esc(N.codigoCurto(L.hash))}</b>${L.versao > 1 ? ` · versão ${L.versao} (${esc(L.motivo || '')})` : ''}.</p>
      <p class="${L.servidor ? 'mini-ok' : 'aviso-a'}" data-lacre-mes="${L.servidor ? 'servidor' : 'aguardando'}">${L.servidor ? `Registrado no servidor em ${esc(R.quandoLocal(L.servidor.recebido, N.fuso()))}.` : window.veltriaConta ? 'Lacrado no aparelho, aguardando o servidor (sobe sozinho com sinal).' : 'Demonstração: o lacre fica só neste aparelho.'}</p>
      <button type="button" class="bt" data-reabrir>Corrigir o mês (nova versão com motivo)</button>`
    : `<form class="form" id="f-fechar"><p class="dica">Depois de enviar pelo SEI, anote o protocolo e feche o mês: o sistema lacra o relatório (registro só de inclusão no servidor).</p>
      <div class="duas"><label>Protocolo do SEI<input name="protocoloSei" required autocomplete="off" placeholder="ex.: 21000.012345/2026-01"></label><label>Enviado em<input name="enviadoEm" type="date" value="${esc(hoje())}"></label></div>
      <div class="j-acoes"><button class="bt bt-verde" ${v.ok ? '' : 'disabled aria-disabled="true"'}>Fechar ${esc(R.nomeMes(mes))}</button></div>
      ${v.ok ? '' : `<p class="aviso-a">Resolva ${v.pendencias === 1 ? 'a pendência' : `as ${v.pendencias} pendências`} acima para fechar o mês.</p>`}</form>`}
  </section>`;
}

const depoisMapa = () => {
  carregarJsPDF().catch(() => {}); // deixa a biblioteca de PDF pronta enquanto há rede (sem sinal, o sw.js já a guardou)
  const d = db(), mes = mesSel();
  Object.keys(d.mapaMeses || {}).forEach((k) => { const L = d.mapaMeses[k].lacre; if (L && !L.servidor && !L.naFila && R.enfileirarMes(d, k)) salvar(); });
  $$('[data-mes]').forEach((b) => b.addEventListener('click', () => { sessionStorage.setItem('hersa-mapa-mes', b.dataset.mes); mostra(); }));
  $$('[data-completar]').forEach((b) => b.addEventListener('click', () => completar(b.dataset.completar)));
  const gerar = (fazer) => async (e) => {
    const b = e.currentTarget; if (b.disabled) return;
    const v = R.validarMes(db(), mes);
    const vai = async () => { b.disabled = true; try { await fazer(); } catch (x) { console.error(x); toast(x.message || 'Não consegui gerar.', true); } finally { b.disabled = false; } };
    if (!v.ok && !v.semAtividade) confirmar('Gerar como rascunho?', `Ainda há ${pl(v.pendencias, 'campo')} faltando. O arquivo sai marcado como RASCUNHO e com a aba de pendências.`, 'Gerar rascunho', vai); else vai();
  };
  // planilha oficial: o resultado abre numa janela com o que falta escolher, antes de baixar
  const oficial = async (b, pegar, minha) => {
    if (b.disabled) return; b.disabled = true; const antes = b.innerHTML; b.textContent = 'Preenchendo…';
    try { await janelaOficial(mes, await pegar(), minha); } catch (x) { console.error(x); toast(x.message || 'Não consegui preencher.', true); } finally { b.disabled = false; b.innerHTML = antes; }
  };
  const bo = $('[data-oficial]'), bm = $('[data-minha]'), arq = $('[data-arquivo]');
  if (bo) bo.addEventListener('click', () => oficial(bo, () => M.baixarOficial(mes.slice(0, 4)), false));
  bm.addEventListener('click', () => arq.click());
  arq.addEventListener('change', () => { const f = arq.files[0]; arq.value = ''; if (f) oficial(bm, () => f.arrayBuffer(), true); });
  $('[data-xlsx]').addEventListener('click', gerar(async () => { await entregar(R.planilhaMapa(db(), mes), `MAPA-${mes}.xlsx`, { compartilhar: podeCompartilhar('a.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') }); toast('Planilha pronta.'); }));
  $('[data-csv]').addEventListener('click', gerar(async () => { await entregar(new Blob([R.csvMapa(db(), mes)], { type: 'text/csv;charset=utf-8' }), `MAPA-${mes}.csv`, {}); toast('CSV pronto.'); }));
  $('[data-pdf]').addEventListener('click', gerar(async () => { const r = await R.pdfMapaMes(db(), mes); await entregar(r.blob, r.nome, { compartilhar: podeCompartilhar(r.nome) }); toast(`PDF pronto: ${r.nome}`); }));
  const f = $('#f-fechar');
  if (f) f.addEventListener('submit', async (e) => {
    e.preventDefault(); const o = lerForm(f);
    try {
      await R.fecharMes(db(), mes, { protocoloSei: o.protocoloSei, enviadoEm: o.enviadoEm || null, por: N.quem() });
      registrar(`fechou o relatório MAPA de ${R.nomeMes(mes)} (protocolo ${o.protocoloSei})`); salvar(); toast('Mês fechado e lacrado.'); mostra();
    } catch (x) { toast(x.message, true); }
  });
  const re = $('[data-reabrir]');
  if (re) re.addEventListener('click', () => {
    const reg = db().mapaMeses[mes];
    abrir(`${cab('Corrigir o mês', 'O lacre anterior continua guardado. A nova versão leva o motivo.')}<form class="form" id="f-re">
      <label>Protocolo do SEI<input name="protocoloSei" required value="${esc(reg.protocoloSei || '')}"></label><label>Motivo<input name="motivo" required minlength="3" placeholder="ex.: reenviado com a altura de voo corrigida"></label>
      <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Lacrar nova versão</button></div></form>`, (j) => $('#f-re', j).addEventListener('submit', async (e) => {
      e.preventDefault(); const o = lerForm(e.target);
      try { await R.fecharMes(db(), mes, { protocoloSei: o.protocoloSei, motivo: o.motivo, por: N.quem() }); registrar(`corrigiu o relatório MAPA de ${R.nomeMes(mes)}: ${o.motivo}`); salvar(); fechar(); toast('Nova versão lacrada.'); mostra(); }
      catch (x) { toast(x.message, true); }
    }));
  });
};

// preenche e mostra o resultado; produto fora da lista do MAPA é escolhido aqui e fica guardado no cadastro
async function janelaOficial(mes, buf, minha) {
  const d = db(), pl0 = await M.abrirPlanilha(buf), v = R.validarMes(d, mes);
  const { blob, meses } = await M.preencher(d, { pl: pl0, meses: minha ? [mes] : M.mesesDoAno(d, mes) });
  const este = meses.find((m) => m.mes === mes), avisos = new Map(), produtos = new Map();
  meses.forEach((m) => m.aplicacoes.forEach((a) => a.avisos.forEach((x) => { if (x.produtoId) produtos.set(x.produtoId, x); else { const k = x.texto; if (!avisos.has(k)) avisos.set(k, []); avisos.get(k).push(a.rotulo); } })));
  const pend = v.pendencias, rasc = !!(pend || avisos.size || produtos.size), nome = `${rasc ? 'RASCUNHO-' : ''}Relatorio-MAPA-${mes.slice(0, 4)}-${este.aba}.xlsx`;
  const outros = meses.filter((m) => m.mes !== mes).map((m) => m.aba), antes = +mes.slice(5, 7) - meses.length;
  abrir(`${cab('Planilha oficial do MAPA', este.semAtividade ? `Aba ${este.aba}: ${R.NENHUMA}.` : `Aba ${este.aba}: ${pl(este.linhas, 'linha')} de ${pl(este.aplicacoes.length, 'aplicação', 'aplicações')}.`)}
    <div class="mm-res" data-resultado>
    ${este.trocadas ? `<p>${este.trocadas === 1 ? 'A linha que já estava' : `As ${este.trocadas} linhas que já estavam`} na aba ${este.aba} ${este.trocadas === 1 ? 'foi trocada' : 'foram trocadas'} pelo que está no Hersa.</p>` : ''}
    ${!minha && outros.length ? `<p>Também entraram as abas ${esc(outros.join(', '))}, com o que está no Hersa.</p>` : ''}
    ${!minha && antes > 0 ? '<p class="aviso-a">Os meses anteriores sem registro no Hersa ficam como o MAPA entrega: NENHUMA ATIVIDADE REALIZADA. Se você voou neles, use a sua planilha do ano.</p>' : ''}
    ${pend ? `<p class="aviso-a">Ainda ${pend === 1 ? 'falta 1 dado exigido' : `faltam ${pend} dados exigidos`} neste mês. Veja a conferência na tela.</p>` : ''}
    ${produtos.size ? `<h3 class="mm-h3">Ache o produto na lista do MAPA</h3>${[...produtos.keys()].map((id) => { const p = d.produtos.find((x) => x.id === id) || {}; return `<div class="form mm-prod" data-prod="${esc(id)}"><label>${esc(p.nome || 'Produto')}<input type="search" autocomplete="off" placeholder="digite o nome como está no rótulo"></label><ul class="mm-ach"></ul></div>`; }).join('')}<p class="dica">A escolha fica guardada: no próximo mês ele já entra sozinho.</p>` : ''}
    ${avisos.size ? `<h3 class="mm-h3">Confira na planilha</h3><ul class="mm-campos">${[...avisos].map(([t, l]) => `<li>${esc(t)} <span>${esc(l.length > 2 ? `${l.slice(0, 2).join('; ')} e mais ${l.length - 2}` : l.join('; '))}</span></li>`).join('')}</ul>` : ''}
    <p>Abra no Excel, confira e salve antes de anexar no SEI.</p></div>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button type="button" class="bt bt-laranja" data-baixar-oficial>${rasc ? 'Baixar rascunho' : 'Baixar planilha'}</button></div>`, (j) => {
    $('[data-baixar-oficial]', j).addEventListener('click', async () => { await entregar(blob, nome, { compartilhar: podeCompartilhar(nome, blob.type) }); toast('Planilha pronta.'); });
    $$('[data-prod]', j).forEach((c) => {
      const ul = $('.mm-ach', c), inp = $('input', c);
      const lista = () => { const l = M.buscarProduto(pl0.listas, inp.value, 8); ul.innerHTML = l.map((p, i) => `<li><button type="button" class="bt" data-i="${i}"><b>${esc(p.nome)}</b> <small>${esc(p.classe.replace(/_/g, ' '))}</small></button></li>`).join('') || (inp.value.trim().length > 1 ? '<li class="dica">Nada com esse nome na lista do MAPA.</li>' : '');
        $$('[data-i]', ul).forEach((b) => b.addEventListener('click', async () => {
          const alvo = db().produtos.find((x) => x.id === c.dataset.prod), e = l[+b.dataset.i]; if (!alvo) return;
          alvo.nomeMapa = { classe: e.classe, nome: e.nome }; registrar(`ligou o produto ${alvo.nome} à lista do MAPA`); salvar();
          try { await janelaOficial(mes, buf, minha); } catch (x) { toast(x.message, true); }
        })); };
      inp.addEventListener('input', lista);
    });
  });
}

function completar(id) {
  const a = N.aplicacao(id); if (!a) return;
  const lm = R.linhaMapa(db(), a), ps = lm.pendencias.filter((p) => p.complementa), rec = lm.avisos.filter((p) => p.complementa);
  const dica = { climaMedicao: 'ex.: vento 8 km/h de NE, 27 °C, umidade 62%, anemômetro Kestrel 3000', altura: 'ex.: 3', ponta: 'ex.: atomizador rotativo, gota média', aeronave: 'ex.: PR-123456789 (DJI Agras T50)' };
  abrir(`${cab('Completar o registro', 'O que você digitar aqui sai no relatório marcado como “informado depois”, com data e quem preencheu. O lacre da aplicação não muda.')}
    <form class="form" id="f-cm">${ps.map((p) => `<label>${esc(p.titulo)} <small>(exigido pela Portaria)</small><input name="${esc(p.chave)}" required placeholder="${esc(dica[p.chave] || '')}"><small>${esc(p.motivo)}</small></label>`).join('')}
    ${rec.map((p) => `<label>${esc(p.titulo)} <small>(recomendado, pode deixar em branco)</small><input name="${esc(p.chave)}" placeholder="${esc(dica[p.chave] || '')}"><small>${esc(p.motivo)}</small></label>`).join('')}
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-verde">Salvar</button></div></form>`, (j) => $('#f-cm', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target), em = new Date().toISOString(), por = N.quem();
    a.complementos = a.complementos || {};
    ps.concat(rec).forEach((p) => { if (o[p.chave]) a.complementos[p.chave] = { valor: o[p.chave], em, por }; });
    registrar(`completou o registro MAPA de ${N.nomeTalhao(N.talhao(a.talhaoId))}`); salvar(); fechar(); toast('Registro completado.'); mostra();
  }));
}

registrarTela('mapa', telaMapa, { depois: depoisMapa, css: 'css/mapa-mensal.css' });
