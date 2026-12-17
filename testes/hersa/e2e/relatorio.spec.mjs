// Hersa · P11: PDF do relatório e do dossiê (gerado sem sinal), relatório MAPA do mês e exportação completa com ida e volta.
//   npx -y -p @playwright/test playwright test testes/hersa/e2e/relatorio.spec.mjs
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import zlib from 'node:zlib';

const BASE = (process.env.HERSA_URL || 'http://localhost:8880').replace(/\/$/, '');
const APP = `${BASE}/demos/sistemas/hersa/app.html`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

function vigiar(page, erros) {
  page.on('console', (m) => { if (m.type() === 'error' && !/open-meteo\.com/.test(m.location().url || '')) erros.push(`console: ${m.text()}`); }); // clima de fora bloqueado no teste
  page.on('pageerror', (e) => erros.push(`exceção: ${e.message}`));
  page.on('response', (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) erros.push(`HTTP ${r.status()}: ${r.url()}`); });
}
async function preparar(context) {
  await context.route(/server\.arcgisonline\.com|open-meteo\.com/, (r) => (/arcgis/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'image/png', body: PNG }) : r.abort()));
  await context.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective}: ${e.blockedURI || 'embutido'}`));
  });
}
async function abrir(page, rota) {
  await page.goto(`${APP}#${rota}`);
  const nome = rota.split('/')[0];
  await page.waitForFunction((n) => document.body.dataset.tela === n && !document.querySelector('#tela .carregando'), nome);
}
const dados = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('hersa-v1')));
// lê o texto do PDF baixado (fluxos FlateDecode, strings dos operadores Tj; fonte WinAnsi = latin1).
// Leitor próprio aqui: o Playwright carrega este arquivo como CommonJS e não importa os módulos ES do app.
const limpo = (s) => s;
function textoDe0(buf) {
  const bruto = Buffer.from(buf).toString('latin1'), partes = [];
  for (const m of bruto.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let c = m[1]; try { c = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch (e) { /* fluxo sem compressão */ }
    for (const t of c.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) partes.push(t[1].replace(/\\([0-7]{1,3}|.)/g, (x, e) => (/^[0-7]+$/.test(e) ? String.fromCharCode(parseInt(e, 8)) : e === 'n' ? '\n' : e)));
  }
  return partes.join(' ').replace(/\s+/g, ' ');
}
const textoDe = async (dl) => textoDe0(readFileSync(await dl.path()));
async function semVazar(page, onde) {
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, `${onde}: página mais larga que a tela`).toBeLessThanOrEqual(1);
  await expect(page.locator('#tela'), onde).not.toContainText('Algo deu errado nesta tela');
}
const fim = async (page, erros) => { expect(await page.evaluate(() => window.__csp || []), 'recusas da CSP').toEqual([]); expect(erros, 'erros de console').toEqual([]); };

