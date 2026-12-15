// Hersa · sw.js: troca de versão do cache e aparelho "limpo" (cache e service worker apagados) abrem o app sem erro.
// Rodar na raiz: npx playwright test testes/hersa/e2e/sw.spec.mjs (o playwright.config.mjs sobe o servidor na 8880).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const BASE = (process.env.HERSA_URL || 'http://localhost:8880').replace(/\/$/, '');
const APP = `${BASE}/demos/sistemas/hersa/app.html`;
const CACHE = fs.readFileSync(path.join(RAIZ, 'demos/sistemas/hersa/sw.js'), 'utf8').match(/const CACHE = '([^']+)'/)[1];
const FORA = /server\.arcgisonline\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/;

function vigiar(page, erros, semRede) {
  page.on('console', (m) => { if (m.type() !== 'error') return; const de = m.location().url || ''; if (semRede && FORA.test(de)) return; erros.push(`console: ${m.text()} ${de}`); });
  page.on('pageerror', (e) => erros.push(`exceção: ${e.message}`));
  page.on('response', (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) erros.push(`HTTP ${r.status()}: ${r.url()}`); });
}
const pronto = (page) => page.waitForFunction(() => document.body.dataset.tela === 'hoje' && !document.querySelector('#tela .carregando'));
const controlado = (page) => page.evaluate(async () => {
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) await new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
  return navigator.serviceWorker.controller.scriptURL;
});

for (const [nome, viewport] of [['celular', { width: 375, height: 812 }], ['computador', { width: 1280, height: 800 }]]) {
  test(`${nome}: cache de versão antiga sai e o app abre limpo, com e sem sinal`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, serviceWorkers: 'allow', locale: 'pt-BR' });
    const page = await context.newPage(), erros = [];
    // aparelho que já teve a versão anterior: caches velhos com um app.html antigo
    await page.goto(`${BASE}/robots.txt`);
    await page.evaluate(async () => {
      for (const k of ['hersa-v4-velho', 'hersa-v5-00000000']) { const c = await caches.open(k); await c.put(new URL('/demos/sistemas/hersa/app.html', location.href).href, new Response('<h1>versão velha</h1>', { headers: { 'Content-Type': 'text/html' } })); }
    });
    vigiar(page, erros);
    await page.goto(`${APP}#hoje`); await pronto(page);
    expect(await controlado(page)).toMatch(/\/demos\/sistemas\/hersa\/sw\.js$/);
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('hersa-v')).sort())).toEqual([CACHE]);
    // sem sinal: vem da cópia nova, nunca da velha
    await context.setOffline(true);
    erros.length = 0; const semRede = []; vigiar(page, semRede, true);
    await page.reload(); await pronto(page);
    await expect(page.locator('h1')).not.toHaveText('versão velha');
    expect(semRede, 'erros de console sem sinal (inclui o registro do sw.js)').toEqual([]);
    await context.setOffline(false);
    expect(erros).toEqual([]);
    await context.close();
  });

  test(`${nome}: depois de apagar cache e service worker, o app abre e registra de novo sem erro`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, serviceWorkers: 'allow', locale: 'pt-BR' });
    const page = await context.newPage(), erros = [];
    vigiar(page, erros);
    await page.goto(`${APP}#hoje`); await pronto(page); await controlado(page);
    await page.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); localStorage.clear(); });
    await page.reload(); await pronto(page);
    expect(await controlado(page)).toMatch(/sw\.js$/);
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('hersa-v')))).toEqual([CACHE]);
    await expect(page.locator('#tela')).not.toContainText('Algo deu errado');
    expect(erros).toEqual([]);
    await context.close();
  });
}
