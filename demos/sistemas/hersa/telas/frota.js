// Hersa · Frota e equipe (#frota): registros da empresa, drones, pessoas e o selo de regularidade.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, n0, dataBr, topo, abrir, fechar, cab, confirmar, lerForm, num, numIn, uid, salvar, registrar } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db, conta } from './_comum.js';

function telaFrota() {
  const d = db(), reg = N.regularidade();
  const venc = (v) => { if (!v) return ''; const n = N.diasAte(v); return n < 0 ? chip(`venceu ${dataBr(v)}`, 'verm') : n <= 60 ? chip(`vence ${dataBr(v)}`, 'ambar') : chip(`até ${dataBr(v)}`, 'verde'); };
  return `${topo('Frota e equipe', `· ${d.drones.length} drones · ${d.pessoas.length} pessoas`, '')}
  <section class="selo-g ${reg.ok ? 'selo-ok' : 'selo-falta'}">${ic('escudo')}<div><b>${reg.ok ? 'Selo de regularidade ativo' : 'Selo incompleto'}</b><span>${reg.ok ? 'O produtor vê no relatório que a empresa e os pilotos estão regulares.' : `Falta: ${esc(reg.ruins.map((x) => x.nome).join(', ') || 'cadastrar os registros')}`}</span></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('escudo')}<h2>Registros da empresa</h2><button type="button" class="bt bt-p" data-novo="doc">${ic('mais1')} Registro</button></header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Registro</th><th>Número</th><th>Validade</th><th></th></tr></thead><tbody>${d.docs.map((x) => `<tr><td><b>${esc(x.tipo)}</b></td><td>${esc(x.numero)}</td><td>${venc(x.vence)}</td><td><button type="button" class="bt-icone" data-edita="doc:${esc(x.id)}" aria-label="Editar">${ic('lapis')}</button></td></tr>`).join('') || '<tr><td colspan="4" class="vazio-p">Cadastre: registro MAPA, SIPEAGRO, seguro RC, ART do agrônomo, registro estadual.</td></tr>'}</tbody></table></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('drone')}<h2>Drones</h2><button type="button" class="bt bt-p" data-novo="drone">${ic('mais1')} Drone</button></header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Drone</th><th>Modelo</th><th>SISANT / ANAC</th><th class="num">Tanque</th><th class="num">Baterias</th><th class="num">Ciclos</th><th></th></tr></thead><tbody>${d.drones.map((x) => `<tr><td><b>${esc(x.nome)}</b></td><td>${esc(x.modelo)}</td><td>${esc(x.sisant || '—')}</td><td class="num">${esc(x.tanque)} L</td><td class="num">${esc(x.baterias)}</td><td class="num">${n0(x.ciclos)}</td><td><button type="button" class="bt-icone" data-edita="drone:${esc(x.id)}" aria-label="Editar">${ic('lapis')}</button></td></tr>`).join('') || '<tr><td colspan="7" class="vazio-p">Nenhum drone.</td></tr>'}</tbody></table></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('equipe')}<h2>Equipe</h2><button type="button" class="bt bt-p" data-novo="pessoa">${ic('mais1')} Pessoa</button>${conta() && window.veltriaAbrir ? `<button type="button" class="bt bt-p" data-convidar>${ic('zap')} Convidar para a conta</button>` : ''}</header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Nome</th><th>Função</th><th>CAAR / registro</th><th>Validade</th><th>WhatsApp</th><th></th></tr></thead><tbody>${d.pessoas.map((x) => `<tr><td><b>${esc(x.nome)}</b></td><td>${esc({ piloto: 'Piloto', agronomo: 'Agrônomo (RT)', escritorio: 'Escritório' }[x.funcao] || x.funcao)}</td><td>${esc(x.caar || '—')}</td><td>${venc(x.vence)} ${x.obs ? `<small>${esc(x.obs)}</small>` : ''}</td><td>${esc(x.tel || '')}</td><td><button type="button" class="bt-icone" data-edita="pessoa:${esc(x.id)}" aria-label="Editar">${ic('lapis')}</button></td></tr>`).join('') || '<tr><td colspan="6" class="vazio-p">Ninguém ainda.</td></tr>'}</tbody></table></div></section>`;
}
const FORM = {
  doc: { lista: 'docs', tit: 'Registro', campos: [['tipo', 'Registro', 'text', 'ex.: Registro no MAPA, SIPEAGRO, Seguro RC'], ['numero', 'Número', 'text'], ['vence', 'Validade', 'date']] },
  drone: { lista: 'drones', tit: 'Drone', campos: [['nome', 'Nome (como a equipe chama)', 'text', 'ex.: T50-03'], ['modelo', 'Modelo', 'text', 'ex.: DJI Agras T50'], ['sisant', 'Registro SISANT/ANAC', 'text'], ['tanque', 'Tanque (L)', 'num'], ['baterias', 'Baterias', 'num'], ['ciclos', 'Ciclos de bateria', 'num']] },
  pessoa: { lista: 'pessoas', tit: 'Pessoa', campos: [['nome', 'Nome', 'text'], ['funcao', 'Função', 'sel', [['piloto', 'Piloto'], ['agronomo', 'Agrônomo (RT)'], ['escritorio', 'Escritório']]], ['caar', 'CAAR ou registro (CREA)', 'text'], ['vence', 'Validade do CAAR', 'date'], ['tel', 'WhatsApp', 'text'], ['obs', 'Observação', 'text']] },
};
function formItem(tipo, item) {
  const F = FORM[tipo], x = item || {};
  abrir(`${cab(`${item ? 'Editar' : 'Novo'}: ${F.tit}`)}<form class="form" id="f-it">${F.campos.map(([k, rot, t, ph]) => t === 'sel' ? `<label>${rot}<select name="${k}">${ph.map(([v, r]) => `<option value="${v}" ${x[k] === v ? 'selected' : ''}>${r}</option>`).join('')}</select></label>` : `<label>${rot}<input name="${k}" ${t === 'date' ? 'type="date"' : t === 'num' ? 'inputmode="decimal"' : ''} value="${esc(t === 'num' ? numIn(x[k]) : x[k] || '')}" ${ph && t !== 'sel' ? `placeholder="${esc(ph)}"` : ''} ${k === 'nome' || k === 'tipo' ? 'required' : ''}></label>`).join('')}
    <div class="j-acoes">${item ? `<button type="button" class="bt bt-verm" id="tira-it">${ic('lixo')} Tirar</button>` : ''}<button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    $('#f-it', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target); F.campos.forEach(([k, , t]) => { if (t === 'num') o[k] = num(o[k]); });
      if (item) Object.assign(item, o); else db()[F.lista].push(Object.assign({ id: uid(tipo[0]) }, o));
      registrar(`${item ? 'editou' : 'cadastrou'} ${F.tit.toLowerCase()} ${o.nome || o.tipo}`); salvar(); fechar(); mostra();
    });
    $('#tira-it', j) && $('#tira-it', j).addEventListener('click', () => confirmar('Tirar da lista?', 'O histórico das aplicações continua com o nome.', 'Tirar', () => { const d = db(); d[F.lista] = d[F.lista].filter((y) => y.id !== item.id); salvar(); mostra(); }));
  });
}
const depoisFrota = () => {
  $$('[data-novo]').forEach((b) => b.addEventListener('click', () => formItem(b.dataset.novo)));
  $$('[data-edita]').forEach((b) => b.addEventListener('click', () => { const [t, id] = b.dataset.edita.split(':'); formItem(t, db()[FORM[t].lista].find((x) => x.id === id)); }));
  $('[data-convidar]') && $('[data-convidar]').addEventListener('click', () => window.veltriaAbrir.convidar());
};

registrarTela('frota', telaFrota, { depois: depoisFrota });
