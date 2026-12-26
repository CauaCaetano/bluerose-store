// Hersa · o piloto abre o app no campo sem sinal; o que ele registra sobe quando a conexão voltar.
// Rede primeiro (até ~3 s); sem resposta a tempo, usa a cópia guardada no aparelho.
// A lista abaixo sai de ferramentas/lista-sw.mjs (rode depois de criar, apagar ou renomear arquivo do app).
/* LISTA:INICIO gerada por ferramentas/lista-sw.mjs; não edite à mão */
const CACHE = 'hersa-v5-e1791968';
const ARQUIVOS = [
  'app.html',
  'app.js?v=9',
  'armazem.js',
  'calda.js',
  'canon.js',
  'clima.js',
  'css/agenda.css',
  'css/campo.css',
  'css/config.css',
  'css/equipe.css',
  'css/fazendas.css',
  'css/financeiro.css',
  'css/frota.css',
  'css/importar.css',
  'css/mapa-mensal.css',
  'css/os.css',
  'css/piloto.css',
  'css/receitas.css',
  'css/relatorio.css',
  'css/resultado.css',
  'custos.js',
  'dados.js',
  'demo-clima.js',
  'financeiro.js',
  'frota.js',
  'geo.js',
  'hersa.css?v=10',
  'importar-voos.js',
  'lacre.js',
  'leaflet/leaflet.css',
  'leaflet/leaflet.js',
  'mapa.js',
  'modelo.js',
  'nucleo.js',
  'nuvem-hersa.js',
  'os.js',
  'pdf.js',
  'planilha-mapa.js',
  'reaplicacao.js',
  'regras.js',
  'relatorios.js',
  'sensiveis.js',
  'tabela-cel.js',
  'telas/_comum.js',
  'telas/_regras.js',
  'telas/agenda.js',
  'telas/aplicacoes.js',
  'telas/campo.js',
  'telas/comecar.js',
  'telas/config.js',
  'telas/contrato-impresso.css',
  'telas/contratos.js',
  'telas/documentos.js',
  'telas/equipe.js',
  'telas/fazendas.js',
  'telas/financeiro.js',
  'telas/frota.js',
  'telas/hoje.js',
  'telas/importar.js',
  'telas/indice.js',
  'telas/mapa-mensal.js',
  'telas/orcamento.js',
  'telas/os-detalhe.js',
  'telas/os.js',
  'telas/piloto.js',
  'telas/receitas.js',
  'telas/relatorio.js',
  'telas/resultado.js',
  'telas/roteador.js',
  'tempo.js',
  'vendor/jspdf.umd.min.js',
  'icone-192.png',
  'icone-512.png',
  'lacre-chave.json',
  'leaflet/images/layers-2x.png',
  'leaflet/images/layers.png',
  'leaflet/images/marker-icon-2x.png',
  'leaflet/images/marker-icon.png',
  'leaflet/images/marker-shadow.png',
  'manifest.webmanifest',
  'simbolo.png',
  '../../../app/config.js',
  '../../../js/marca-parceiro.js?v=1',
  '../base/abrir-conta.js?v=1',
  '../base/assinatura.css?v=2',
  '../base/assinatura.js?v=5',
  '../base/conta-nuvem.js?v=71',
  '../base/demo-reparo.js?v=64',
  '../base/le-xlsx.js',
  '../base/mesclar.js?v=1',
  '../base/pix.js',
  '../base/qr.js',
  '../base/sem-link.js?v=1',
  '../base/supabase.js',
  '../base/versoes.js?v=66',
  '../base/xlsx.js',
];
/* LISTA:FIM */
// a letra (Barlow) vem do Google Fonts: fica num cache à parte, que não é apagado a cada versão
const CACHE_LETRA = 'hersa-letra-v1';
const LETRA_CSS = 'https://fonts.googleapis.com/css2?family=Barlow:ital,wght@0,400;0,500;0,600;0,700;0,800;1,800&display=swap';
const ehLetra = (u) => u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';
async function guardarLetra() {
  const c = await caches.open(CACHE_LETRA);
  if (await c.match(LETRA_CSS)) return;
  const r = await fetch(LETRA_CSS); if (!r.ok) return;
  const css = await r.clone().text();
  // só o bloco "latin" (cobre o português); os outros alfabetos entram se um dia forem pedidos
  const latin = css.split('/*').filter((b) => /^\s*latin\s*\*\//.test(b)).join(' ');
  const arquivos = [...new Set([...(latin || css).matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]))];
  await Promise.allSettled(arquivos.map((u) => fetch(u).then((x) => (x.ok ? c.put(u, x) : null))));
  await c.put(LETRA_CSS, r);
}
// instala tudo ou nada: se um arquivo falhar, a instalação falha e o cache da versão anterior continua valendo
// (a letra fica à parte e pode falhar sem derrubar nada). A versão nova espera a página pedir (SKIP_WAITING).
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    await Promise.all(ARQUIVOS.map((u) => fetch(u, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('Hersa: não baixou ' + u + ' (' + r.status + ')'); return c.put(u, r); })));
    await guardarLetra().catch(() => {});
  }).catch((err) => { caches.delete(CACHE); throw err; }));
});
// só depois de o cache novo estar completo (activate só roda depois do install) é que os caches antigos saem
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE && k !== CACHE_LETRA && k.startsWith('hersa-')).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', (e) => { if (e.data && e.data.tipo === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // letra: a cópia guardada primeiro (não muda); sem cópia, busca e guarda
  if (ehLetra(url)) {
    e.respondWith(caches.open(CACHE_LETRA).then((c) => c.match(e.request.url).then((r) => r || fetch(e.request).then((x) => { if (x && (x.ok || x.type === 'opaque')) c.put(e.request.url, x.clone()).catch(() => {}); return x; }))).catch(() => new Response('', { status: 504, headers: { 'Content-Type': url.hostname === 'fonts.googleapis.com' ? 'text/css' : 'font/woff2' } })));
    return;
  }
  if (url.origin !== location.origin) return;
  const doCache = () => caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match('app.html') : undefined));
  const rede = fetch(e.request).then((r) => { if (r && r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)).catch(() => {}); } return r; });
  e.respondWith(new Promise((ok) => {
    let feito = false;
    const usaCache = () => doCache().then((r) => { if (r) { feito = true; ok(r); } return r; });
    const t = setTimeout(() => { if (!feito) usaCache(); }, 3000);
    rede.then((r) => { clearTimeout(t); if (feito) return; if (r.ok) { feito = true; ok(r); } else usaCache().then((c) => { if (!feito) { feito = true; ok(r); } }); })
      .catch(() => { clearTimeout(t); if (feito) return; usaCache().then((c) => { if (!feito) { feito = true; ok(c || Response.error()); } }); });
  }));
});
