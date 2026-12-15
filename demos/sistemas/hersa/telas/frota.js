// Hersa · Frota e equipe (#frota): painel "o que me impede de voar amanhã", drones, baterias com ciclos, manutenção,
// garantias e equipe. Documentos e vencimentos ficam em #documentos. A lógica está em frota.js (sem DOM).
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, n0, n1, brl, dataBr, topo, abrir, fechar, cab, confirmar, lerForm, num, numIn, uid, salvar, registrar } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db, conta } from './_comum.js';
import * as F from '../frota.js';
import { docDe } from '../modelo.js';

F.definirDb(() => N.db);

const PAPEIS = [['piloto', 'Piloto'], ['auxiliar', 'Auxiliar de campo'], ['rt', 'Agrônomo (RT)'], ['escritorio', 'Escritório']];
const FUNCAO_DE_PAPEL = { piloto: 'piloto', auxiliar: 'piloto', rt: 'agronomo', escritorio: 'escritorio' };
const papelDe = (p) => p.papel || ({ agronomo: 'rt' }[p.funcao]) || p.funcao;
const CORES_STATUS = { disponivel: 'verde', manutencao: 'verm', reserva: 'azul', baixado: 'cinza' };
const ESTADO_BAT = { ok: ['em dia', 'verde'], perto: ['perto do limite', 'ambar'], acima: ['acima do limite', 'verm'], 'sem-limite': ['sem limite definido', 'cinza'], baixada: ['baixada', 'cinza'] };
const ESTADO_PLANO = { ok: 'verde', perto: 'ambar', vencido: 'verm', 'sem-registro': 'cinza' };
const chipDoc = (x) => (!x.numero ? chip('sem número', 'verm') : !x.vence ? chip('sem validade', 'cinza') : x.dias < 0 ? chip(`venceu ${dataBr(x.vence)}`, 'verm') : x.faixa != null ? chip(`vence ${dataBr(x.vence)}`, x.faixa <= 30 ? 'ambar' : 'azul') : chip(`até ${dataBr(x.vence)}`, 'verde'));

