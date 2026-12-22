// Página que o cliente da empresa abre pelo link: o certificado de execução e garantia da dedetização. Sem login. Imprime em A4 ou vira PDF pelo navegador.
// Também é a página de conferência do QR: mostra a versão do link e avisa se ela foi substituída por uma correção (com o link da versão que vale).
import { esc, dataBR } from './util.js';
import { amigavel } from './dados.js';
import { certificadoHTML, linkCertificado } from './certificado-folha.js';
import { paginaAchado } from './assistencia9-regras.js'; // link em que o cliente aceita o que apareceu no aparelho aberto
import { paginaAssinar } from './campo10-regras.js'; // link em que o cliente assina depois
import { paginaRT } from './dedetizacao10-regras.js';
import { paginaConfirma } from './dedetizacao8-regras.js'; // link em que o cliente confirma o serviço sem assinatura

const t = new URLSearchParams(location.search).get('c') || '', c = window.NEXO_NUVEM, m = document.getElementById('cert-main');
const rpc = async (nome, args) => { const r = await fetch(`${c.url}/rest/v1/rpc/ans_${nome}`, { method: 'POST', headers: { apikey: c.chave, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }); const j = await r.json().catch(() => null); if (!r.ok) { const e = new Error(amigavel(j || {})); e.cod = j?.code; throw e; } return j; };
async function abreDoc(id) {
  const r = await rpc('dedet6_cert_doc', { p_token: t, p_doc: id }); if (!r?.arquivo) throw new Error('Documento não encontrado.');
  const [cab, b64] = r.arquivo.split(','), tipo = cab.slice(5, cab.indexOf(';')), bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([u8], { type: tipo })), a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener';
  if (!window.open(url, '_blank')) { a.download = `${r.nome || 'documento'}.${tipo === 'application/pdf' ? 'pdf' : tipo.split('/')[1]}`; document.body.append(a); a.click(); a.remove(); }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function mostra() {
  if (!/^[0-9a-f-]{36}$/i.test(t)) throw new Error('Este link está incompleto. Peça o link de novo para a empresa.');
  let o; try { o = await rpc('certificado_ver', { p_token: t }); } catch (e) { if (e.cod !== 'PGRST202') throw e; o = await rpc('certificado', { p_token: t }); } // banco sem a parte 2: o certificado antigo
  if (!o) throw new Error('Este certificado ainda não foi emitido ou não existe. Fale com a empresa.');
  try { o = { ...o, extra: (await rpc('dedet_cert_extra', { p_token: t })) || {} }; } catch { /* banco sem a parte 5: sai sem assinatura e pontos */ }
  try { o.extra6 = await rpc('dedet6_cert', { p_token: t }); } catch { /* banco sem a parte 6: sai sem reentrada em horas, grau e FISPQ */ }
  document.title = `Certificado ${o.numero}${o.codigo ? ` (${o.codigo})` : ''} · ${o.empresa}`;
  const sub = o.situacao === 'substituido', vale = o.vigente ? linkCertificado(o.vigente.token, location.href) : '';
  m.innerHTML = `<div class="cert-barra"><p>${o.codigo ? `${sub ? '<b>Substituído.</b> Esta versão foi trocada por uma correção e não vale mais.' : '<b>Certificado válido.</b>'} Código ${esc(o.codigo)}, versão ${Number(o.versao) || 1}, emitido em ${dataBR(o.emitido)} por <b>${esc(o.empresa)}</b>.` : `Certificado da aplicação feita por <b>${esc(o.empresa)}</b>.`}</p>${sub && vale ? `<a class="bt bt-pri" href="${esc(vale)}">Abrir a versão que vale (${Number(o.vigente.versao)})</a>` : ''}<button type="button" class="bt ${sub ? '' : 'bt-pri'}" data-imprime>Imprimir ou salvar em PDF</button></div>${certificadoHTML(o, { link: o.codigo ? linkCertificado(o.token, location.href) : '' })}`;
  m.querySelector('[data-imprime]').onclick = () => window.print();
  // FISPQ e bula: só os documentos guardados nesta versão do certificado
  m.querySelectorAll('[data-doc]').forEach((a) => { a.onclick = (e) => { e.preventDefault(); abreDoc(a.dataset.doc).catch((x) => alert(x.message)); }; });
}
const conf = new URLSearchParams(location.search).get('confirma'), achado = new URLSearchParams(location.search).get('achado');
const assinar = location.hash.match(/^#assinar=([^&]*)/)?.[1]; // assinatura do cliente: também depois do #
const rt10 = location.hash.match(/^#rt=([^&]*)/)?.[1]; // link do responsável técnico: o código fica depois do # e não vai para o servidor de páginas
(rt10 != null ? (document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="dedetizacao10.css">'), paginaRT(m, rpc, rt10)) : assinar != null ? (document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="campo10.css">'), paginaAssinar(m, rpc, assinar)) : achado != null ? (document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="assistencia9.css">'), paginaAchado(m, rpc, achado)) : conf != null ? (document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="dedetizacao8.css">'), paginaConfirma(m, rpc, conf)) : mostra()).catch((e) => { m.innerHTML = `<h1>Não deu para abrir</h1><p>${esc(e.message)}</p>`; });
