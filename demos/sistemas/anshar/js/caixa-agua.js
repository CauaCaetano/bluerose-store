// Ramo dedetização: certificado de limpeza de caixa d'água dentro do serviço (67-caixa-dagua.sql).
import { esc, $, ico, dataBR, hoje, diaDe, horaBR, janela, toast, num, campoNum } from './util.js';
import { S, por, carregar, nomePessoa } from './ponte.js';
import { papel, enderecoUn } from './extra.js';
import { desenhar } from './app.js';
import { caixaHTML, faltaCaixa, maisMeses, PASSOS } from './caixa-folha.js';
const CX = new Map(), LENDO = new Set(), DE_CAIXA = /caixa.{0,3}d.{0,2}.?[áa]gua|reservat[óo]rio|cisterna/i, MATERIAL = ['Polietileno', 'Fibra de vidro', 'Concreto', 'Aço inox', 'Fibrocimento'];
const ehCaixa = (P) => DE_CAIXA.test([P.titulo, P.descricao, ...(P.itens || []).map((i) => i.descricao)].join(' '));
async function ler(id) { if (LENDO.has(id)) return; LENDO.add(id); try { CX.set(id, (await S.api.rpc('caixa_dagua', { p_pedido: id })) || null); } catch { CX.set(id, null); } finally { LENDO.delete(id); } desenhar(true); }
export const soCaixa = (P) => !!P && ehCaixa(P);
export function blocoCaixa(P, edita) {
  const x = CX.get(P.id); if (x === undefined) { ler(P.id); return ''; }
  if (x) return `<div class="dd-cert"><p><b>Certificado da caixa d’água nº ${esc(String(x.numero).padStart(4, '0'))}</b>${x.proxima ? `, próxima limpeza até ${dataBR(x.proxima)}` : ''}</p><div class="pilha"><button class="bt bt-pri" data-a="cxVer">${ico('imprimir')}Ver e imprimir</button>${edita ? '<button class="bt" data-a="cxFaz">Corrigir</button>' : ''}</div></div>`;
  if (!edita) return ''; return ehCaixa(P) ? `<div class="pilha"><button class="bt bt-pri" data-a="cxFaz">${ico('mais')}Certificado da caixa d’água</button></div>` : '<p><button class="link" data-a="cxFaz">Também limpou a caixa d’água? Fazer o certificado</button></p>';
}
const docBR = (d) => { const n = String(d || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return /^[0-9A-Z]{12}\d{2}$/.test(n) ? n.replace(/(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})/, '$1.$2.$3/$4-$5') : /^\d{11}$/.test(n) ? n.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : d; };
const completo = (P, x) => { const c = S.cfg, k = por('clientes', P.cliente_id) || {}, e = enderecoUn(); return { ...x, numero: String(x.numero).padStart(4, '0'), empresa: c.nome, documento: c.documento, telefone: e.telefone, endereco_empresa: e.endereco, logo: c.logo, licenca: c.licenca_sanitaria, licenca_validade: c.licenca_validade, resp_tecnico: c.resp_tecnico, resp_registro: c.resp_registro, cliente: k.nome, cliente_doc: docBR(k.documento), endereco: x.endereco || P.endereco || k.endereco }; };
function ver(P) {
  const o = completo(P, CX.get(P.id)), h = caixaHTML(o), f = faltaCaixa(o), j = janela({ titulo: 'Certificado da caixa d’água', largo: true, botao: '', corpo: `${f.length ? `<p class="dd-aviso" role="status">Falta ${esc(f.join(', '))}.</p>` : ''}<div class="dd-acoes"><button type="button" class="bt bt-pri" data-cx>${ico('imprimir')}Imprimir ou salvar em PDF</button></div><div class="dd-previa">${h}</div>` });
  $('[data-cx]', j.d).onclick = () => papel(h);
}
const linha = (x = {}) => `<fieldset class="cx-linha"><div class="dois"><label>Qual caixa<input data-c="nome" maxlength="80" value="${esc(x.nome || '')}" placeholder="Ex.: caixa de cima"></label><label>Litros<input data-c="litros" inputmode="numeric" maxlength="9" value="${esc(campoNum(x.litros))}" placeholder="Ex.: 1000"></label></div><div class="dois"><label>Material<select data-c="material"><option value="">Escolher</option>${MATERIAL.map((m) => `<option ${m === x.material ? 'selected' : ''}>${m}</option>`).join('')}</select></label><label>Como estava<input data-c="estado" maxlength="120" value="${esc(x.estado || '')}" placeholder="Ex.: tampa boa"></label></div></fieldset>`;
function fazer(P) {
  const x = CX.get(P.id) || {}, q = P.concluido_em || P.inicio_em || P.agendado, d0 = q ? diaDe(q) : hoje(), dia = x.dia || (d0 > hoje() ? hoje() : d0); let ant = {}; try { ant = JSON.parse(sessionStorage.getItem('anshar-cx') || '{}') || {}; } catch { /* primeira vez */ }
  const c = (n, t, v = '', mais = '') => `<label>${t}<input name="${n}" maxlength="200" value="${esc(v || '')}" ${mais}></label>`, novo = !x.numero;
  const j = janela({ titulo: 'Certificado da caixa d’água', largo: true, botao: 'Salvar e ver', corpo: `<div class="dois">${c('dia', 'Dia do serviço', dia, 'type="date" required')}${c('meses', 'Próxima limpeza daqui a quantos meses', x.proxima ? Math.max(1, Math.round((new Date(x.proxima) - new Date(x.dia)) / 2629800000)) : 6, 'type="number" min="1" max="12" required')}</div>
    <div class="dois">${c('inicio', 'Começou às', x.inicio || (P.inicio_em ? horaBR(P.inicio_em) : ''), 'type="time"')}${c('fim', 'Terminou às', x.fim || (P.fim_em ? horaBR(P.fim_em) : ''), 'type="time"')}</div>
    <h3 class="dd-sub">Caixas limpas</h3><div data-cxs>${(x.caixas?.length ? x.caixas : [{}]).map(linha).join('')}</div><button type="button" class="bt bt-mini" data-cxmais>Pôr outra caixa</button>
    <h3 class="dd-sub">Desinfecção</h3><div class="dois">${c('produto', 'Produto', x.produto || ant.produto, 'required placeholder="Como está no rótulo"')}${c('registro', 'Registro na Anvisa', x.registro || ant.registro)}</div><div class="dois">${c('ativo', 'Princípio ativo', novo ? ant.ativo || 'Hipoclorito de sódio' : x.ativo)}${c('concentracao', 'Concentração de uso', novo ? ant.concentracao || '1 litro para cada 1.000 litros de água' : x.concentracao)}</div><div class="dois">${c('contato', 'Tempo de contato', x.contato || ant.contato, 'placeholder="Ex.: 2 horas"')}${c('cloro', 'Cloro medido depois de encher', x.cloro, 'placeholder="Se mediu"')}</div>
    <fieldset class="dd-chk"><legend>O que foi feito</legend>${PASSOS.map((p) => `<label class="caixinha"><input type="checkbox" name="passo" value="${esc(p)}" ${x.passos?.includes(p) ? 'checked' : ''}><span>${esc(p)}</span></label>`).join('')}</fieldset>
    ${c('executor', 'Quem fez o serviço', x.executor || (P.responsavel ? nomePessoa(P.responsavel) : ''))}${c('obs', 'Observações', x.obs)}`,
  async envia(d, f) {
    const caixas = [...f.querySelectorAll('.cx-linha')].map((l) => { const o = Object.fromEntries([...l.querySelectorAll('[data-c]')].map((i) => [i.dataset.c, i.value.trim()])); o.litros = o.litros ? String(Math.round(num(o.litros))) : ''; return o; }).filter((o) => o.nome || o.litros); if (!caixas.length) throw new Error('Escreva qual caixa foi limpa.');
    const p = { ...d, caixas, passos: [...f.querySelectorAll('[name=passo]:checked')].map((i) => i.value), proxima: maisMeses(d.dia, Number(d.meses)), endereco: P.endereco || '' };
    CX.set(P.id, await S.api.rpc('caixa_dagua_salvar', { p_pedido: P.id, p })); try { sessionStorage.setItem('anshar-cx', JSON.stringify({ produto: d.produto, registro: d.registro, ativo: d.ativo, concentracao: d.concentracao, contato: d.contato })); } catch { /* segue */ }
    await carregar('clientes'); desenhar(true); toast('Certificado salvo'); setTimeout(() => ver(P), 50);
  } });
  $('[data-cxmais]', j.d).onclick = (e) => { const b = $('[data-cxs]', j.d); if (b.children.length >= 10) return; b.insertAdjacentHTML('beforeend', linha()); if (b.children.length >= 10) e.currentTarget.hidden = true; b.lastElementChild.querySelector('input').focus(); };
}
export const acoesCaixa = (pega) => ({ cxFaz: () => fazer(pega()), cxVer: () => ver(pega()) });
// exemplo: um serviço de caixa d'água já feito, com o certificado pronto
export async function demoCaixa(api, { ESPACO, db }) {
  const c = (await db.query("select id, endereco from ans_clientes where espaco = $1 and ativo and nome <> 'Consumidor' order by (retorno is not null), nome limit 1", [ESPACO])).rows[0]; if (!c) return;
  const [u] = await api.listar('unidades'), p = await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { unidade_id: u.id, agendado: `${hoje()}T17:30:00-03:00`, titulo: 'Limpeza da caixa d’água', tipo: 'servico', etapa: 'fila', cliente_id: c.id, endereco: c.endereco, itens: [{ descricao: 'Limpeza de caixa d’água de 1.000 litros', qtd: 1, preco: 220 }] } }), id = p?.id || p;
  await api.rpc('caixa_dagua_salvar', { p_pedido: id, p: { dia: hoje(), proxima: maisMeses(hoje(), 6), caixas: [{ nome: 'Caixa de cima', litros: '1000', material: 'Polietileno', estado: 'Tampa boa, sem rachadura' }], produto: 'Água sanitária', ativo: 'Hipoclorito de sódio', concentracao: '1 litro para cada 1.000 litros de água', contato: '2 horas', passos: PASSOS, executor: 'Equipe da empresa' } });
}
