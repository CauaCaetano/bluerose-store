// Hersa · teste de fumaça (P2): a demonstração abre em todas as rotas sem erro de console, no celular (375 px) e no
// computador (1280 px), e continua abrindo com a rede desligada depois de uma visita.
//
// Como rodar (na raiz do repositório):
//   (o playwright.config.mjs sobe o servidor: node testes/hersa/servidor-estatico.mjs 8880)
//   npx playwright test testes/hersa/e2e/fumaca.spec.mjs
// Outro endereço: HERSA_URL=http://localhost:9000 npx playwright test …
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PASTA = path.join(RAIZ, 'demos/sistemas/hersa');
const BASE = (process.env.HERSA_URL || 'http://localhost:8880').replace(/\/$/, '');
const APP = `${BASE}/demos/sistemas/hersa/app.html`;
const TELAS = [['celular', { width: 375, height: 812 }], ['computador', { width: 1280, height: 800 }]];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const FORA = /server\.arcgisonline\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/;

// junta tudo que conta como erro: console.error, exceção solta, recusa da CSP e arquivo do próprio site que não veio
function vigiar(page, erros, { semRede = false } = {}) {
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const de = m.location().url || '';
    if (semRede && FORA.test(de)) return; // sem sinal, a foto de satélite não vem: é o esperado (o desenho do talhão aparece)
    erros.push(`console: ${m.text()} ${de}`);
  });
  page.on('pageerror', (e) => erros.push(`exceção: ${e.message}`));
  page.on('requestfailed', (r) => { if (r.url().startsWith(BASE)) erros.push(`não carregou: ${r.url()} (${r.failure() && r.failure().errorText})`); });
  page.on('response', (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) erros.push(`HTTP ${r.status()}: ${r.url()}`); });
}
const recusasCsp = (page) => page.evaluate(() => window.__csp || []);
async function preparar(context) {
  await context.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective}: ${e.blockedURI || e.sourceFile || 'embutido'}`));
    window.print = () => { window.__imprimiu = true; };
  });
}
// satélite fora do teste: um quadradinho no lugar de cada foto (o teste não depende da internet)
const semSatelite = (context) => context.route(/server\.arcgisonline\.com/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));

async function abrir(page) {
  await page.goto(`${APP}#hoje`);
  await page.waitForFunction(() => document.body.dataset.tela === 'hoje' && !document.querySelector('#tela .carregando'));
}
// as rotas da demonstração, com um id de verdade onde a rota pede
async function rotas(page) {
  const ids = await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('hersa-v1'));
    const feita = d.aplicacoes.find((a) => a.status === 'concluida'), aberta = d.aplicacoes.find((a) => a.status !== 'concluida' && a.status !== 'cancelada');
    return { feita: feita && feita.id, aberta: aberta && aberta.id, contrato: d.contratos[0].id, fazenda: d.fazendas[0].id };
  });
  expect(ids.feita, 'a demonstração tem aplicação concluída').toBeTruthy();
  return ['hoje', 'campo', 'agenda', 'aplicacoes', `aplicacao/${ids.feita}`, 'piloto', `piloto/${ids.aberta || ids.feita}`, `piloto/${ids.feita}`, 'contratos', `contratos/${ids.contrato}`,
    'fazendas', `fazenda/${ids.fazenda}`, 'frota', 'receitas', 'mapa', 'financeiro', 'orcamento', 'os', 'equipe', 'documentos', 'resultado', 'importar', 'comecar', 'config'];
}
async function visitar(page, rota) {
  const nome = rota.split('/')[0];
  await page.evaluate((h) => { if (location.hash === '#' + h) window.hersaIr(h); else location.hash = h; }, rota);
  await page.waitForFunction((n) => document.body.dataset.tela === n && location.hash.slice(1).split('/')[0] === n, nome);
  await page.waitForTimeout(250); // tempo do mapa e do que a tela liga depois de entrar
  const tela = page.locator('#tela');
  await expect(tela, `${rota}: a tela não pode cair no aviso de erro`).not.toContainText('Algo deu errado nesta tela');
  await expect(tela, `${rota}: id de exemplo tem de existir`).not.toContainText('não encontrada');
  expect((await tela.innerText()).trim().length, `${rota}: tela com conteúdo`).toBeGreaterThan(40);
  // nada pode vazar para o lado no celular (tabelas rolam dentro da própria caixa)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, `${rota}: página mais larga que a tela`).toBeLessThanOrEqual(1);
}