for (const [nome, viewport] of [['celular', { width: 375, height: 812 }], ['computador', { width: 1280, height: 800 }]]) {
  test.describe(`P11 · ${nome}`, () => {
    test.use({ viewport, serviceWorkers: 'block', locale: 'pt-BR', acceptDownloads: true });

    test('relatório e dossiê em PDF, gerados sem sinal', async ({ page, context }) => {
      const erros = []; vigiar(page, erros); await preparar(context);
      await abrir(page, 'aplicacao/a1');
      await expect(page.locator('#tela')).not.toContainText('segue em anexo');
      await semVazar(page, 'relatório');
      await page.waitForFunction(() => window.jspdf && window.jspdf.jsPDF); // a tela já deixa a biblioteca pronta (no app real, o sw.js guarda)
      await context.setOffline(true);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-pdf]').click()]);
      expect(dl.suggestedFilename()).toMatch(/^relatorio-.*\.pdf$/);
      const t = await textoDe(dl);
      for (const s of ['Relatório da aplicação', 'Cerrado Alto Drones', 'Mapa da aplicação', 'previsão do modelo', 'DEMONSTRAÇÃO']) expect(t, s).toContain(limpo(s));
      const [d2] = await Promise.all([page.waitForEvent('download'), page.locator('[data-dossie]').click()]);
      const t2 = await textoDe(d2);
      for (const s of ['Medição em campo', 'Previsão do modelo', 'Reanálise do modelo', 'não substitui laudo']) expect(t2, s).toContain(limpo(s));
      await context.setOffline(false);
      await fim(page, erros);
    });

    test('relatório MAPA: validação por campo, mês sem voo e fechamento', async ({ page, context }) => {
      const erros = []; vigiar(page, erros); await preparar(context);
      await abrir(page, 'mapa');
      // a demo de novembro está completa no que a Portaria exige: tira a altura de voo de uma aplicação para ter pendência
      await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('hersa-v1')); const a = d.aplicacoes.find((x) => x.status === 'concluida' && x.dia.startsWith('2026-11'));
        delete a.alturaVoo; (a.voos || []).forEach((v) => { delete v.altura; }); localStorage.setItem('hersa-v1', JSON.stringify(d)); });
      await page.reload(); await page.waitForFunction(() => document.body.dataset.tela === 'mapa' && !document.querySelector('#tela .carregando'));
      await semVazar(page, 'mapa');
      // mês com aplicações: pendências apontadas campo a campo, fechar bloqueado
      const nov = page.locator('[data-mes="2026-11"]');
      if (await nov.count()) { await nov.click(); await page.waitForFunction(() => document.querySelector('[data-pendencias]')); }
      await expect(page.locator('.mm-campos li').first()).toBeVisible();
      await expect(page.locator('[data-campo]').first()).toBeVisible(); // clima medido virou recomendado (não trava); campos exigidos continuam apontados
      await expect(page.locator('#f-fechar button.bt-verde')).toBeDisabled();
      // completa uma aplicação
      await page.locator('[data-completar]').first().click();
      const campos = page.locator('#f-cm input');
      for (let i = 0; i < await campos.count(); i++) await campos.nth(i).fill('3');
      await page.locator('#f-cm button.bt-verde').click();
      await expect(page.locator('.mm-ap.mm-ok').first()).toBeVisible();
      // mês sem voo: sai NENHUMA ATIVIDADE REALIZADA e fecha com protocolo
      await page.evaluate(() => { sessionStorage.setItem('hersa-mapa-mes', '2026-10'); const d = JSON.parse(localStorage.getItem('hersa-v1')); d.mapaMeses = d.mapaMeses || {}; d.mapaMeses['2026-10'] = { status: 'aberto' }; d.aplicacoes = d.aplicacoes.filter((a) => !String(a.dia).startsWith('2026-10')); localStorage.setItem('hersa-v1', JSON.stringify(d)); });
      await page.reload();
      await page.waitForFunction(() => document.body.dataset.tela === 'mapa' && !document.querySelector('#tela .carregando'));
      await expect(page.locator('[data-sem-atividade]')).toContainText('NENHUMA ATIVIDADE REALIZADA');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.mm-gerar [data-pdf]').click()]);
      expect(await textoDe(dl)).toContain('NENHUMA ATIVIDADE REALIZADA');
      await page.locator('#f-fechar input[name="protocoloSei"]').fill('21000.000123/2026-01');
      await page.locator('#f-fechar button.bt-verde').click();
      await expect(page.locator('[data-mes-fechado]')).toBeVisible();
      const d = await dados(page);
      expect(d.mapaMeses['2026-10'].lacre.retrato.tipo).toBe('mapa_mes');
      expect(d.mapaMeses['2026-10'].protocoloSei).toBe('21000.000123/2026-01');
      await semVazar(page, 'mapa fechado');
      await fim(page, erros);
    });

    test('exportar tudo e restaurar: volta ao mesmo estado', async ({ page, context }) => {
      const erros = []; vigiar(page, erros); await preparar(context);
      await abrir(page, 'config');
      await semVazar(page, 'config');
      await page.locator('#marca-cor').evaluate((el) => { el.value = '#1e5aa8'; el.dispatchEvent(new Event('change', { bubbles: true })); });
      const antes = await dados(page);
      expect(antes.empresa.marcaCor).toBe('#1e5aa8');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-exportar]').click()]);
      expect(dl.suggestedFilename()).toMatch(/^hersa-tudo-.*\.zip$/);
      const zip = await dl.path();
      // estraga os dados e restaura do zip
      await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('hersa-v1')); d.clientes = []; d.empresa.nome = 'Outra'; localStorage.setItem('hersa-v1', JSON.stringify(d)); });
      await abrir(page, 'config');
      await page.locator('#restaura').setInputFiles(zip);
      await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('hersa-v1')).empresa.nome !== 'Outra');
      const depois = await dados(page);
      expect(depois.clientes.length).toBe(antes.clientes.length);
      expect(depois.empresa).toEqual(antes.empresa);
      expect(depois.aplicacoes.length).toBe(antes.aplicacoes.length);
      await fim(page, erros);
    });
  });
}