function cartaoDrone(d, venc) {
  const r = F.resumoDrone(db(), d), docs = venc.filter((x) => x.dono === 'drone' && x.donoId === d.id), c = r.custo;
  const plano = (p) => `<li>${chip({ ok: 'em dia', perto: 'perto', vencido: 'vencido', 'sem-registro': 'sem registro' }[p.estado], ESTADO_PLANO[p.estado])} <b>${esc(p.nome)}</b> <small>a cada ${esc(p.cada)} ${esc(F.TIPOS_PLANO[p.tipo] || '')}${p.restante != null ? ` · ${p.restante >= 0 ? `faltam ${n1(p.restante)}` : `passou ${n1(-p.restante)}`}` : ''}</small></li>`;
  const bat = (b) => `<li>${chip(ESTADO_BAT[b.estado][0], ESTADO_BAT[b.estado][1])} <b>${esc(b.serie)}</b> <small>${n0(b.ciclos)} ciclos${b.limite != null ? ` de ${n0(b.limite)}` : ''}</small></li>`;
  return `<article class="fr-drone fr-st-${esc(d.status || 'disponivel')}">
    <header><div><h3>${esc(d.nome)}</h3><small>${esc(d.modelo || '')}${d.serie ? ` · série ${esc(d.serie)}` : ''} · tanque ${esc(d.tanque || '—')} L</small></div>
      <label class="fr-status">Situação<select data-status="${esc(d.id)}">${Object.entries(F.STATUS_DRONE).map(([k, v]) => `<option value="${k}" ${(d.status || 'disponivel') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label></header>
    <dl class="fr-uso"><div><dt>Horas de voo</dt><dd>${n1(r.uso.horas)} h</dd></div><div><dt>Hectares</dt><dd>${n0(r.uso.ha)} ha</dd></div><div><dt>Ciclos</dt><dd>${n0(r.ciclos)}</dd></div>
      <div><dt>Custo por ha</dt><dd>${c.porHa != null ? brl(c.porHa) : '<small>falta informar</small>'}</dd></div></dl>
    ${c.falta.length ? `<p class="fr-falta">${ic('alerta')} Custo incompleto: falta ${esc(c.falta.join('; '))}.</p>` : ''}
    <div class="fr-docs">${docs.map((x) => `<span>${esc(x.rotulo)} ${chipDoc(x)}</span>`).join('')}<a href="#documentos">Documentos</a></div>
    <h4>Baterias</h4><ul class="fr-lista">${r.baterias.map(bat).join('') || '<li><small>Nenhuma bateria cadastrada para este drone.</small></li>'}</ul>
    <h4>Manutenção programada</h4><ul class="fr-lista">${r.planos.map(plano).join('') || '<li><small>Sem plano. Edite o drone para criar (ex.: revisão a cada 50 horas).</small></li>'}</ul>
    <div class="fr-acoes"><button type="button" class="bt bt-p" data-manut="${esc(d.id)}">${ic('mais1')} Manutenção</button><button type="button" class="bt bt-p" data-nova-bat="${esc(d.id)}">${ic('mais1')} Bateria</button><button type="button" class="bt-icone" data-edita="drone:${esc(d.id)}" aria-label="Editar ${esc(d.nome)}">${ic('lapis')}</button></div>
  </article>`;
}

function telaFrota(id) {
  const d = db(), reg = N.regularidade(), venc = F.vencimentos(d), am = F.amanha(d, undefined, {});
  const alerta = venc.filter((x) => x.nivel != null && x.nivel <= 3).length, nome = (a) => { const x = N.drone(a) || N.db.baterias.find((b) => b.id === a); return x ? (x.nome || x.serie) : a; };
  const manut = d.manutencoes.slice().sort((a, b) => String(b.data).localeCompare(String(a.data))), gar = F.garantias(d);
  return `${topo('Frota e equipe', `· ${d.drones.length} drones · ${d.pessoas.length} pessoas`, '')}
  ${F.painelAmanhaHtml(am, { todos: id === 'amanha' })}
  <section class="selo-g ${reg.ok ? 'selo-ok' : 'selo-falta'}">${ic('escudo')}<div><b>${reg.ok ? 'Selo de regularidade ativo' : 'Selo incompleto'}</b><span>${reg.ok ? 'O produtor vê no relatório que a empresa e os pilotos estão regulares.' : `Falta: ${esc(reg.ruins.map((x) => x.nome).join(', ') || 'cadastrar os registros')}`}</span></div><a class="bt bt-p" href="#documentos">${alerta ? `${alerta} ${alerta === 1 ? 'documento pede' : 'documentos pedem'} atenção` : 'Documentos e vencimentos'}</a></section>
  <section class="bloco"><header class="bloco-cab">${ic('drone')}<h2>Drones</h2><button type="button" class="bt bt-p" data-novo="drone">${ic('mais1')} Drone</button></header>
    <div class="fr-grade">${d.drones.map((x) => cartaoDrone(x, venc)).join('') || '<p class="vazio-p">Nenhum drone. Cadastre o primeiro para controlar horas, baterias e manutenção.</p>'}</div></section>
  <section class="bloco"><header class="bloco-cab">${ic('zap')}<h2>Baterias</h2><button type="button" class="bt bt-p" data-novo="bateria">${ic('mais1')} Bateria</button></header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Série</th><th>Drone</th><th class="num">Ciclos</th><th class="num">Limite</th><th>Situação</th><th></th></tr></thead><tbody>${d.baterias.map((b) => { const e = F.estadoBateria(d, b), l = F.limiteBateria(d, b), dr = N.drone(b.droneId); return `<tr><td><b>${esc(b.serie || b.id)}</b></td><td>${esc(dr ? dr.nome : b.droneModelo || '—')}</td><td class="num">${n0(b.ciclos)}</td><td class="num">${l != null ? n0(l) : '—'}</td><td>${chip(ESTADO_BAT[e][0], ESTADO_BAT[e][1])}</td><td><button type="button" class="bt-icone" data-edita="bateria:${esc(b.id)}" aria-label="Editar bateria">${ic('lapis')}</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="vazio-p">Nenhuma bateria. Cadastre para acompanhar os ciclos e receber aviso antes de falhar no campo.</td></tr>'}</tbody></table></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('receita')}<h2>Manutenção e garantia</h2><button type="button" class="bt bt-p" data-manut="">${ic('mais1')} Registrar</button></header>
    ${gar.map((g) => `<p class="${g.estado === 'vencida' ? 'aviso-r' : 'aviso-a'}">${ic('alerta')} <span>Garantia ${g.estado === 'vencida' ? 'venceu' : 'vence'} em ${dataBr(g.ate)}: <b>${esc(g.peca)}</b> (${esc(nome(g.ativoId))}).</span></p>`).join('')}
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Data</th><th>Ativo</th><th>Serviço</th><th>Peças e garantia</th><th class="num">Custo</th></tr></thead><tbody>${manut.slice(0, 20).map((m) => `<tr><td>${dataBr(m.data)}</td><td><b>${esc(nome(m.ativoId))}</b></td><td>${esc(m.tipo)}${m.obs ? `<small> ${esc(m.obs)}</small>` : ''}</td><td>${(m.pecas || []).map((p) => `${esc(p.nome)}${p.garantiaAte ? ` <small>até ${dataBr(p.garantiaAte)}</small>` : ''}`).join(', ') || '—'}</td><td class="num">${m.custo != null ? brl(m.custo) : '<small>falta informar</small>'}</td></tr>`).join('') || '<tr><td colspan="5" class="vazio-p">Nenhuma manutenção registrada.</td></tr>'}</tbody></table></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('equipe')}<h2>Equipe</h2><button type="button" class="bt bt-p" data-novo="pessoa">${ic('mais1')} Pessoa</button>${conta() && window.veltriaAbrir ? `<button type="button" class="bt bt-p" data-convidar>${ic('zap')} Convidar para a conta</button>` : ''}</header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Nome</th><th>Função</th><th>CAAR / ART</th><th>Validade</th><th>WhatsApp</th><th></th></tr></thead><tbody>${d.pessoas.map((x) => { const p = papelDe(x), doc = docDe(x, p === 'rt' ? 'art' : 'caar'), v = venc.find((y) => y.donoId === x.id && (y.tipo === 'caar' || y.tipo === 'art')); return `<tr><td><b>${esc(x.nome)}</b></td><td>${esc((PAPEIS.find((q) => q[0] === p) || [0, x.funcao])[1])}</td><td>${esc(doc.numero || '—')}</td><td>${v ? chipDoc(v) : ''} ${x.obs ? `<small>${esc(x.obs)}</small>` : ''}</td><td>${esc(x.tel || '')}</td><td><button type="button" class="bt-icone" data-edita="pessoa:${esc(x.id)}" aria-label="Editar ${esc(x.nome)}">${ic('lapis')}</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="vazio-p">Ninguém ainda.</td></tr>'}</tbody></table></div></section>`;
}

// ---------------------------------------------------------------- formulários
const campo = (rot, nome, valor, extra) => `<label>${rot}<input name="${nome}" value="${esc(valor == null ? '' : valor)}" ${extra || ''}></label>`;
const seleciona = (rot, nome, opcoes, sel) => `<label>${rot}<select name="${nome}">${opcoes.map(([v, r]) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>`;
const acoes = (item) => `<div class="j-acoes">${item ? `<button type="button" class="bt bt-verm" id="tira-it">${ic('lixo')} Tirar</button>` : ''}<button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div>`;
const planosTexto = (d) => (d.planos || []).map((p) => `${p.nome} | ${p.cada} | ${p.tipo}`).join('\n');
function lerPlanos(texto, antigos) {
  return String(texto || '').split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p[0]).map((p, i) => {
    const tipo = Object.keys(F.TIPOS_PLANO).find((k) => k === (p[2] || '').toLowerCase() || F.TIPOS_PLANO[k].startsWith((p[2] || '').toLowerCase())) || 'horas', velho = (antigos || []).find((x) => x.nome === p[0]);
    return { id: (velho && velho.id) || `pl${Date.now().toString(36)}${i}`, nome: p[0], cada: num(p[1]), tipo };
  });
}
const doDroneLista = () => db().drones.map((d) => [d.id, d.nome]);

function formDrone(item) {
  const x = item || {}, v = x.vidaUtil || {};
  abrir(`${cab(`${item ? 'Editar' : 'Novo'}: drone`)}<form class="form" id="f-it">
    ${campo('Nome (como a equipe chama)', 'nome', x.nome, 'required placeholder="ex.: T50-03"')}${campo('Modelo', 'modelo', x.modelo, 'placeholder="ex.: DJI Agras T50"')}${campo('Número de série', 'serie', x.serie)}
    ${campo('Tanque (L)', 'tanque', numIn(x.tanque), 'inputmode="decimal"')}
    ${seleciona('Situação', 'status', Object.entries(F.STATUS_DRONE), x.status || 'disponivel')}
    ${campo('Valor de compra (R$)', 'valorCompra', numIn(x.valorCompra), 'inputmode="decimal"')}${campo('Valor residual esperado (R$)', 'valorResidual', numIn(x.valorResidual), 'inputmode="decimal"')}
    ${campo('Vida útil em hectares', 'vidaHa', numIn(v.ha), 'inputmode="decimal" placeholder="ex.: 8000"')}${campo('ou vida útil em horas', 'vidaHoras', numIn(v.horas), 'inputmode="decimal" placeholder="ex.: 1000"')}
    <label>Planos de manutenção <small>um por linha: nome | quanto | horas, ha, ciclos ou dias</small><textarea name="planos" rows="4" placeholder="Revisão geral | 50 | horas&#10;Troca de bicos | 1000 | ha">${esc(planosTexto(x))}</textarea></label>
    <p class="dica">SISANT, RETA e seguro casco ficam em <a href="#documentos">Documentos</a>.</p>${acoes(item)}</form>`, (j) => {
    $('#f-it', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target), d = item || { id: uid('d'), planos: [], status: 'disponivel' };
      Object.assign(d, { nome: o.nome, modelo: o.modelo, serie: o.serie, tanque: num(o.tanque), status: o.status, valorCompra: num(o.valorCompra), valorResidual: num(o.valorResidual),
        vidaUtil: num(o.vidaHa) != null || num(o.vidaHoras) != null ? Object.assign({}, num(o.vidaHa) != null ? { ha: num(o.vidaHa) } : {}, num(o.vidaHoras) != null ? { horas: num(o.vidaHoras) } : {}) : null, planos: lerPlanos(o.planos, d.planos) });
      if (!item) db().drones.push(d);
      registrar(`${item ? 'editou' : 'cadastrou'} drone ${d.nome}`); salvar(); fechar(); mostra();
    });
    $('#tira-it', j) && $('#tira-it', j).addEventListener('click', () => confirmar('Tirar da lista?', 'O histórico das aplicações continua com o nome. Para parar de usar sem apagar, mude a situação para Baixado.', 'Tirar', () => { const d = db(); d.drones = d.drones.filter((y) => y.id !== item.id); salvar(); mostra(); }));
  });
}

function formBateria(item, droneId) {
  const x = item || {};
  abrir(`${cab(`${item ? 'Editar' : 'Nova'}: bateria`)}<form class="form" id="f-it">
    ${campo('Número de série', 'serie', x.serie, 'required')}${seleciona('Drone', 'droneId', [['', 'Sem drone definido']].concat(doDroneLista()), x.droneId || droneId || '')}
    ${campo('Ciclos já feitos', 'ciclos', numIn(x.ciclos), 'inputmode="numeric"')}${campo('Limite de ciclos', 'ciclosLimite', numIn(x.ciclosLimite), 'inputmode="numeric" placeholder="vazio = usa o limite geral"')}
    <label>Data da compra<input type="date" name="compra" value="${esc(x.compra || '')}"></label>${campo('Preço pago (R$)', 'preco', numIn(x.preco), 'inputmode="decimal"')}
    ${seleciona('Situação', 'status', [['disponivel', 'Em uso'], ['reserva', 'Reserva'], ['baixada', 'Baixada']], x.status || 'disponivel')}${acoes(item)}</form>`, (j) => {
    $('#f-it', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target), b = item || { id: uid('b') }, dr = N.drone(o.droneId);
      Object.assign(b, { serie: o.serie, droneId: o.droneId || null, droneModelo: dr ? dr.modelo : b.droneModelo || '', ciclos: num(o.ciclos) || 0, ciclosLimite: num(o.ciclosLimite), compra: o.compra || '', preco: num(o.preco), status: o.status });
      if (!item) db().baterias.push(b);
      registrar(`${item ? 'editou' : 'cadastrou'} bateria ${b.serie}`); salvar(); fechar(); mostra();
    });
    $('#tira-it', j) && $('#tira-it', j).addEventListener('click', () => confirmar('Tirar da lista?', 'Prefira marcar como Baixada para guardar o histórico.', 'Tirar', () => { const d = db(); d.baterias = d.baterias.filter((y) => y.id !== item.id); salvar(); mostra(); }));
  });
}

