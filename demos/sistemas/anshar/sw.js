// Guarda as telas do app (nunca dados da empresa) para abrir rápido e aguentar queda de internet.
// Letras e biblioteca não mudam: vêm da cópia. O resto: rede primeiro; se ela não responde em 2,5 segundos, abre a cópia e atualiza por trás.
const V = 'anshar-100';
const CASCA = ['app.html', 'anshar.css', 'icone.svg', 'logo.svg', 'manifest.webmanifest', 'icones/192.png', '../../../app/config.js', '../base/supabase.js', 'js/app.js', 'js/ajuda-mais.js', 'js/ajustes-mais.js', 'js/avisos.js', 'js/dados.js', 'js/dinheiro-mais.js', 'js/estoque-mais.js', 'js/extra.js', 'js/folha.js', 'js/orcamento.js', 'js/planos.js', 'js/ponte.js', 'js/t-agenda.js', 'js/t-ajuda.js', 'js/t-ajustes.js', 'js/t-cadastros.js', 'js/t-compras.js', 'js/t-dinheiro.js', 'js/t-entrada.js', 'js/t-hoje.js', 'js/t-pedidos.js', 'js/t-portal.js', 'js/t-tarefas.js', 'js/t-venda.js', 'js/util.js', 'js/novo-vendas.js', 'novo-vendas.css', 'js/novo-servicos.js', 'novo-servicos.css', 'js/novo-estoque.js', 'novo-estoque.css', 'js/novo-financeiro.js', 'novo-financeiro.css', 'js/novo-admin.js', 'novo-admin.css', 'js/novo-fiscal.js', 'js/erro-nfse.js', 'js/nota-mes.js', 'js/nota-mes-regras.js', 'js/fiscal-nucleo.js', 'novo-fiscal.css', 'js/novo-extrato.js', 'js/extrato-ler.js', 'novo-extrato.css', 'js/novo-boleto.js', 'js/boleto-nucleo.js', 'novo-boleto.css', 'js/novo-grade.js', 'novo-grade.css', 'js/perfil.js', 'js/perfil-regras.js', 'perfil.css', 'js/assistencia.js', 'js/assistencia-regras.js', 'assistencia.css', 'js/novo-importar.js', 'js/importar-ler.js', 'novo-importar.css', 'js/novo-dedetizacao.js', 'js/certificado-folha.js', 'js/cartaz-folha.js', 'js/caixa-folha.js', 'js/garantia-lei.js', 'js/jornada-lei.js', 'js/indices-bc.js', 'js/caixa-agua.js', 'js/qr.js', 'dedetizacao.css', 'js/campo.js', 'js/refrigeracao.js', 'js/refrigeracao-regras.js', 'js/refrigeracao-visita.js', 'refrigeracao.css'];
CASCA.push('js/fecha-dia.js', 'js/pasta-notas.js', 'js/loja-notas.js', 'js/notas-venda.js', 'js/notas-venda-regras.js', 'js/trazer.js', 'js/trazer-certificado.js', 'js/trazer-regras.js', 'js/rapido.js', 'js/rapido-regras.js', 'js/vestir.js', 'js/lembrete.js', 'js/prova-regras.js', 'js/caderno-regras.js', 'js/conversa-regras.js', 'js/conversa.js', 'js/receita-regras.js', 'js/receita.js'); // produtos pela nota e fiado do caderno
CASCA.push('js/assistencia-telas.js'); // assistência parte 2
CASCA.push('js/assistencia-mais.js'); // assistência parte 5
CASCA.push('js/refrigeracao-avulso.js', 'js/refrigeracao5-regras.js'); // refrigeração parte 5
CASCA.push('js/dedetizacao5.js'); // dedetização parte 5
CASCA.push('js/geral6.js', 'js/geral6-regras.js', 'geral6.css'); // geral parte 6
CASCA.push('js/geral7.js', 'js/geral7-regras.js', 'geral7.css'); // geral parte 7
CASCA.push('js/refrigeracao6.js', 'js/refrigeracao6-regras.js', 'refrigeracao6.css'); // refrigeração parte 6
CASCA.push('js/refrigeracao7.js', 'js/refrigeracao7-regras.js'); // refrigeração parte 7
CASCA.push('js/assistencia6.js', 'js/assistencia6-regras.js'); // assistência parte 6
CASCA.push('js/assistencia7.js'); // assistência parte 7
CASCA.push('js/dedetizacao6.js'); // dedetização parte 6
CASCA.push('js/dedetizacao7.js', 'js/dedetizacao7-regras.js'); // dedetização parte 7
for (const n of ['geral8', 'assistencia8', 'dedetizacao8', 'operacao8', 'geral9', 'refrigeracao9', 'assistencia9', 'dedetizacao9', 'geral10', 'campo10', 'dedetizacao10']) CASCA.push(`js/${n}.js`, `js/${n}-regras.js`, `${n}.css`); // parte 8
CASCA.push('js/adianta.js'); // demonstração
CASCA.push('js/copia.js'); // cópia completa em Excel
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((k) => Promise.all(CASCA.map((x) => k.add(new Request(x, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('anshar-') && x !== V).map((x) => caches.delete(x)))).then(() => caches.delete('extrato-recebido')).then(() => self.clients.claim())));
// extrato mandado pelo botão Compartilhar do celular (share_target do manifesto): fica só neste aparelho até a página do extrato ler, e some em seguida
const recebe = async (req) => {
  const vai = (x) => Response.redirect(new URL(`../../../anshar-extrato${location.hostname === 'localhost' ? '.html' : ''}?volta=1&${x}`, self.registration.scope).href, 303);
  if (req.referrer && req.referrer !== 'about:client') return vai('recebido=0'); // o Compartilhar do celular não tem página de origem; formulário de site tem
  try {
    const l = (await req.formData()).getAll('arquivos').filter((f) => f instanceof File && f.size && f.size <= 8e6).slice(0, 6); if (!l.length) return vai('recebido=0');
    await caches.delete('extrato-recebido'); const k = await caches.open('extrato-recebido');
    // tipo fixo e inerte: o arquivo de fora nunca pode ser aberto como página deste site
    await Promise.all(l.map(async (f, i) => k.put(`recebido/${i}`, new Response(await f.arrayBuffer(), { headers: { 'content-type': 'application/octet-stream', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'x-nome': encodeURIComponent(String(f.name).slice(0, 80)), 'x-em': String(Date.now()) } })))); return vai('recebido=1');
  } catch { return vai('recebido=0'); }
};
self.addEventListener('fetch', (e) => { if (e.request.method === 'POST' && e.request.url === new URL('receber', self.registration.scope).href) e.respondWith(recebe(e.request)); });
const guarda = (r, u) => { if (r.ok) { const c = r.clone(); caches.open(V).then((k) => k.put(u, c)); } return r; };
self.addEventListener('fetch', (e) => {
  const x = new URL(e.request.url), u = x.origin + x.pathname; if (e.request.method !== 'GET' || x.origin !== location.origin || u.includes('/recebido/') || u.endsWith('orcamento.html') || e.request.headers.has('range')) return;
  if (/\/(fontes|vendor|icones)\//.test(u)) return e.respondWith(caches.match(u, { cacheName: V }).then((r) => r || fetch(e.request).then((n) => guarda(n, u))));
  const rede = fetch(e.request).then((r) => guarda(r, u));
  e.respondWith((async () => { const copia = await caches.match(u, { cacheName: V }); if (!copia) return rede; return Promise.race([rede.catch(() => copia), new Promise((ok) => setTimeout(ok, 2500, copia))]); })());
  e.waitUntil(rede.catch(() => {}));
});

// lembrete do fim do dia (edge function ans-lembrete, 18h): chega com o app fechado; o toque abre a empresa na tela Meu dinheiro
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = {}; } const icone = new URL('icones/192.png', self.registration.scope).href;
  e.waitUntil(self.registration.showNotification('Anshar', { body: String(d.corpo || 'Veja como ficou o dia.').slice(0, 240), tag: 'anshar-dia', icon: icone, badge: icone }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const alvo = new URL('app.html?conta=1#/dinheiro', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => { const j = l.find((c) => /\/anshar\/app\.html\?(.*&)?conta=/.test(c.url)); return j ? j.focus().then((c) => (c?.navigate ? c.navigate(j.url.split('#')[0] + '#/dinheiro').catch(() => c) : c)) : self.clients.openWindow(alvo); }));
});
