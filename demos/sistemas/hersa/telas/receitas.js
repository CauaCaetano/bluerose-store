// Hersa · Receitas (#receitas): receituário agronômico e produtos.
import * as N from '../nucleo.js';
import { $, esc, ic, chip, n0, n2, dataBr, hoje, topo, abrir, fechar, cab, toast, lerForm, num, uid, salvar, registrar } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db, opt } from './_comum.js';

function telaReceitas() {
  const d = db();
  return `${topo('Receitas', '· receituário agronômico e produtos', `<button type="button" class="bt bt-laranja" data-nova-rec>${ic('mais1')} Receita</button>`)}
  <p class="dica faixa-dica">${ic('lacre')} Sem receita a ordem de serviço fica travada: o piloto não consegue registrar voo.</p>
  <section class="bloco"><div class="tabela-rola"><table class="tabela"><thead><tr><th>Nº</th><th>Emitida</th><th>Contratante</th><th>Produto</th><th>Dose</th><th>Calda</th><th>Alvo</th><th>Cultura</th><th>Agrônomo</th></tr></thead><tbody>
  ${d.receitas.slice().reverse().map((r) => { const p = N.produto(r.produtoId); return `<tr><td><b>${esc(r.numero)}</b></td><td>${dataBr(r.emitida)}</td><td>${esc((N.cliente(r.clienteId) || {}).nome)}</td><td>${esc(p ? p.nome : '')} ${p && p.abelhas ? `<span title="tóxico para abelhas">${ic('abelha', 'laranja')}</span>` : ''}</td><td>${n2(r.dose)} L/ha</td><td>${n0(r.calda)} L/ha</td><td>${esc(r.alvo)}</td><td>${esc(r.cultura)} · ${esc(r.estadio)}</td><td>${esc((N.pessoa(r.agronomoId) || {}).nome)}</td></tr>`; }).join('') || '<tr><td colspan="9" class="vazio-p">Nenhuma receita.</td></tr>'}</tbody></table></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('gota')}<h2>Produtos</h2><button type="button" class="bt bt-p" data-novo-prod>${ic('mais1')} Produto</button></header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Produto</th><th>Ingrediente ativo</th><th>Tipo</th><th>Registro</th><th>Abelhas</th></tr></thead><tbody>${d.produtos.map((p) => `<tr><td><b>${esc(p.nome)}</b></td><td>${esc(p.ingrediente)}</td><td>${esc(p.tipo)}</td><td>${esc(p.registro || '')}</td><td>${p.abelhas ? chip('tóxico para abelhas', 'ambar') : '—'}</td></tr>`).join('') || '<tr><td colspan="5" class="vazio-p">Nenhum produto.</td></tr>'}</tbody></table></div></section>`;
}
const depoisReceitas = () => {
  const d = db();
  $('[data-novo-prod]').addEventListener('click', () => abrir(`${cab('Produto')}<form class="form" id="f-pr"><label>Nome comercial<input name="nome" required></label><label>Ingrediente ativo<input name="ingrediente" required></label><div class="duas"><label>Tipo<select name="tipo"><option>herbicida</option><option>fungicida</option><option>inseticida</option><option>acaricida</option><option>biológico</option><option>adjuvante</option><option>fertilizante foliar</option></select></label><label>Registro MAPA<input name="registro"></label></div><label class="ck"><input type="checkbox" name="abelhas"> Tóxico para abelhas (aparece o alerta do apiário)</label><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`,
    (j) => $('#f-pr', j).addEventListener('submit', (e) => { e.preventDefault(); const o = lerForm(e.target); d.produtos.push({ id: uid('pr'), nome: o.nome, ingrediente: o.ingrediente, tipo: o.tipo, registro: o.registro, abelhas: !!o.abelhas }); salvar(); fechar(); mostra(); })));
  $('[data-nova-rec]').addEventListener('click', () => {
    if (!d.produtos.length) { toast('Cadastre o produto primeiro.', true); return; }
    if (!d.pessoas.some((p) => p.funcao === 'agronomo')) { toast('Cadastre o agrônomo responsável em Frota e equipe.', true); return; }
    abrir(`${cab('Receita agronômica')}<form class="form" id="f-rc"><div class="duas"><label>Número<input name="numero" required value="${esc(String(d.seq.rec).padStart(4, '0'))}"></label><label>Emitida em<input type="date" name="emitida" value="${hoje()}"></label></div>
      <label>Agrônomo<select name="agronomoId">${opt(d.pessoas.filter((p) => p.funcao === 'agronomo'))}</select></label><label>Contratante<select name="clienteId">${opt(d.clientes)}</select></label>
      <label>Produto<select name="produtoId">${opt(d.produtos)}</select></label><div class="duas"><label>Dose (L/ha)<input name="dose" inputmode="decimal" required></label><label>Calda (L/ha)<input name="calda" inputmode="decimal" required value="10"></label></div>
      <label>Alvo<input name="alvo" required placeholder="ex.: ferrugem-asiática"></label><div class="duas"><label>Cultura<input name="cultura" required></label><label>Estádio<input name="estadio" placeholder="ex.: R1, V8"></label></div>
      <div class="duas"><label>Gota<input name="gota" value="média 200 µm"></label><label>Reentrada (h)<input name="reentradaH" inputmode="numeric" value="24"></label></div><label>Carência (dias)<input name="carenciaD" inputmode="numeric" value="30"></label>
      <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => $('#f-rc', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target); d.seq.rec = Math.max(d.seq.rec, +o.numero + 1 || d.seq.rec + 1);
      d.receitas.push(Object.assign({ id: uid('r'), talhaoIds: [], modalidade: 'aplicação aérea por drone' }, o, { dose: num(o.dose), calda: num(o.calda), reentradaH: num(o.reentradaH), carenciaD: num(o.carenciaD) }));
      registrar(`cadastrou a receita ${o.numero}`); salvar(); fechar(); mostra();
    }));
  });
};

registrarTela('receitas', telaReceitas, { depois: depoisReceitas });