function formManutencao(ativoId) {
  const d = db(), ativos = d.drones.map((x) => [x.id, `Drone ${x.nome}`]).concat(d.baterias.map((b) => [b.id, `Bateria ${b.serie || b.id}`]));
  const planos = d.drones.flatMap((x) => (x.planos || []).map((p) => [`${x.id}:${p.id}`, `${x.nome}: ${p.nome}`]));
  if (!ativos.length) { abrir(`${cab('Registrar manutenção')}<p>Cadastre um drone ou uma bateria primeiro.</p><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button></div>`); return; }
  abrir(`${cab('Registrar manutenção')}<form class="form" id="f-it">
    ${seleciona('Drone ou bateria', 'ativoId', ativos, ativoId || ativos[0][0])}${seleciona('Serviço', 'tipo', F.TIPOS_MANUTENCAO.map((t) => [t, t]), 'revisão')}
    ${seleciona('Cumpre qual plano?', 'plano', [['', 'Nenhum']].concat(planos), '')}
    <label>Data<input type="date" name="data" value="${esc(N.hoje())}"></label>${campo('Custo (R$)', 'custo', '', 'inputmode="decimal" placeholder="deixe vazio se não sabe"')}
    <label>Peças trocadas <small>uma por linha: nome | garantia até (AAAA-MM-DD)</small><textarea name="pecas" rows="3" placeholder="Motor traseiro | 2027-06-30"></textarea></label>
    ${seleciona('Depois do serviço, o drone fica', 'status', [['', 'Como está'], ['disponivel', 'Disponível'], ['manutencao', 'Em manutenção'], ['reserva', 'Reserva']], '')}
    ${campo('Observação', 'obs', '')}${acoes(null)}</form>`, (j) => {
    $('#f-it', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target), pl = o.plano ? o.plano.split(':') : [];
      const pecas = String(o.pecas || '').split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p[0]).map((p) => ({ nome: p[0], garantiaAte: /^\d{4}-\d{2}-\d{2}$/.test(p[1] || '') ? p[1] : '' }));
      try { F.registrarManutencao(db(), { ativoId: o.ativoId, tipo: o.tipo, data: o.data, custo: num(o.custo), pecas, obs: o.obs, planoId: pl[0] === o.ativoId ? pl[1] : null, status: o.status || null }); }
      catch (er) { N.toast(er.message, true); return; }
      registrar(`registrou manutenção de ${(N.drone(o.ativoId) || {}).nome || o.ativoId}`); salvar(); fechar(); mostra();
    });
  });
}

