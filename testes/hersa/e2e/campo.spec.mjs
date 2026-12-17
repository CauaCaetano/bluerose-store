// Hersa · tela Em campo (#campo): abre pela demonstração, mostra um cartão por equipe, o mapa e o clima, sem erro.
// Rodar na raiz: npx playwright test testes/hersa/e2e/campo.spec.mjs
import { test, expect } from '@playwright/test';

const BASE = (process.env.HERSA_URL || 'http://localhost:8880').replace(/\/$/, '');
const APP = `${BASE}/demos/sistemas/hersa/app.html`;
const FORA = /server\.arcgisonline\.com|open-meteo\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

for (const [nome, opc] of [['computador', { viewport: { width: 1366, height: 900 } }], ['celular', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  test(`Em campo abre com as equipes de hoje (${nome})`, async ({ browser }) => {
    const context = await browser.newContext({ ...opc, serviceWorkers: 'block', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await context.route(/server\.arcgisonline\.com/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
    await context.route(/open-meteo\.com/, (r) => r.abort()); // sem clima real no teste: fica o exemplo, igual em qualquer hora
    const page = await context.newPage(), erros = [];
    page.on('console', (m) => { if (m.type() === 'error' && !FORA.test(m.location().url || '')) erros.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => erros.push(`exceção: ${e.message}`));
    const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    await page.clock.install({ time: new Date(`${hoje}T17:30:00-03:00`) });
    await page.clock.resume();
    await page.goto(`${APP}?novo=1#hoje`);
    await page.waitForFunction(() => document.body.dataset.tela === 'hoje' && !document.querySelector('#tela .carregando'));
    await expect(page.locator('#tela a.kpi-link[href="#campo"]')).toHaveCount(1);
    await page.evaluate(() => { location.hash = 'campo'; });
    await page.waitForFunction(() => document.body.dataset.tela === 'campo');

    const tela = page.locator('#tela');
    await expect(tela.locator('h1')).toHaveText('Em campo');
    await expect(tela.locator('[data-card]')).toHaveCount(4); // a2, a6, a7 em campo e a8 marcada para hoje
    for (const id of ['a2', 'a6', 'a7', 'a8']) await expect(tela.locator(`[data-card="${id}"]`)).toHaveCount(1);
    await expect(tela.locator('[data-card="a7"] .cp-est')).toContainText('Pausado por rajada');
    await expect(tela.locator('[data-card]').first()).toHaveAttribute('data-card', 'a2'); // parada sem voo novo vem primeiro
    await expect(tela.locator('#cp-resumo')).toContainText('1 parada');
    await expect(tela.locator('[data-card="a7"]')).toContainText('Medido em campo');
    await expect(tela.locator('[data-card="a6"] a[href="#piloto/a6"]')).toBeVisible();
    await expect(tela.locator('[data-card="a6"] a[href^="https://wa.me/"]')).toHaveCount(1);
    await expect(tela.locator('.cp-feitas li')).toHaveCount(1); // a1, concluída hoje
    await expect(tela.locator('#cp-mapa.leaflet-container')).toHaveCount(1);
    await expect(tela.locator('[data-card="a2"] .cp-cl-grade')).toBeVisible(); // o clima entrou
    await expect(page.locator('.lateral nav a[data-nav="hoje"] + a[data-nav="campo"]')).toHaveCount(1);

    await tela.locator('[data-ver-mapa="a6"]').click();
    await expect(tela.locator('[data-card="a6"]')).toHaveClass(/cp-sel/);

    const texto = await tela.innerText();
    expect(texto).not.toMatch(/undefined|NaN/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(erros).toEqual([]);
    await context.close();
  });
}
