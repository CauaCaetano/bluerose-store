// Anshar · dedetização, parte 10: textos, contas e folhas sem depender da tela (testados no node) e a página pública do responsável técnico.
import { esc, brl, num, dataBR, horaBR } from './util.js';
import { qrSVG } from './qr.js';

const PETS = 'Recolha os animais, os potes de água e comida e cubra o aquário.';
export const PREPARO = {
  '': `Guarde alimentos, louças e utensílios. ${PETS} Tire as roupas do varal. Deixe o acesso livre aos cantos e armários.`,
  Baratas: 'Guarde alimentos e louças, esvazie os armários da cozinha se der e limpe restos de gordura. Recolha os animais e cubra o aquário.',
  Formigas: 'Guarde alimentos e açúcar bem fechados. Não passe produto de limpeza nas trilhas antes da visita. Recolha os animais.',
  'Ratos e camundongos': 'Guarde alimentos e rações fechados e tire o lixo. Mostre ao técnico onde viu fezes ou roídos. Avise se há crianças ou animais.',
  Cupins: 'Afaste os móveis da parede e esvazie o armário atacado. Recolha os animais e cubra o aquário.',
  'Pulgas e carrapatos': 'Aspire a casa, lave a roupa de cama e a cama do animal. Tire os animais, as roupas do varal e cubra o aquário.',
  'Escorpiões': 'Tire entulho e caixas do chão e afaste os móveis da parede. Recolha os animais e use calçado fechado.',
  Mosquitos: 'Tire as roupas do varal, recolha brinquedos e potes dos animais e cubra o aquário. Feche a casa como o técnico pedir.',
  Percevejos: 'Lave a roupa de cama e deixe o colchão e o estrado livres. Não leve roupas ou móveis de um quarto para outro.',
};
const sem = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// textos da empresa primeiro; depois os prontos; se nada casar, o geral
export function textosDoPreparo(v, meus = {}) {
  const nomes = [...(v.pragas || []), ...(v.servicos || [])], acha = (mapa, n) => Object.entries(mapa).find(([k]) => k && sem(k) === sem(n))?.[1];
  const l = [...new Set(nomes.map((n) => acha(meus, n) || acha(PREPARO, n)).filter(Boolean))];
  return l.length ? l : [meus[''] || PREPARO['']];
}
export function mensagemPreparo(v, meus, empresa) {
  const nome = String(v.cliente || '').split(' ')[0], quando = v.quando ? ` no dia ${dataBR(v.quando)} às ${horaBR(v.quando)}` : '';
  return `Olá${nome ? `, ${nome}` : ''}! Aqui é da ${empresa}. A aplicação está marcada${quando}. Para se preparar:\n${textosDoPreparo(v, meus).map((t) => `- ${t}`).join('\n')}`;
}
export const textoDocumento = ({ cliente, empresa, titulo, vence, hoje }) => `Olá${cliente ? `, ${String(cliente).split(' ')[0]}` : ''}! Aqui é da ${empresa}. O documento "${titulo}" ${vence < hoje ? 'venceu' : 'vence'} em ${dataBR(vence)}. Quer que a gente ajude a deixar em dia?`;
// quanto o aplicador tem que devolver. Negativo: a empresa deve a ele
export const contaAcerto = (troco, recebido, gasto) => Math.round((num(troco) + Number(recebido || 0) - num(gasto)) * 100) / 100;
export const frasedeAcerto = (v) => (v < 0 ? `A empresa deve devolver ${brl(-v)} para a pessoa.` : `Tem que devolver ${brl(v)}.`);