function formPessoa(item) {
  const x = item || {}, p = papelDe(x) || 'piloto', doc = docDe(x, p === 'rt' ? 'art' : 'caar');
  abrir(`${cab(`${item ? 'Editar' : 'Nova'}: pessoa`)}<form class="form" id="f-it">
    ${campo('Nome', 'nome', x.nome, 'required')}${seleciona('Função', 'papel', PAPEIS, p)}
    ${campo('CAAR (piloto) ou ART (agrônomo)', 'numero', doc.numero)}<label>Validade<input type="date" name="vence" value="${esc(doc.vence || '')}"></label>
    ${campo('WhatsApp', 'tel', x.tel)}${campo('Observação', 'obs', x.obs)}${acoes(item)}</form>`, (j) => {
    $('#f-it', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target), q = item || { id: uid('p'), comissao: { regras: [] } };
      Object.assign(q, { nome: o.nome, papel: o.papel, funcao: FUNCAO_DE_PAPEL[o.papel] || o.papel, tel: o.tel, obs: o.obs });
      F.gravarDoc(q, o.papel === 'rt' ? 'art' : 'caar', { numero: o.numero, vence: o.vence });
      if (!item) db().pessoas.push(q);
      registrar(`${item ? 'editou' : 'cadastrou'} pessoa ${q.nome}`); salvar(); fechar(); mostra();
    });
    $('#tira-it', j) && $('#tira-it', j).addEventListener('click', () => confirmar('Tirar da lista?', 'O histórico das aplicações continua com o nome.', 'Tirar', () => { const d = db(); d.pessoas = d.pessoas.filter((y) => y.id !== item.id); salvar(); mostra(); }));
  });
}

