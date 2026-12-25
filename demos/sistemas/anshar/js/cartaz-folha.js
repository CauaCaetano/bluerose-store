// Anshar · cartaz de aviso da aplicação em prédio de uso coletivo, comercial ou de serviços (RDC Anvisa 622/2022, art. 20).
// Só monta o HTML. Usado pelo app (novo-dedetizacao.js) e pela página grátis /cartaz-dedetizacao/. Tudo passa por esc().
import { esc, dataBR } from './util.js';
export const CIT = '0800 722 6001';
const ate = (n, v) => (n ? `${n}${v ? `, vale até ${dataBR(v)}` : ''}` : '');
const lista = (v) => (Array.isArray(v) ? v : []).filter(Boolean);
// o que o art. 20 exige e ainda não foi preenchido
export function faltaCartaz(o = {}) {
  const p = lista(o.produtos).filter((x) => x.nome), f = [];
  if (!o.dia) f.push('a data da aplicação'); if (!p.length) f.push('o nome do produto'); else if (p.some((x) => !x.grupo)) f.push('o grupo químico de cada produto');
  if (!o.licenca) f.push('o número da licença sanitária'); if (!o.licenca_ambiental) f.push('o número da licença ambiental'); return f;
}
// "4 horas" vira "depois de 4 horas"; um horário escrito pela pessoa fica como está
const volta = (v) => (/^\d+([.,]\d+)?\s*(h|hora|horas|min|minutos|dia|dias)$/i.test(String(v).trim()) ? `depois de ${String(v).trim()}` : v);
export function cartazHTML(o = {}) {
  const p = lista(o.produtos).filter((x) => x.nome), l = (t, v) => (v ? `<div><dt>${t}</dt><dd>${v}</dd></div>` : '');
  return `<article class="cartaz" data-sem-termos>
  <h1>Aviso: controle de pragas</h1>
  <p class="cz-abre">Foi feita aplicação de produto neste local em <b>${o.dia ? dataBR(o.dia) : '____/____/______'}</b>${o.hora ? `, às <b>${esc(o.hora)}</b>` : ''}.</p>
  ${o.volta ? `<p class="cz-volta"><span>Volta às áreas tratadas</span><b>${esc(volta(o.volta))}</b></p>` : ''}
  <dl>${l('Áreas tratadas', esc(lista(o.ambientes).join(', ')))}${l('Pragas', esc(lista(o.pragas).join(', ')))}</dl>
  <table><thead><tr><th>Produto</th><th>Grupo químico</th></tr></thead><tbody>${(p.length ? p : [{}]).map((x) => `<tr><td>${esc(x.nome || '')}&nbsp;</td><td>${esc(x.grupo || '')}</td></tr>`).join('')}</tbody></table>
  <p class="cz-sos"><span>Mal-estar ou contato com o produto? Centro de Informação Toxicológica:</span><b>${CIT}</b>${o.ceatox ? `<span>ou ${esc(o.ceatox)}</span>` : ''}</p>
  <dl>${l('Empresa', esc([o.empresa, o.razao_social && o.razao_social !== o.empresa ? o.razao_social : ''].filter(Boolean).join(', ')))}${l('Telefone', esc(o.telefone || ''))}${l('Licença sanitária', esc(ate(o.licenca, o.licenca_validade)) || '______________')}${l('Licença ambiental', esc(ate(o.licenca_ambiental, o.licenca_ambiental_validade)) || '______________')}${l('Responsável técnico', esc([o.resp_tecnico, o.resp_registro].filter(Boolean).join(', ')))}</dl>
  <p class="cz-pe">Cartaz exigido pelo art. 20 da RDC Anvisa 622/2022. Não substitui o comprovante de execução do serviço.</p>
</article>`;
}
