// Hersa · Fazendas e talhões (#fazendas e #fazenda/<id>): importar CAR/KML/shapefile, desenhar, andar a borda, áreas sensíveis e vizinhos.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, n0, n1, ha, topo, abrir, fechar, cab, confirmar, toast, lerForm, num, uid, salvar, registrar, mapas } from '../nucleo.js';
import { areaHa, lerArquivo } from '../geo.js';
import { criarMapa, talhaoNoMapa, sensiveisNoMapa, enquadrar, distanciasSensiveis, perimetroNoMapa, modoDesenho, kml, shapefileZip, TIPOS_SENSIVEIS } from '../mapa.js';
import { registrarTela, ir, mostra } from './roteador.js';
import { db, opt } from './_comum.js';

function telaFazendas() {
  const d = db();
  return `${topo('Fazendas e talhões', `· ${d.fazendas.length} fazendas · ${d.talhoes.length} talhões`, `<button type="button" class="bt bt-laranja" data-nova-faz>${ic('mais1')} Nova fazenda</button>`)}
  <section class="portas"><h2>Cinco jeitos de trazer a área</h2><div class="portas-g">
    <div>${ic('receita')}<b>Pelo CAR</b><span>Baixe o .zip do imóvel na consulta pública do CAR e arraste aqui: entram o contorno, a APP e os rios.</span></div>
    <div>${ic('camada')}<b>Arquivo do cliente</b><span>KML ou KMZ do Google Earth, shapefile, GeoJSON. Cada área vira um talhão, você escolhe quais.</span></div>
    <div>${ic('drone')}<b>Borda do drone</b><span>O contorno que o drone ou o SmartFarm já mediram, exportado em KML ou shapefile.</span></div>
    <div>${ic('lapis')}<b>Desenhar no satélite</b><span>Clique nos cantos do talhão em cima da imagem.</span></div>
    <div>${ic('piloto')}<b>Andar com o celular</b><span>Dê a volta no talhão a pé, de moto ou de carro: o GPS desenha.</span></div>
  </div></section>
  <section class="faz-lista">${d.fazendas.map((f) => { const ts = d.talhoes.filter((t) => t.fazendaId === f.id), cl = N.cliente(f.clienteId); return `<a class="faz" href="#fazenda/${esc(f.id)}"><div><b>${esc(f.nome)}</b><span>${esc(cl ? cl.nome : '')} · ${esc(f.municipio)}-${esc(f.uf)}</span></div><div class="faz-n"><b>${ts.length}</b><small>talhões</small></div><div class="faz-n"><b>${n1(ts.reduce((s, t) => s + N.areaTalhao(t), 0))}</b><small>ha</small></div>${f.car ? chip('CAR', 'verde') : ''}${(f.vizinhos || []).length ? chip(`${f.vizinhos.length} vizinhos`, 'claro') : ''}<span class="seta">›</span></a>`; }).join('') || '<p class="vazio-p">Nenhuma fazenda ainda. Use “Nova fazenda”.</p>'}</section>`;
}
const depoisFazendas = () => { $('[data-nova-faz]') && $('[data-nova-faz]').addEventListener('click', novaFazenda); };
function novaFazenda() {
  const d = db();
  abrir(`${cab('Nova fazenda', 'Depois você traz o contorno e os talhões pelo mapa.')}<form class="form" id="f-fz">
    <label>Cliente (contratante)<select name="clienteId"><option value="novo">+ cliente novo</option>${opt(d.clientes)}</select></label>
    <div id="cl-novo"><div class="duas"><label>Nome do cliente<input name="clNome"></label><label>CPF ou CNPJ<input name="clDoc"></label></div><div class="duas"><label>Quem responde<input name="clContato" placeholder="ex.: gerente"></label><label>WhatsApp<input name="clTel" inputmode="tel"></label></div></div>
    <label>Nome da fazenda<input name="nome" required></label><div class="duas"><label>Município<input name="municipio" required></label><label>UF<input name="uf" maxlength="2" required value="${esc(d.empresa.uf || '')}"></label></div>
    <label>Número do CAR <small>(opcional)</small><input name="car" placeholder="UF-0000000-XXXX…"></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Criar e abrir o mapa</button></div></form>`, (j) => {
    const f = $('#f-fz', j), mostraNovo = () => { $('#cl-novo', j).hidden = f.clienteId.value !== 'novo'; f.clNome.required = f.clienteId.value === 'novo'; };
    if (d.clientes.length) f.clienteId.value = d.clientes[0].id; f.clienteId.addEventListener('change', mostraNovo); mostraNovo();
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(f); let cid = o.clienteId;
      if (cid === 'novo') { cid = uid('c'); d.clientes.push({ id: cid, nome: o.clNome, doc: o.clDoc, contato: o.clContato, tel: o.clTel }); }
      const fz = { id: uid('f'), clienteId: cid, nome: o.nome, municipio: o.municipio, uf: o.uf.toUpperCase(), car: o.car, perimetro: [], sensiveis: [], vizinhos: [] };
      d.fazendas.push(fz); registrar(`cadastrou ${fz.nome}`); salvar(); fechar(); ir('fazenda/' + fz.id);
    });
  });
}
let desenho = null, gps = null;
function telaFazenda(id) {
  const f = N.fazenda(id); if (!f) return '<div class="vazio"><h2>Fazenda não encontrada</h2><a class="bt" href="#fazendas">Voltar</a></div>';
  const d = db(), ts = d.talhoes.filter((t) => t.fazendaId === f.id), cl = N.cliente(f.clienteId);
  return `${topo(esc(f.nome), `· ${esc(cl ? cl.nome : '')} · ${esc(f.municipio)}-${esc(f.uf)}`, `<a class="bt bt-p" href="#fazendas">‹ Fazendas</a>`)}
  <div class="faz-grade">
    <section class="faz-mapa"><div class="mapa mapa-g" id="mapa-faz"></div><div class="barra-desenho" id="barra-desenho" hidden><span id="bd-txt">Clique nos cantos do talhão.</span><button type="button" class="bt bt-p" data-bd="desfazer">Desfazer</button><button type="button" class="bt bt-p" data-bd="cancelar">Cancelar</button><button type="button" class="bt bt-p bt-laranja" data-bd="salvar">Salvar talhão</button></div></section>
    <aside class="faz-lado">
      <div class="faz-bts"><label class="bt bt-laranja">${ic('baixar')} Importar arquivo<input type="file" id="imp" accept=".zip,.kml,.kmz,.geojson,.json" hidden></label><button type="button" class="bt" data-desenhar>${ic('lapis')} Desenhar</button><button type="button" class="bt" data-gps>${ic('piloto')} Andar com o celular</button></div>
      <p class="dica">${f.car ? `CAR ${esc(f.car)} · ` : ''}O .zip do CAR (consulta pública) já traz o contorno, a APP e os rios.${f.car ? '' : ' <button type="button" class="link" data-car>Informar o número do CAR</button>'}</p>
      <h3>Talhões (${ts.length}) · ${ha(ts.reduce((s, t) => s + N.areaTalhao(t), 0))}</h3>
      <ul class="lista-t">${ts.map((t) => `<li><button type="button" class="link" data-foco="${esc(t.id)}"><b>${esc(t.nome)}</b></button><span>${esc(t.cultura || '—')} · ${ha(N.areaTalhao(t))}${t.areaMedida ? ' <small>(medida no voo)</small>' : ''}</span><small>${esc({ kml: 'arquivo', car: 'CAR', voo: 'borda do drone', desenho: 'desenhado', gps: 'GPS do celular' }[t.origem] || t.origem || '')}</small><button type="button" class="bt-icone" data-edita-t="${esc(t.id)}" aria-label="Editar ${esc(t.nome)}">${ic('lapis')}</button></li>`).join('') || '<li class="vazio-p">Nenhum talhão. Importe, desenhe ou ande com o celular.</li>'}</ul>
      ${ts.length ? `<div class="faz-bts"><button type="button" class="bt bt-p" data-exp="shp">${ic('drone')} Borda para o drone (.zip)</button><button type="button" class="bt bt-p" data-exp="kml">${ic('baixar')} KML</button></div><p class="dica">O .zip é shapefile: copie para o cartão do controle do drone (opção Shapefile) e o piloto não precisa andar a borda.</p>` : ''}
      <h3>Áreas sensíveis <button type="button" class="link" data-sens>+ marcar no mapa</button></h3>
      <ul class="lista-s">${(f.sensiveis || []).map((s) => { const pior = ts.map((t) => distanciasSensiveis(t, [s])[0]).filter(Boolean).sort((a, b) => a.d - b.d)[0]; return `<li class="${pior && pior.perto ? 'perto' : ''}"><b>${esc(s.nome)}</b><span>${esc((TIPOS_SENSIVEIS[s.tipo] || ['Outro'])[0])}${pior ? ` · ${pior.d < 1000 ? n0(pior.d) + ' m' : n1(pior.d / 1000) + ' km'} do talhão mais perto${pior.perto ? ` (faixa ${n0(pior.faixa)} m)` : ''}` : ''}</span><button type="button" class="bt-icone" data-tira-s="${esc(s.id)}" aria-label="Tirar">${ic('lixo')}</button></li>`; }).join('') || '<li class="vazio-p">Nenhuma. Marque casas, apiários, rios e lavouras orgânicas.</li>'}</ul>
      <h3>Vizinhos para avisar <button type="button" class="link" data-viz>+ vizinho</button></h3>
      <ul class="lista-s">${(f.vizinhos || []).map((v) => `<li><b>${esc(v.nome)}</b><span>${esc(v.tel || '')} ${v.obs ? '· ' + esc(v.obs) : ''}</span><button type="button" class="bt-icone" data-tira-v="${esc(v.id)}" aria-label="Tirar">${ic('lixo')}</button></li>`).join('') || '<li class="vazio-p">Nenhum. Antes de cada aplicação o sistema prepara a mensagem de aviso.</li>'}</ul>
    </aside>
  </div>`;
}
const depoisFazenda = (id) => {
  const f = N.fazenda(id); if (!f) return;
  const d = db(), ts = d.talhoes.filter((t) => t.fazendaId === f.id), m = criarMapa($('#mapa-faz')); mapas.push(m);
  const camadas = {};
  perimetroNoMapa(m, f.perimetro); sensiveisNoMapa(m, f.sensiveis, true);
  ts.forEach((t) => { camadas[t.id] = talhaoNoMapa(m, t, { fixo: true, clique: (x) => editarTalhao(x) }); });
  const tudo = ts.map((t) => t.pol).concat([f.perimetro]).filter((p) => p && p.length);
  if (tudo.length) enquadrar(m, tudo); else { m.setView([-16.5, -49], 6); if (navigator.geolocation) navigator.geolocation.getCurrentPosition((p) => m.setView([p.coords.latitude, p.coords.longitude], 14), () => {}, { timeout: 5000 }); }
  $$('[data-foco]').forEach((b) => b.addEventListener('click', () => enquadrar(m, [N.talhao(b.dataset.foco).pol], 40)));
  $$('[data-edita-t]').forEach((b) => b.addEventListener('click', () => editarTalhao(N.talhao(b.dataset.editaT))));
  $('#imp').addEventListener('change', async (e) => { const arq = e.target.files[0]; e.target.value = ''; if (!arq) return; try { importar(f, await lerArquivo(arq), arq.name); } catch (x) { toast(x.message, true); } });
  // arrastar o arquivo em cima do mapa também importa
  const zona = $('#mapa-faz');
  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('soltar'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('soltar'));
  zona.addEventListener('drop', async (e) => { e.preventDefault(); zona.classList.remove('soltar'); const arq = e.dataTransfer.files[0]; if (!arq) return; try { importar(f, await lerArquivo(arq), arq.name); } catch (x) { toast(x.message, true); } });
  const barra = $('#barra-desenho'), txt = $('#bd-txt');
  const fim = () => { if (desenho) { try { desenho.parar(); } catch (e) { /* mapa já removido */ } } desenho = null; if (gps != null) navigator.geolocation.clearWatch(gps); gps = null; barra.hidden = true; };
  N.aoSair(fim); // trocar de tela para o GPS e o desenho
  const comecar = (origem) => {
    fim(); barra.hidden = false; barra.dataset.origem = origem;
    desenho = modoDesenho(m, (pts) => { txt.textContent = pts.length < 3 ? (origem === 'gps' ? `Andando… ${pts.length} pontos` : `Clique nos cantos do talhão (${pts.length} de pelo menos 3).`) : `${pts.length} pontos · ${ha(areaHa(pts))}`; });
  };
  $('[data-desenhar]').addEventListener('click', () => comecar('desenho'));
  $('[data-gps]').addEventListener('click', () => {
    if (!navigator.geolocation) { toast('Este aparelho não tem GPS disponível.', true); return; }
    comecar('gps'); txt.textContent = 'Procurando o GPS… comece a andar pela borda.';
    let ult = null;
    gps = navigator.geolocation.watchPosition((p) => {
      const pt = [+p.coords.latitude.toFixed(7), +p.coords.longitude.toFixed(7)];
      if (p.coords.accuracy > N.limite('precisaoGps')) { txt.textContent = `GPS impreciso (${n0(p.coords.accuracy)} m). Vá para um lugar aberto.`; return; }
      if (ult && N.comprimentoLinha([ult, pt]) < 5) return; ult = pt;
      desenho.usar(desenho.pontos().concat([pt])); m.panTo(pt);
    }, () => toast('Não consegui o GPS. Autorize a localização para este site.', true), { enableHighAccuracy: true, maximumAge: 2000 });
  });
  $$('[data-bd]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.bd === 'desfazer' && desenho) desenho.desfazer();
    if (b.dataset.bd === 'cancelar') fim();
    if (b.dataset.bd === 'salvar' && desenho) {
      const pts = desenho.pontos(); if (pts.length < 3) { toast('Precisa de pelo menos 3 pontos.', true); return; }
      const origem = barra.dataset.origem; fim();
      const t = { id: uid('t'), fazendaId: f.id, nome: `T${String(ts.length + 1).padStart(2, '0')}`, cultura: '', pol: pts, origem };
      d.talhoes.push(t); registrar(`desenhou ${t.nome} em ${f.nome}`); salvar(); mostra(); setTimeout(() => editarTalhao(t), 200);
    }
  }));
  $$('[data-exp]').forEach((b) => b.addEventListener('click', () => {
    const nome = f.nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_');
    if (b.dataset.exp === 'kml') N.baixar(`${nome}.kml`, kml(ts, f.nome), 'application/vnd.google-earth.kml+xml');
    else N.baixar(`${nome}_talhoes.zip`, shapefileZip(ts, `${nome}_talhoes`));
  }));
  $('[data-car]') && $('[data-car]').addEventListener('click', () => abrir(`${cab('Número do CAR')}<form class="form" id="f-car"><label>Número<input name="car" required></label><p class="dica">Com o número, baixe o .zip na consulta pública do CAR (consultapublica.car.gov.br) e importe aqui.</p><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => $('#f-car', j).addEventListener('submit', (e) => { e.preventDefault(); f.car = lerForm(e.target).car; salvar(); fechar(); mostra(); })));
  $('[data-sens]').addEventListener('click', () => { toast('Clique no mapa onde fica o ponto sensível.'); m.getContainer().classList.add('desenhando'); m.once('click', (e) => { m.getContainer().classList.remove('desenhando'); novoSensivel(f, [+e.latlng.lat.toFixed(7), +e.latlng.lng.toFixed(7)]); }); });
  $$('[data-tira-s]').forEach((b) => b.addEventListener('click', () => { f.sensiveis = f.sensiveis.filter((s) => s.id !== b.dataset.tiraS); salvar(); mostra(); }));
  $$('[data-tira-v]').forEach((b) => b.addEventListener('click', () => { f.vizinhos = f.vizinhos.filter((s) => s.id !== b.dataset.tiraV); salvar(); mostra(); }));
  $('[data-viz]').addEventListener('click', () => abrir(`${cab('Vizinho para avisar')}<form class="form" id="f-vz"><label>Nome<input name="nome" required></label><label>WhatsApp<input name="tel" inputmode="tel"></label><label>Tipo<select name="tipo"><option value="lavoura">lavoura vizinha</option><option value="apiario">apiário</option><option value="organico">lavoura orgânica</option><option value="casa">moradores</option><option value="outro">outro</option></select></label><label>Observação<input name="obs"></label><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`,
    (j) => $('#f-vz', j).addEventListener('submit', (e) => { e.preventDefault(); (f.vizinhos = f.vizinhos || []).push(Object.assign({ id: uid('v') }, lerForm(e.target))); salvar(); fechar(); mostra(); })));
};
function novoSensivel(f, ponto) {
  abrir(`${cab('Ponto sensível')}<form class="form" id="f-se"><label>Tipo<select name="tipo">${Object.entries(TIPOS_SENSIVEIS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></label><label>Nome<input name="nome" required placeholder="ex.: Escola Municipal, apiário do Sr. Ademir"></label>
    <label>Faixa de segurança (m)<input name="faixa" inputmode="numeric" value="${TIPOS_SENSIVEIS.casa[1]}"></label><p class="dica">Sugestão inicial; confira a regra do seu estado e o que diz a receita.</p>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    const fo = $('#f-se', j); fo.tipo.addEventListener('change', () => { fo.faixa.value = TIPOS_SENSIVEIS[fo.tipo.value][1]; });
    fo.addEventListener('submit', (e) => { e.preventDefault(); const o = lerForm(fo); (f.sensiveis = f.sensiveis || []).push({ id: uid('s'), tipo: o.tipo, nome: o.nome, ponto, faixa: num(o.faixa) }); salvar(); fechar(); mostra(); });
  });
}
function editarTalhao(t) {
  if (!t) return;
  abrir(`${cab(`Talhão ${t.nome}`, `${ha(areaHa(t.pol))} pelo desenho${t.areaMedida ? ` · ${ha(t.areaMedida)} medidos no voo` : ''}`)}<form class="form" id="f-tl"><div class="duas"><label>Nome<input name="nome" required value="${esc(t.nome)}"></label><label>Cultura<input name="cultura" list="cult2" value="${esc(t.cultura || '')}"></label></div>
    <datalist id="cult2"><option>Soja</option><option>Milho</option><option>Cana</option><option>Café</option><option>Feijão</option><option>Algodão</option><option>Trigo</option></datalist>
    <div class="j-acoes"><button type="button" class="bt bt-verm" id="tira-t">${ic('lixo')} Apagar</button><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    $('#f-tl', j).addEventListener('submit', (e) => { e.preventDefault(); Object.assign(t, lerForm(e.target)); salvar(); fechar(); mostra(); });
    $('#tira-t', j).addEventListener('click', () => {
      if (db().aplicacoes.some((a) => a.talhaoId === t.id)) { toast('Esse talhão tem aplicações registradas: não dá para apagar.', true); return; }
      confirmar('Apagar o talhão?', `${t.nome} sai da fazenda.`, 'Apagar', () => { const d = db(); d.talhoes = d.talhoes.filter((x) => x.id !== t.id); salvar(); mostra(); });
    });
  });
}
// importação: escolhe o que é talhão, contorno da fazenda (CAR) e área sensível
function importar(f, r, nomeArq) {
  if (!r.areas.length) { toast('O arquivo só tem trajetos (linhas). Para registrar um voo, use o modo piloto.', true); return; }
  const papel = (a) => { const c = (a.camada || '').toUpperCase(); if (/AREA_IMOVEL|IMOVEL/.test(c)) return 'perimetro'; if (/APP|RESERVA|VEGETACAO|NASCENTE|HIDRO|RIO|LAGO|VEREDA|AREA_POUSIO|USO_RESTRITO/.test(c)) return /HIDRO|RIO|LAGO|NASCENTE/.test(c) ? 'agua' : 'mata'; return 'talhao'; };
  const doDrone = /smartfarm|dji|xag|borda|field/i.test(nomeArq);
  const itens = r.areas.slice(0, 200).map((a, i) => ({ i, a, papel: papel(a) }));
  abrir(`${cab('O que veio no arquivo', `${esc(nomeArq)} · ${itens.length} áreas`)}<form class="form" id="f-imp">
    <div class="imp-lista">${itens.map((x) => `<div class="imp-item"><input type="checkbox" name="u${x.i}" ${x.papel === 'talhao' && areaHa(x.a.pol) > 0.3 || x.papel !== 'talhao' ? 'checked' : ''} aria-label="Usar"><input name="n${x.i}" value="${esc(x.a.nome)}" aria-label="Nome"><span>${ha(areaHa(x.a.pol))}${x.a.camada ? ` <small>${esc(x.a.camada)}</small>` : ''}</span>
      <select name="p${x.i}" aria-label="O que é"><option value="talhao" ${x.papel === 'talhao' ? 'selected' : ''}>talhão</option><option value="perimetro" ${x.papel === 'perimetro' ? 'selected' : ''}>contorno da fazenda</option><option value="mata" ${x.papel === 'mata' ? 'selected' : ''}>mata ou APP</option><option value="agua" ${x.papel === 'agua' ? 'selected' : ''}>água</option></select></div>`).join('')}</div>
    <label class="ck"><input type="checkbox" name="drone" ${doDrone ? 'checked' : ''}> Essa borda foi medida pelo drone (vira a área de referência do talhão)</label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Trazer para a fazenda</button></div></form>`, (j) => $('#f-imp', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target), d = db(); let nt = 0;
    itens.forEach((x) => {
      if (!o['u' + x.i]) return; const nome = o['n' + x.i] || x.a.nome, p = o['p' + x.i];
      if (p === 'perimetro') f.perimetro = x.a.pol;
      else if (p === 'talhao') { d.talhoes.push({ id: uid('t'), fazendaId: f.id, nome, cultura: '', pol: x.a.pol, origem: o.drone ? 'voo' : /\.zip$/i.test(nomeArq) && x.a.camada ? 'car' : 'kml' }); nt++; }
      else (f.sensiveis = f.sensiveis || []).push({ id: uid('s'), tipo: p, nome, pol: x.a.pol, faixa: TIPOS_SENSIVEIS[p][1] });
    });
    registrar(`importou ${nomeArq} em ${f.nome}`); salvar(); fechar(); toast(`${nt} talhão(ões) importado(s).`); mostra();
  }));
}

registrarTela('fazendas', telaFazendas, { depois: depoisFazendas });
registrarTela('fazenda', telaFazenda, { depois: depoisFazenda, nav: 'fazendas' });
