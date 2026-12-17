// Hersa · modo piloto renovado (P14), no celular de 375 px e com a rede desligada.
// Critérios: (1) jornada inteira offline: conferência → travas → calda → vento → voos → encerrar → lacre local;
// (2) botões ≥ 56 px e letra ≥ 20 px (estilo computado, em cada passo e nas janelas); (3) trava mostra o motivo e
// "Liberar com justificativa"; (4) encerrar sem sinal mostra "Lacrado no aparelho, aguardando servidor".
//
// Rodar na raiz: npx playwright test testes/hersa/e2e/piloto.spec.mjs
import { test, expect } from '@playwright/test';

const BASE = (process.env.HERSA_URL || 'http://localhost:8880').replace(/\/$/, '');
const APP = `${BASE}/demos/sistemas/hersa/app.html`;
const FORA = /server\.arcgisonline\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/;

const dados = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('hersa-v1')));
const ap = async (page, id) => (await dados(page)).aplicacoes.find((a) => a.id === id);
const passo = (page, nome) => expect(page.locator('#tela .pm')).toHaveAttribute('data-passo', nome);

// letra e toque medidos no navegador: tela do piloto e, se houver, a janela aberta
async function medidas(page, onde) {
  await page.waitForTimeout(350); // o clima e as travas entram logo depois da tela
  const m = await page.evaluate(() => {
    const px = (el, p) => parseFloat(getComputedStyle(el)[p]);
    const visivel = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const raizes = [document.querySelector('#tela .mp'), document.querySelector('#camada:not([hidden]) .janela')].filter(Boolean);
    const quem = (el) => `${el.tagName.toLowerCase()}.${String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).replace(/\s+/g, '.')}:${(el.textContent || '').trim().slice(0, 24)}`;
    const letras = [], toques = [];
    for (const r of raizes) {
      for (const el of r.querySelectorAll('*')) {
        if (!visivel(el) || el.closest('.leaflet-container') || el.tagName === 'OPTION') continue;
        if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && px(el, 'fontSize') < 19.5) letras.push(`${quem(el)} ${px(el, 'fontSize')}px`);
        if (el.matches('button, a[href], input, select, textarea') && el.getBoundingClientRect().height < 55.5) toques.push(`${quem(el)} ${Math.round(el.getBoundingClientRect().height)}px`);
      }
    }
    return { letras, toques, sobra: document.documentElement.scrollWidth - document.documentElement.clientWidth, principais: document.querySelectorAll('#tela .mp .pm-principal:not([hidden])').length };
  });
  expect(m.letras, `${onde}: letra menor que 20 px`).toEqual([]);
  expect(m.toques, `${onde}: toque menor que 56 px`).toEqual([]);
  expect(m.sobra, `${onde}: página mais larga que a tela`).toBeLessThanOrEqual(1);
  expect(m.principais, `${onde}: uma ação principal por tela`).toBeLessThanOrEqual(1);
  await expect(page.locator('#tela'), onde).not.toContainText('Algo deu errado nesta tela');
}
// contraste do texto contra o fundo (WCAG), para o sol
async function contraste(page, seletor) {
  return page.locator(seletor).first().evaluate((el) => {
    const rgb = (c) => c.match(/[\d.]+/g).map(Number);
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    let fundo = null;
    for (let x = el; x && !fundo; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length < 4 || c[3] > 0.5) fundo = c; }
    const a = lum(rgb(getComputedStyle(el).color)), b = lum(fundo || [255, 255, 255]);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

test.describe('modo piloto · jornada no campo sem sinal (375 px)', () => {
  test('conferência → travas → calda → vento → voos → pausa → desfazer → encerrar → lacre no aparelho', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: 'allow', locale: 'pt-BR', hasTouch: true });
    await context.addInitScript(() => {
      window.__csp = []; window.__persistencia = 0;
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective}: ${e.blockedURI || e.sourceFile || 'embutido'}`));
      // conta as chamadas de window.hersaFila.pedirPersistencia sem depender da resposta do navegador
      let fila; Object.defineProperty(window, 'hersaFila', { configurable: true, get: () => fila, set: (v) => { const orig = v.pedirPersistencia; v.pedirPersistencia = (...a) => { window.__persistencia++; return orig && orig(...a); }; fila = v; } });
    });
    const page = await context.newPage(); const erros = [];
    // a única visita com rede: o sw.js guarda o app no aparelho
    await page.goto(`${APP}#hoje`);
    await page.waitForFunction(() => document.body.dataset.tela === 'hoje' && !document.querySelector('#tela .carregando'));
    await page.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true })); });
    await context.setOffline(true);
    page.on('console', (m) => { if (m.type() === 'error' && !FORA.test(m.location().url || '')) erros.push(`console: ${m.text()} ${m.location().url || ''}`); });
    page.on('pageerror', (e) => erros.push(`exceção: ${e.message}`));
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.tela === 'hoje' && !document.querySelector('#tela .carregando'));
    expect(await page.evaluate(() => fetch('../../../CNAME?sem-sinal=' + Date.now()).then(() => 'veio', () => 'não veio'))).toBe('não veio');
    erros.length = 0;

    // ---- OS do dia
    await page.evaluate(() => { location.hash = 'piloto'; });
    await passo(page, 'lista');
    expect(await page.evaluate(() => document.body.dataset.modo)).toBe('piloto');
    await expect(page.locator('#tela .aviso-a').first()).toContainText('Sem internet');
    expect(await page.evaluate(() => window.__persistencia), 'pedirPersistencia ao entrar').toBeGreaterThanOrEqual(1);
    await medidas(page, 'OS do dia');
    const id = 'a3'; // exemplo da demonstração: agendada para amanhã, ainda sem voo
    await page.locator(`[data-abrir="${id}"]`).click();

    // ---- conferência: sem marcar os itens não segue
    await passo(page, 'check');
    await expect(page.locator('.pm-prog p')).toContainText('Passo 1 de 6');
    await expect(page.locator('[data-seguir="regras"]')).toBeDisabled();
    await medidas(page, 'conferência');
    for (const m of await page.locator('[data-marca]').all()) await m.click();
    expect(Object.keys((await ap(page, id)).checklist)).toHaveLength(3);
    await page.locator('[data-seguir="regras"]').click();

    // ---- travas (regras.js): o que houver de liberável na demonstração é liberado com justificativa
    await passo(page, 'regras');
    await expect(page.locator('#pl-regras .rg-item').first()).toBeVisible();
    await medidas(page, 'travas');
    for (let i = 0; i < 6 && await page.locator('#pl-regras [data-liberar]').count(); i++) {
      await page.locator('#pl-regras [data-liberar]').first().click();
      await page.locator('#f-lib textarea').fill('conferido no talhão com o responsável técnico');
      await page.locator('#f-lib [name=por]').fill('Rafael Souza (piloto)');
      await page.locator('#f-lib button.bt-laranja').click();
      await expect(page.locator('#camada')).toBeHidden();
    }
    await expect(page.locator('[data-seguir="calda"]')).toBeEnabled();
    await page.locator('[data-seguir="calda"]').click();

    // ---- calda por tanque (calda.js)
    await passo(page, 'calda');
    await expect(page.locator('#pl-calda .mp-num').first()).toHaveText(/^\d+$/);
    await expect(page.locator('#pl-calda .rc-mistura li').first()).toContainText('Água');
    await expect(page.locator(`a[href="#calda/${id}"]`)).toBeVisible();
    await medidas(page, 'calda');
    await page.locator('[data-seguir="vento"]').click();

    // ---- vento: medição do anemômetro acima do limite vira trava com motivo e liberação (critério 3)
    await passo(page, 'vento');
    await expect(page.locator('#pl-fonte')).not.toContainText('Medido em campo'); // o exemplo/previsão nunca aparece como medição
    await medidas(page, 'vento, antes de medir');
    const med = page.locator('#f-med');
    await med.locator('[name=vento]').fill('25'); await med.locator('[name=rajada]').fill('28');
    await med.locator('[name=temp]').fill('26'); await med.locator('[name=ur]').fill('65');
    await med.locator('[name=dir]').selectOption('90'); await med.locator('[name=aparelho]').fill('Kestrel de teste');
    // a tela redesenha quando o sinal muda: o que foi digitado continua lá
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(med.locator('[name=vento]')).toHaveValue('25');
    await med.locator('button').click();
    await expect(page.locator('#pl-fonte .mp-selo-medido')).toHaveText('Medido em campo');
    await expect(page.locator('#pl-sinal')).toContainText('NÃO VOE AGORA');
    const trava = page.locator('#pl-regras [data-regra="vento-alto"]');
    await expect(trava).toContainText('Vento de 25,0 km/h');
    await expect(trava).toContainText('(anemômetro)');
    await expect(trava).toContainText('Por quê:');
    await expect(trava).toContainText('Como resolver:');
    await expect(page.locator('[data-seguir="voos"]')).toBeDisabled();
    await expect(page.locator('[data-pe-trava]')).toBeVisible();
    await medidas(page, 'vento com trava');
    expect(await contraste(page, '#pl-regras [data-regra="vento-alto"] .rg-tit'), 'contraste da trava').toBeGreaterThanOrEqual(4.5);
    expect(await contraste(page, '.pm .mp-cartao .mp-campo'), 'contraste do texto').toBeGreaterThanOrEqual(7);
    await trava.locator('[data-liberar]').click();
    await expect(page.locator('#camada .janela h2')).toHaveText('Liberar com justificativa');
    await medidas(page, 'janela de liberar');
    await page.locator('#f-lib textarea').fill('curta'); await page.locator('#f-lib [name=por]').fill('Rafael Souza (piloto)');
    await page.locator('#f-lib button.bt-laranja').click();
    await expect(page.locator('#camada')).toBeVisible(); // justificativa curta não libera
    await page.locator('#f-lib textarea').fill('rajada isolada; o RT acompanhou a faixa de teste no talhão');
    await page.locator('#f-lib button.bt-laranja').click();
    await expect(page.locator('#camada')).toBeHidden();
    await expect(page.locator('#pl-regras [data-regra="vento-alto"]')).toContainText('Liberado por Rafael Souza (piloto)');
    let a = await ap(page, id);
    expect(a.liberacoes.some((l) => l.regra === 'vento-alto' && /RT acompanhou/.test(l.motivo))).toBe(true);
    expect(a.clima.at(-1)).toMatchObject({ origem: 'medicao', vento: 25, aparelho: 'Kestrel de teste' });
    await page.locator('[data-seguir="voos"]').click();

    // ---- voos: anotar, desfazer o último, "Trajeto do drone" leva para #importar/<id>
    await passo(page, 'voos');
    await expect(page.locator('[data-seguir="voo"]')).toBeEnabled();
    await expect(page.locator('[data-seguir="encerrar"]')).toBeDisabled();
    await medidas(page, 'voos');
    const voar = async (calda, area) => {
      await page.locator('[data-seguir="voo"]').click(); await passo(page, 'voo');
      await page.locator('#f-voo [name=calda]').fill(calda); await page.locator('#f-voo [name=area]').fill(area);
      await page.locator('#f-voo button').click(); await passo(page, 'voos');
    };
    await page.locator('[data-seguir="voo"]').click(); await passo(page, 'voo');
    await medidas(page, 'registrar voo');
    await page.locator('[data-voltar]').click(); await passo(page, 'voos');
    await voar('300', '20');
    a = await ap(page, id);
    expect(a.status).toBe('andamento'); expect(a.voos).toHaveLength(1); expect(a.voos[0]).toMatchObject({ caldaL: 300, areaHa: 20, origem: 'manual' });
    await voar('999', '1');
    expect((await ap(page, id)).voos).toHaveLength(2);
    await expect(page.locator('[data-desfazer]')).toContainText('Desfazer: voo das');
    await page.locator('[data-desfazer]').click();
    await medidas(page, 'janela de desfazer');
    await page.locator('#j-ok').click();
    await expect(page.locator('.pm-voos').first().locator('li')).toHaveCount(1);
    a = await ap(page, id);
    expect(a.voos).toHaveLength(1); expect(a.voos[0].caldaL).toBe(300);
    await page.locator('[data-arquivo]').click();
    await page.waitForFunction((h) => location.hash === h && document.body.dataset.tela === 'importar', `#importar/${id}`);
    await page.evaluate((h) => { location.hash = h; }, `piloto/${id}`);
    await passo(page, 'voos');

    // ---- pausa por vento: a medição fora do limite oferece pausar; retomar fecha a pausa com a hora
    await page.locator('[data-seguir="vento"]').click(); await passo(page, 'vento');
    await expect(page.locator('[data-pausar-ja]')).toBeVisible(); // a medição de 25 km/h ainda vale
    await medidas(page, 'vento em campo');
    await page.locator('[data-pausar-ja]').click();
    await passo(page, 'voos');
    await expect(page.locator('.pm-pausada')).toContainText('Pausada desde');
    await expect(page.locator('.pm-pausada')).toContainText('vento de 25,0 km/h');
    await expect(page.locator('[data-seguir="voo"]')).toHaveCount(0);
    await medidas(page, 'voos em pausa');
    a = await ap(page, id);
    expect(a.status).toBe('pausada'); expect(a.pausas.at(-1).fim).toBe('');
    // retomar exige medição nova, feita depois do início da pausa
    await expect(page.locator('[data-retomar]')).toHaveCount(0);
    await page.locator('[data-seguir="vento"]').first().click(); await passo(page, 'vento');
    const med2 = page.locator('#f-med');
    await med2.locator('[name=vento]').fill('8'); await med2.locator('[name=temp]').fill('26'); await med2.locator('[name=ur]').fill('65');
    await med2.locator('button').click();
    await page.locator('[data-seguir="voos"]').first().click(); await passo(page, 'voos');
    await page.locator('[data-retomar]').click();
    await expect(page.locator('.pm-pausada')).toHaveCount(0);
    a = await ap(page, id);
    expect(a.status).toBe('andamento'); expect(a.pausas.at(-1).fim).toMatch(/^\d{2}:\d{2}$/);
    // pausa pelo botão: um toque no motivo
    await page.locator('[data-seguir="pausa"]').click(); await passo(page, 'pausa');
    await medidas(page, 'motivo da pausa');
    await page.locator('[data-motivo="chuva"]').click(); await passo(page, 'voos');
    expect((await ap(page, id)).pausas.at(-1)).toMatchObject({ motivo: 'chuva', fim: '' });
    await page.locator('[data-desfazer]').click(); await page.locator('#j-ok').click();
    await expect(page.locator('.pm-pausada')).toHaveCount(0);
    a = await ap(page, id);
    expect(a.status).toBe('andamento'); expect(a.pausas).toHaveLength(1);

    // ---- encerrar sem sinal: lacre no aparelho (critérios 1 e 4)
    await page.locator('[data-seguir="encerrar"]').click(); await passo(page, 'encerrar');
    await expect(page.locator('.pm-resumo')).toContainText('Liberações com justificativa');
    await medidas(page, 'encerrar');
    await page.locator('[data-lacrar]').click();
    // área aplicada abaixo de 80% do talhão: confirma antes de lacrar
    const conf = page.locator('#j-ok'); if (await conf.isVisible().catch(() => false)) await conf.click();
    await passo(page, 'fim');
    await expect(page.locator('.pm-lacre')).toContainText('Lacrado no aparelho, aguardando servidor');
    await expect(page.locator('.pm-lacre')).toContainText('Sem sinal');
    await expect(page.locator('.pm-lacre')).toHaveAttribute('data-lacre-estado', 'aguardando');
    await expect(page.locator('.pm-resumo code')).toHaveText(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    await medidas(page, 'lacre');
    a = await ap(page, id);
    expect(a.status).toBe('concluida'); expect(a.fim).toMatch(/^\d{2}:\d{2}$/);
    expect(a.lacre).toMatchObject({ v: 3, local: true, servidor: null }); expect(a.lacre.hash).toMatch(/^[0-9a-f]{64}$/);
    // o que foi feito no campo está dentro do retrato lacrado
    const p = a.lacre.retrato.proprios;
    expect(p.voos).toHaveLength(1);
    expect(p.liberacoes.some((l) => l.regra === 'vento-alto')).toBe(true);
    expect(p.clima.some((c) => c.origem === 'medicao' && c.vento === 25)).toBe(true);
    expect(p.pausas).toHaveLength(1);
    // recarregar sem sinal: continua lá, e o lacre confere
    await page.reload();
    await passo(page, 'fim');
    await expect(page.locator('.pm-lacre')).toContainText('Lacrado no aparelho, aguardando servidor');
    await expect(page.locator('[data-desfazer]')).toHaveCount(0);
    expect(await page.evaluate(() => window.__csp || []), 'recusas da CSP').toEqual([]);
    expect(erros, 'erros de console sem sinal').toEqual([]);
    await context.close();
  });
});
