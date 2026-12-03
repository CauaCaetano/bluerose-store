// Hersa · o piloto abre o app no campo sem sinal; o que ele registra sobe quando a conexão voltar.
// Rede primeiro (até ~3 s); sem resposta a tempo, usa a cópia guardada no aparelho.
const CACHE = 'hersa-v1';
const ARQUIVOS = ['app.html', 'app.js?v=2', 'nucleo.js', 'dados.js', 'geo.js', 'mapa.js', 'clima.js', 'telas2.js', 'hersa.css?v=2', 'leaflet/leaflet.js', 'leaflet/leaflet.css', '../base/assinatura.css?v=1', '../base/assinatura.js?v=2', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'simbolo.png'];
// um arquivo que falte não derruba a instalação: guarda cada um separado
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(ARQUIVOS.map((u) => fetch(u, { cache: 'no-cache' }).then((r) => (r.ok ? c.put(u, r) : null))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE && k.startsWith('hersa-')).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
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