export const linkPonto = (id, base) => `${String(base).split('#')[0].split('?')[0]}#/dedet-ponto?p=${id}`;
export function plaquinhasHTML(pontos, { cliente, empresa, base, etiqueta = false }) {
  return `<div class="d10-placas${etiqueta ? ' etiquetas' : ''}">${pontos.map((p) => `<div class="d10-placa"><div class="d10-qr">${qrSVG(linkPonto(p.id, base))}</div><div><b>${esc(p.codigo)}</b><span>${esc(p.setor)}</span><small>${esc(cliente)}</small>${etiqueta ? '' : `<small>${esc(empresa)}. Não mexer.</small>`}</div></div>`).join('')}</div>`;
}
const imgOk = (x) => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(x || ''));
export const croquiHTML = (d) => (!d.setores.length ? '<p>Este cliente não tem croqui nem pontos guardados.</p>' : d.setores.map((s) => `<section class="d10-croqui"><h3>${esc(s.setor)}</h3><p class="dica">${s.depois ? `Só há registro a partir de ${dataBR(s.desde)}, depois da visita.` : `Versão de ${dataBR(s.desde)}.`}</p>${imgOk(s.croqui) ? `<img src="${s.croqui}" alt="Croqui do setor ${esc(s.setor)}">` : ''}<p>${s.pontos.length ? `Pontos: ${s.pontos.map((p) => esc(p.codigo)).join(', ')}` : 'Sem pontos ativos.'}</p></section>`).join(''));

// ---------------------------------------------------------------- página pública do responsável técnico (sem login)
export async function paginaRT(el, rpc, token) {
  const o = await rpc('dedet10_rt_ver', { p_token: token });
  if (!o || o.erro) throw new Error(o?.erro || 'Link não encontrado. Peça um link novo para a empresa.');
  document.title = `Conferir aplicação · ${o.empresa}`;
  const linha = (t, v) => (v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '');
  el.innerHTML = `<div class="d10-rt"><h1>${esc(o.empresa)}</h1><p>Conferência do responsável técnico, aplicação nº ${esc(o.numero)}.</p>
    <dl>${linha('Cliente', o.cliente)}${linha('Data', o.quando && dataBR(o.quando))}${linha('Aplicador', o.aplicador)}${linha('Pragas', (o.pragas || []).join(', '))}${linha('Ambientes', (o.ambientes || []).map((a) => [a.nome, a.metodo].filter(Boolean).join(': ')).join('; '))}</dl>
    <h2>Produtos</h2><ul>${(o.produtos || []).map((p) => `<li><b>${esc(p.nome)}</b><small>${esc([p.ativo, p.concentracao, p.registro && `registro ${p.registro}`, p.lote && `lote ${p.lote}`, p.validade && `validade ${dataBR(p.validade)}`, p.diluicao && `diluição ${p.diluicao}`, p.qtd && `quantidade ${p.qtd}`].filter(Boolean).join(' · '))}</small></li>`).join('') || '<li>Nenhum produto anotado.</li>'}</ul>
    ${o.falta?.length ? `<p class="d10-falta"><b>Ainda falta:</b> ${o.falta.map(esc).join(' ')}</p>` : ''}
    <form><label>Seu nome completo<input name="nome" required maxlength="120" autocomplete="name"></label><label>O que corrigir <small>só para devolver</small><textarea name="motivo" rows="3" maxlength="300"></textarea></label><p class="erro" role="alert" hidden></p><button class="bt bt-pri" name="ok" value="sim">Aprovar</button><button class="bt" name="ok" value="nao">Devolver para corrigir</button></form></div>`;
  const f = el.querySelector('form');
  f.onsubmit = async (ev) => {
    ev.preventDefault(); const d = new FormData(f), er = f.querySelector('.erro'), ok = ev.submitter?.value === 'sim'; er.hidden = true;
    try {
      const r = await rpc('dedet10_rt_responder', { p_token: token, p_nome: d.get('nome'), p_ok: ok, p_motivo: d.get('motivo'), p_versao: o.versao });
      if (r?.erro) throw new Error(r.erro);
      el.innerHTML = `<div class="d10-rt"><h1>${esc(o.empresa)}</h1><p><b>${ok ? 'Aplicação aprovada.' : 'Devolvida para correção.'}</b> Ficaram registrados o seu nome e a data. Pode fechar esta página.</p></div>`;
    } catch (x) { er.textContent = x.message; er.hidden = false; }
  };
}
