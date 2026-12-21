// Página que o cliente da empresa abre pelo link: o certificado de execução e garantia da dedetização. Sem login. Imprime em A4 ou vira PDF pelo navegador.
import { esc } from './util.js';
import { amigavel } from './dados.js';
import { certificadoHTML } from './certificado-folha.js';

const t = new URLSearchParams(location.search).get('c') || '', c = window.NEXO_NUVEM, m = document.getElementById('cert-main');
const rpc = async (nome, args) => { const r = await fetch(`${c.url}/rest/v1/rpc/ans_${nome}`, { method: 'POST', headers: { apikey: c.chave, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(amigavel(j || {})); return j; };
async function mostra() {
  if (!/^[0-9a-f-]{36}$/i.test(t)) throw new Error('Este link está incompleto. Peça o link de novo para a empresa.');
  const o = await rpc('certificado', { p_token: t }); if (!o) throw new Error('Este certificado não está disponível. Fale com a empresa.');
  document.title = `Certificado ${o.numero} · ${o.empresa}`;
  m.innerHTML = `<div class="cert-barra"><p>Certificado da aplicação feita por <b>${esc(o.empresa)}</b>.</p><button type="button" class="bt bt-pri" data-imprime>Imprimir ou salvar em PDF</button></div>${certificadoHTML(o)}`;
  m.querySelector('[data-imprime]').onclick = () => window.print();
}
mostra().catch((e) => { m.innerHTML = `<h1>Não deu para abrir</h1><p>${esc(e.message)}</p>`; });