const ACHA = { drone: () => db().drones, bateria: () => db().baterias, pessoa: () => db().pessoas };
const FORMS = { drone: formDrone, bateria: formBateria, pessoa: formPessoa };
const depoisFrota = () => {
  $$('[data-novo]').forEach((b) => b.addEventListener('click', () => FORMS[b.dataset.novo]()));
  $$('[data-edita]').forEach((b) => b.addEventListener('click', () => { const [t, id] = b.dataset.edita.split(':'); FORMS[t](ACHA[t]().find((x) => x.id === id)); }));
  $$('[data-manut]').forEach((b) => b.addEventListener('click', () => formManutencao(b.dataset.manut)));
  $$('[data-nova-bat]').forEach((b) => b.addEventListener('click', () => formBateria(null, b.dataset.novaBat)));
  $$('[data-status]').forEach((s) => s.addEventListener('change', () => { const d = N.drone(s.dataset.status); if (!d) return; d.status = s.value; registrar(`mudou a situação de ${d.nome} para ${F.STATUS_DRONE[s.value]}`); salvar(); mostra(); }));
  $('[data-convidar]') && $('[data-convidar]').addEventListener('click', () => window.veltriaAbrir.convidar());
};

registrarTela('frota', telaFrota, { depois: depoisFrota, css: 'css/frota.css' });
