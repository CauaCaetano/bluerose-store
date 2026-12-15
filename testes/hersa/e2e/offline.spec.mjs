// Ponta a ponta do armazém offline e da fila de envio (P4), no Chromium de verdade.
// Servidor estático na raiz do repositório: node testes/hersa/servidor-estatico.mjs 8880
// (se não houver nada na porta 8880, o teste sobe esse servidor sozinho).
// Rodar: npx -y -p @playwright/test playwright test testes/hersa/e2e/offline.spec.mjs
// (HERSA_RAIZ=<repo> permite rodar uma cópia do arquivo fora do repositório.)
// O Supabase é interceptado (page.route): nada sai para a nuvem real.
import { test, expect, chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = process.env.HERSA_RAIZ || resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const ORIGEM = 'http://localhost:8880';
const PAGINA = `${ORIGEM}/__hersa-offline-teste.html`;
const SB = 'https://sb-teste.invalid';
const ESPACO = '11111111-2222-3333-4444-555555555555';

// página mínima: só a base de nuvem + nuvem-hersa.js (não depende da casca do app, que é do P2)
const HTML = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>teste fila</title>
<script src="/demos/sistemas/base/supabase.js"></script>
<script>
  window.veltriaConta = { espaco: '${ESPACO}', empresa: 'Teste' };
  let cli = null;
  window.veltriaCliente = () => (cli ||= Promise.resolve(window.supabase.createClient('${SB}', 'chave-publica-de-teste', { auth: { persistSession: false } })));
</script>
<script type="module">
  import '/demos/sistemas/hersa/nuvem-hersa.js';
  window.hersaFila.montarFaixa();
  window.__pronto = true;
</script></head><body><main id="tela">app</main></body></html>`;

let servidor = null;
test.beforeAll(async () => {
  const no = await fetch(`${ORIGEM}/demos/sistemas/hersa/armazem.js`).then((r) => r.ok).catch(() => false);
  if (no) return;
  servidor = spawn(process.execPath, [join(RAIZ, 'testes/hersa/servidor-estatico.mjs'), '8880'], { cwd: RAIZ, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${ORIGEM}/demos/sistemas/hersa/armazem.js`).then((r) => r.ok).catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('servidor local não subiu na porta 8880');
});
test.afterAll(() => { if (servidor) servidor.kill(); });

/** Intercepta a página de teste e o Supabase. Devolve o registro das requisições. */
async function preparar(ctx, { storageStatus = 200 } = {}) {
  const reg = { ordem: [], arquivos: new Set(), lacres: [] };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await ctx.route(PAGINA, (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: HTML }));
  await ctx.route(`${SB}/**`, async (r) => {
    const req = r.request(), url = new URL(req.url());
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (url.pathname.startsWith('/storage/v1/object/nexo-anexos/')) {
      const caminho = decodeURIComponent(url.pathname.slice('/storage/v1/object/nexo-anexos/'.length));
      if (storageStatus !== 200) return r.fulfill({ status: storageStatus, headers: cors, contentType: 'application/json', body: JSON.stringify({ statusCode: String(storageStatus), error: 'Unauthorized', message: 'new row violates row-level security policy' }) });
      reg.ordem.push(`arquivo:${caminho}`); reg.arquivos.add(caminho);
      return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ Key: `nexo-anexos/${caminho}`, Id: caminho }) });
    }
    if (url.pathname === '/functions/v1/hersa-lacre') {
      const body = req.postDataJSON();
      const falta = body.anexos.filter((a) => !reg.arquivos.has(a.caminho));
      reg.ordem.push(`lacre:${body.ref}`); reg.lacres.push(body);
      if (falta.length) return r.fulfill({ status: 422, headers: cors, contentType: 'application/json', body: JSON.stringify({ erro: `anexo ausente: ${falta[0].caminho}` }) });
      return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ id: reg.lacres.length, versao: 1, recebido: new Date().toISOString(), cadeia: 'c'.repeat(64), assinatura: 'x', chave_id: 'teste' }) });
    }
    return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '[]' });
  });
  return reg;
}
async function abrir(ctx) {
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto(PAGINA);
  await page.waitForFunction(() => window.__pronto === true);
  return page;
}
/** No navegador: guarda n voos com trajeto e enfileira o lacre que cita todos. */
const voosELacre = (page, n, ref = 'ap1') => page.evaluate(async ({ n, ref }) => {
  const anexos = [];
  for (let i = 0; i < n; i++) {
    const linha = Array.from({ length: 700 }, (_, k) => [-15.6 + k * 1e-5 + i * 1e-3, -56.1 + (k % 40) * 1e-5]);
    const t = await window.hersaFila.guardarTrajeto(`${ref}-voo${i}`, linha);
    anexos.push({ caminho: t.caminho, sha256: t.sha256 });
  }
  await window.hersaFila.enfileirar({ tipo: 'lacre', dados: { tipo: 'aplicacao', ref, retrato: { ref }, hashAparelho: 'a'.repeat(64), anexos, lacradoAparelho: new Date().toISOString() } });
  return (await window.hersaFila.pendentes()).length;
}, { n, ref });
const faixa = (page) => page.locator('.hersa-faixa-sinal');