test.describe('arquivos', () => {
  test('sem import circular, índice de telas e lista do sw.js em dia', () => {
    const saida = execFileSync(process.execPath, [path.join(RAIZ, 'ferramentas/lista-sw.mjs'), '--conferir'], { encoding: 'utf8' });
    expect(saida).toContain('Tudo em dia');
  });
  test('CSP sem script embutido e código do app sem style="" nem <script> solto', () => {
    const html = fs.readFileSync(path.join(PASTA, 'app.html'), 'utf8');
    const csp = (html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
    const script = csp.split(';').map((x) => x.trim()).find((x) => x.startsWith('script-src')) || '';
    expect(script).toBe("script-src 'self'");
    expect(csp).not.toContain('unsafe-eval');
    expect(html.indexOf('Content-Security-Policy'), 'a CSP vem antes do primeiro script').toBeLessThan(html.indexOf('<script'));
    expect(html.match(/<script(?![^>]*\ssrc=)[^>]*>/g) || [], 'script embutido no app.html').toEqual([]);
    expect(html.match(/\sstyle="/g) || [], 'style="" no app.html').toEqual([]);
    expect(html.match(/\son[a-z]+="/g) || [], 'onclick="" e parecidos no app.html').toEqual([]);
    const fontes = ['app.js'].concat(fs.readdirSync(path.join(PASTA, 'telas')).filter((f) => f.endsWith('.js')).map((f) => `telas/${f}`));
    for (const f of fontes) {
      const s = fs.readFileSync(path.join(PASTA, f), 'utf8');
      expect(s.match(/style=|<style|<script|\son[a-z]+="/g) || [], `estilo ou script embutido em ${f}`).toEqual([]);
    }
    expect(fs.existsSync(path.join(PASTA, 'telas2.js')), 'telas2.js virou telas/*').toBe(false);
  });
});

for (const [nome, viewport] of TELAS) {
  test.describe(`${nome} (${viewport.width} px)`, () => {
    test.use({ viewport, serviceWorkers: 'block', locale: 'pt-BR' });

    test('todas as rotas da demonstração abrem sem erro de console', async ({ page, context }) => {
      const erros = []; await preparar(context); await semSatelite(context); vigiar(page, erros);
      await abrir(page);
      for (const rota of await rotas(page)) await visitar(page, rota);
      // rota que não existe cai no Hoje, como sempre foi
      await page.evaluate(() => { location.hash = 'nao-existe'; });
      await page.waitForFunction(() => document.body.dataset.tela === 'hoje');
      expect(await recusasCsp(page), 'recusas da CSP').toEqual([]);
      expect(erros, 'erros de console').toEqual([]);
    });

    test('janelas abrem e o contrato para imprimir funciona sem script embutido', async ({ page, context }) => {
      const erros = []; await preparar(context); await semSatelite(context); vigiar(page, erros);
      await abrir(page);
      await visitar(page, 'agenda');
      await page.locator('[data-nova-ap]').click();
      await expect(page.locator('#camada .janela h2')).toHaveText('Agendar aplicação');
      await page.keyboard.press('Escape');
      await expect(page.locator('#camada')).toBeHidden();
      await visitar(page, 'contratos');
      const larguras = await page.locator('#tela .barra i[data-larg]').evaluateAll((l) => l.map((el) => [el.dataset.larg, el.style.width]));
      expect(larguras.length, 'barras de progresso do contrato').toBeGreaterThan(0);
      for (const [pedida, posta] of larguras) expect(parseFloat(posta)).toBeCloseTo(Math.max(0, Math.min(100, +pedida)), 3);
      const [folha] = await Promise.all([page.waitForEvent('popup'), page.locator('[data-ver-ct]').first().click()]);
      const errosFolha = []; folha.on('console', (m) => { if (m.type() === 'error') errosFolha.push(m.text()); });
      await folha.waitForFunction(() => document.adoptedStyleSheets.length > 0 || document.styleSheets.length > 0);
      await expect(folha.locator('h1')).toContainText('Contrato de prestação de serviço');
      await expect.poll(() => folha.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('Georgia');
      await expect.poll(() => folha.evaluate(() => window.__imprimiu === true), { message: 'a página do app manda imprimir' }).toBe(true);
      expect(await folha.evaluate(() => document.querySelectorAll("script, style, link, [style]").length), 'nada embutido na folha').toBe(0);
      expect(errosFolha).toEqual([]);
      expect(await recusasCsp(page)).toEqual([]);
      expect(erros).toEqual([]);
    });
  });
}

test.describe('modo piloto no celular', () => {
  test.use({ viewport: { width: 375, height: 812 }, serviceWorkers: 'block', locale: 'pt-BR', hasTouch: true });
  test('letra de 20 px, toque de 56 px e sem menu de baixo', async ({ page, context }) => {
    const erros = []; await preparar(context); await semSatelite(context); vigiar(page, erros);
    await abrir(page);
    await visitar(page, 'piloto');
    expect(await page.evaluate(() => document.body.dataset.modo)).toBe('piloto');
    await expect(page.locator('.baixo')).toBeHidden();
    const m = await page.evaluate(() => {
      const mp = document.querySelector('#tela .mp'), px = (el, p) => parseFloat(getComputedStyle(el)[p]);
      const visivel = (el) => el.getClientRects().length > 0;
      const textos = [...mp.querySelectorAll('*')].filter((el) => visivel(el) && !el.closest('.leaflet-container') && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      const toques = [...mp.querySelectorAll('button, a.bt, .pl-voltar')].filter(visivel);
      return {
        base: px(mp, 'fontSize'),
        menorLetra: Math.min(...textos.map((el) => px(el, 'fontSize'))), quemMenor: textos.filter((el) => px(el, 'fontSize') < 19.5).map((el) => el.className || el.tagName).slice(0, 5),
        menorToque: Math.min(...toques.map((el) => el.getBoundingClientRect().height)), quemToque: toques.filter((el) => el.getBoundingClientRect().height < 55.5).map((el) => el.className || el.tagName).slice(0, 5),
        botoes: toques.length,
      };
    });
    expect(m.base).toBeGreaterThanOrEqual(20);
    expect(m.quemMenor, `letra menor que 20 px (${m.menorLetra})`).toEqual([]);
    expect(m.botoes).toBeGreaterThan(2);
    expect(m.quemToque, `toque menor que 56 px (${m.menorToque})`).toEqual([]);
    await visitar(page, 'hoje');
    expect(await page.evaluate(() => document.body.dataset.modo)).toBeUndefined();
    await expect(page.locator('.baixo')).toBeVisible();
    expect(erros).toEqual([]);
  });
});

test.describe('sem sinal', () => {
  for (const [nome, viewport] of TELAS) {
    test(`${nome}: depois de uma visita, todas as rotas abrem com a rede desligada`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, serviceWorkers: 'allow', locale: 'pt-BR' });
      const page = await context.newPage(); const erros = [];
      await preparar(context);
      // a única visita com rede
      await abrir(page);
      const lista = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) await new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
        const nomes = (await caches.keys()).filter((k) => k.startsWith('hersa-v'));
        const chaves = nomes.length ? (await (await caches.open(nomes[0])).keys()).map((r) => r.url) : [];
        const fonte = await (await fetch('sw.js', { cache: 'no-store' })).text();
        const pedidos = [...fonte.split('LISTA:FIM')[0].matchAll(/^\s*'([^']+)',$/gm)].map((x) => new URL(x[1], location.href).href);
        return { escopo: reg.scope, caches: nomes, faltam: pedidos.filter((u) => !chaves.includes(u)), total: pedidos.length };
      });
      expect(lista.caches.length, 'um cache hersa-v*').toBe(1);
      expect(lista.total).toBeGreaterThan(40);
      expect(lista.faltam, 'arquivo da lista do sw.js que não foi guardado').toEqual([]);

      await context.setOffline(true);
      vigiar(page, erros, { semRede: true });
      await page.reload();
      await page.waitForFunction(() => document.body.dataset.tela === 'hoje' && !document.querySelector('#tela .carregando'));
      // prova de que a rede está mesmo desligada: o que não está guardado não vem
      expect(await page.evaluate(() => fetch('../../../CNAME?sem-sinal=' + Date.now()).then(() => 'veio', () => 'não veio'))).toBe('não veio');
      erros.length = 0; // o pedido de prova acima falha de propósito
      for (const rota of await rotas(page)) await visitar(page, rota);
      await expect(page.locator('#tela .piloto, #tela .topo').first()).toBeVisible();
      // abrir o endereço de novo, do zero, ainda sem rede
      await page.goto(`${APP}#piloto`);
      await page.waitForFunction(() => document.body.dataset.tela === 'piloto');
      await expect(page.locator('#tela .aviso-a').first()).toContainText('Sem internet');
      expect(await recusasCsp(page), 'recusas da CSP').toEqual([]);
      expect(erros, 'erros de console sem sinal').toEqual([]);
      await context.close();
    });
  }
});
