// Jano (ex-Veltria Agenda Essencial) · abre sem internet: marca agora, sobe quando a conexão voltar.
const CACHE = 'agenda-essencial-v46';
const ARQUIVOS = ['app.html', 'app.js?v=38', 'importar.js?v=1', 'midia.js?v=1', 'nota-servico.js?v=2', 'estilo.css?v=14', 'jano.css?v=11', '../base/assinatura.css?v=2', '../base/pagar.js?v=1', '../base/assinatura.js?v=3', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE && k.startsWith(CACHE.replace(/v\d+$/, ''))).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('app.html'))));
});
// 21/12/2026: toque no aviso do plano (base/pagar.js, showNotification) abre o app na tela do plano, ou foca a janela já aberta
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const alvo = new URL((e.notification.data && e.notification.data.url) || 'app.html#assinatura', self.registration.scope);
  if (alvo.origin !== location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const j = l.find((c) => c.url.split('#')[0] === alvo.href.split('#')[0]) || l[0];
    if (j) return j.focus().then((c) => (c && c.navigate && c.url !== alvo.href ? c.navigate(alvo.href).catch(() => c) : c));
    return self.clients.openWindow(alvo.href);
  }));
});
