// Jano (ex-Veltria Agenda Essencial) · abre sem internet: marca agora, sobe quando a conexão voltar.
const CACHE = 'agenda-essencial-v50';
const ARQUIVOS = ['app.html', 'app.js?v=40', 'importar.js?v=1', 'midia.js?v=1', 'nota-servico.js?v=2', 'estilo.css?v=15', 'jano.css?v=12', '../base/assinatura.css?v=2', '../base/abrir-conta.js?v=1', '../base/pagar.js?v=3', '../base/assinatura.js?v=5', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE && k.startsWith(CACHE.replace(/v\d+$/, ''))).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('app.html'))));
});
// 21/12/2026: toque no aviso do plano (base/pagar.js, showNotification) abre o app na tela do plano, ou foca a janela já aberta
// 21/12/2026: Web Push (edge function nexo-push-aviso, todo dia às 9h): o aviso do plano chega mesmo com o app fechado
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { corpo: e.data ? e.data.text() : '' }; }
  const titulo = String(d.titulo || 'Jano').slice(0, 80), corpo = String(d.corpo || 'Veja o seu plano.').slice(0, 240);
  const icone = new URL('icone-192.png', self.registration.scope).href;
  e.waitUntil(self.registration.showNotification(titulo, { body: corpo, tag: 'br-plano-agendaessencial', renotify: true, icon: icone, badge: icone, data: { push: true } }));
});
// toque no aviso que veio do servidor: janela do app em modo conta aberta → vai para o Plano; senão abre a porta
// (que entra na conta e devolve para o app) e deixa a marca que o app.js lê para ir direto ao Plano
function abrirPlanoPush() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const j = l.find((c) => /\/agenda-essencial\/app\.html\?(.*&)?conta=/.test(c.url));
    if (j) return j.focus().then((c) => { const u = (c || j).url.split('#')[0] + '#assinatura'; return c && c.navigate ? c.navigate(u).catch(() => c) : c; });
    return caches.open('jano-abrir-plano').then((c) => c.put('marca', new Response(String(Date.now())))).catch(() => {})
      .then(() => self.clients.openWindow(new URL('../../../app/agendaessencial/', self.registration.scope).href));
  });
}
self.addEventListener('notificationclick', (e) => {
  if (e.notification.data && e.notification.data.push) { e.notification.close(); e.waitUntil(abrirPlanoPush()); return; }
  e.notification.close();
  const alvo = new URL((e.notification.data && e.notification.data.url) || 'app.html#assinatura', self.registration.scope);
  if (alvo.origin !== location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const j = l.find((c) => c.url.split('#')[0] === alvo.href.split('#')[0]) || l[0];
    if (j) return j.focus().then((c) => (c && c.navigate && c.url !== alvo.href ? c.navigate(alvo.href).catch(() => c) : c));
    return self.clients.openWindow(alvo.href);
  }));
});