test('rede cortada: 20 voos e o lacre esperam; ao religar sobem sozinhos, arquivos antes do lacre', async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const reg = await preparar(ctx);
  const page = await abrir(ctx);
  await ctx.setOffline(true);
  expect(await voosELacre(page, 20)).toBe(21);
  await expect(faixa(page)).toBeVisible();
  await expect(faixa(page)).toHaveText('Sem sinal. 20 voos e 1 lacre esperando para subir.');
  await page.waitForTimeout(1200); // dá tempo de o envio agendado tentar
  expect(reg.ordem).toHaveLength(0);

  await ctx.setOffline(false); // evento 'online' → envia sem ninguém tocar em nada
  await expect(faixa(page)).toBeHidden({ timeout: 20_000 });
  expect(reg.ordem).toHaveLength(21);
  expect(reg.ordem.slice(0, 20).every((x) => x.startsWith(`arquivo:${ESPACO}/hersa/trajetos/`))).toBe(true);
  expect(reg.ordem[20]).toBe('lacre:ap1');
  expect(reg.lacres[0].espaco).toBe(ESPACO);
  expect(await page.evaluate(() => window.hersaFila.pendentes().then((p) => p.length))).toBe(0);
  await browser.close();
});

test('fechar o navegador no meio não perde item', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'hersa-offline-'));
  try {
    let ctx = await chromium.launchPersistentContext(pasta);
    let reg = await preparar(ctx);
    let page = await abrir(ctx);
    await ctx.setOffline(true);
    expect(await voosELacre(page, 5, 'ap2')).toBe(6);
    await ctx.close(); // fecha sem sinal, com tudo na fila

    ctx = await chromium.launchPersistentContext(pasta);
    reg = await preparar(ctx);
    page = await abrir(ctx);
    // ao abrir, a fila retoma sozinha (3 s depois de carregar)
    await expect.poll(() => reg.ordem.length, { timeout: 20_000 }).toBe(6);
    expect(reg.ordem.at(-1)).toBe('lacre:ap2');
    await expect(faixa(page)).toBeHidden();
    await ctx.close();
  } finally { try { rmSync(pasta, { recursive: true, force: true }); } catch { /* Windows: o Chromium ainda segura arquivos da pasta */ } }
});

test('plano vencido: a fila fica guardada e a faixa avisa', async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const reg = await preparar(ctx, { storageStatus: 403 });
  const page = await abrir(ctx);
  await voosELacre(page, 3, 'ap3');
  await page.evaluate(() => window.hersaFila.processar());
  await expect(faixa(page)).toHaveAttribute('data-nivel', 'permissao');
  await expect(faixa(page)).toContainText('plano da empresa não está ativo');
  expect(await page.evaluate(() => window.hersaFila.pendentes().then((p) => p.length))).toBe(4);
  expect(reg.lacres).toHaveLength(0);
  await browser.close();
});

test('trajeto de 10.000 pontos não passa pelo localStorage', async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await preparar(ctx);
  await ctx.addInitScript(() => {
    window.__gravacoes = [];
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { window.__gravacoes.push([k, String(v).length]); return orig.call(this, k, v); };
  });
  const page = await abrir(ctx);
  await ctx.setOffline(true);
  const r = await page.evaluate(async () => {
    const linha = Array.from({ length: 10_000 }, (_, k) => [-15.6 + k * 1e-6, -56.1 + (k % 90) * 1e-5]);
    const meta = await window.hersaFila.guardarTrajeto('grande', linha);
    const volta = await window.hersaFila.lerTrajeto('grande');
    return { meta, igual: JSON.stringify(volta) === JSON.stringify(linha), gravacoes: window.__gravacoes, tamanhoMeta: JSON.stringify(meta).length };
  });
  expect(r.igual).toBe(true);
  expect(r.meta.pontos).toBe(10_000);
  expect(r.tamanhoMeta).toBeLessThan(400);
  expect(r.gravacoes.filter(([, n]) => n > 2000)).toEqual([]);
  await browser.close();
});
