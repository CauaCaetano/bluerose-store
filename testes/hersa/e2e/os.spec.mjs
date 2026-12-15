// Hersa · OS em etapas, orçamento inteligente, pedidos e primeira OS (P5), no celular de 375 px e no computador.
//
// Como rodar (na raiz do repositório):
//   (o playwright.config.mjs sobe o servidor: node testes/hersa/servidor-estatico.mjs 8880)
//   npx -y -p @playwright/test playwright test testes/hersa/e2e/os.spec.mjs
import { test, expect } from '@playwright/test';

const BASE = (process.env.HERSA_URL || 'http://localhost:8880').replace(/\/$/, '');
const APP = `${BASE}/demos/sistemas/hersa/app.html`;
const CELULAR = { width: 375, height: 812 };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

function vigiar(page, erros) {
  page.on('console', (m) => { if (m.type() === 'error') erros.push(`console: ${m.text()} ${m.location().url || ''}`); });
  page.on('pageerror', (e) => erros.push(`exceção: ${e.message}`));
  page.on('response', (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) erros.push(`HTTP ${r.status()}: ${r.url()}`); });
}
async function preparar(context) {
  await context.route(/server\.arcgisonline\.com/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await context.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective}: ${e.blockedURI || e.sourceFile || 'embutido'}`));
  });
}
async function abrir(page, rota = 'hoje') {
  await page.goto(`${APP}#${rota}`);
  const nome = rota.split('/')[0];
  await page.waitForFunction((n) => document.body.dataset.tela === n && !document.querySelector('#tela .carregando'), nome);
}
async function ir(page, rota) {
  const nome = rota.split('/')[0];
  await page.evaluate((h) => { if (location.hash === '#' + h) window.hersaIr(h); else location.hash = h; }, rota);
  await page.waitForFunction((n) => document.body.dataset.tela === n && location.hash.slice(1).split('/')[0] === n, nome);
}
const dados = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('hersa-v1')));
async function semVazar(page, onde) {
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, `${onde}: página mais larga que a tela`).toBeLessThanOrEqual(1);
  await expect(page.locator('#tela'), onde).not.toContainText('Algo deu errado nesta tela');
}
const fim = async (page, erros) => { expect(await page.evaluate(() => window.__csp || []), 'recusas da CSP').toEqual([]); expect(erros, 'erros de console').toEqual([]); };

for (const [nome, viewport] of [['celular', CELULAR], ['computador', { width: 1280, height: 800 }]]) {
  test.describe(`lista e detalhe · ${nome}`, () => {
    test.use({ viewport, serviceWorkers: 'block', locale: 'pt-BR' });
    test('critério 5: as aplicações antigas aparecem dentro das OS do migrador, com faixa de etapas e histórico', async ({ page, context }) => {
      const erros = []; await preparar(context); vigiar(page, erros);
      await abrir(page, 'os');
      await semVazar(page, 'os');
      const d = await dados(page);
      expect(d.ordens.length).toBeGreaterThan(0);
      await expect(page.locator('.os-cartao')).toHaveCount(d.ordens.length);
      await expect(page.locator('.lateral a[data-nav="os"]')).toHaveCount(1);
      // abas por etapa
      const comAp = d.ordens.find((o) => o.aplicacaoIds.length);
      await page.locator(`.os-abas [data-aba="${comAp.etapa}"]`).click();
      await expect(page.locator('.os-col:visible')).toHaveCount(1);
      await expect(page.locator(`.os-col[data-etapa="${comAp.etapa}"] .os-cartao[href="#os/${comAp.id}"]`)).toBeVisible();
      // busca
      await page.locator('.os-abas [data-aba="todas"]').click();
      await page.locator('#os-busca').fill(comAp.num.toLowerCase());
      await expect(page.locator('.os-cartao:visible')).toHaveCount(1);
      await page.locator('#os-busca').fill('texto que nenhuma os tem');
      await expect(page.locator('#os-nada')).toBeVisible();
      await page.locator('#os-busca').fill('');
      // todas as OS com aplicação mostram cada aplicação antiga dentro do detalhe
      let vistas = 0;
      for (const o of d.ordens.filter((x) => x.aplicacaoIds.length)) {
        await ir(page, `os/${o.id}`);
        await expect(page.locator('.os-cab h1')).toContainText(o.num);
        await expect(page.locator('.os-faixa:not(.mini) .os-seg')).toHaveCount(8);
        await expect(page.locator('.os-aps li a[href^="#aplicacao/"], .os-aps li a[href^="#piloto/"]')).toHaveCount(o.aplicacaoIds.length);
        for (const id of o.aplicacaoIds) await expect(page.locator(`.os-aps a[href$="/${id}"]`)).toHaveCount(1);
        await expect(page.locator('.os-hist li').first()).toContainText('migração');
        await semVazar(page, `os/${o.num}`);
        vistas += o.aplicacaoIds.length;
      }
      expect(vistas, 'toda aplicação antiga está em alguma OS').toBe(d.aplicacoes.length);
      // do detalhe abre o relatório da aplicação antiga
      const feita = d.aplicacoes.find((a) => a.status === 'concluida');
      await ir(page, `os/${feita.ordemId}`);
      await page.locator(`.os-aps a[href="#aplicacao/${feita.id}"]`).click();
      await page.waitForFunction(() => document.body.dataset.tela === 'aplicacao');
      await semVazar(page, 'aplicacao');
      await fim(page, erros);
    });
  });
}

test.describe('celular (375 px)', () => {
  test.use({ viewport: CELULAR, serviceWorkers: 'block', locale: 'pt-BR', hasTouch: true });

  test('critério 2: preço abaixo do custo mostra aviso vermelho e o preço mínimo; critério 1: histórico com quem e quando', async ({ page, context }) => {
    const erros = []; await preparar(context); vigiar(page, erros);
    await abrir(page, 'orcamento');
    // a demonstração vem com custos de EXEMPLO; aqui o caso é a empresa que ainda não informou custo nenhum
    await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('hersa-v1')); Object.keys(d.cfg.custos).forEach((k) => { d.cfg.custos[k] = null; }); d.drones.forEach((x) => { ['valorCompra', 'valorResidual', 'vidaUtil', 'custoCiclo', 'haPorCiclo'].forEach((k) => { x[k] = null; }); }); delete d.cfg.exemplo; localStorage.setItem('hersa-v1', JSON.stringify(d)); });
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.tela === 'orcamento' && !document.querySelector('#tela .carregando'));
    await semVazar(page, 'orcamento');
    const f = page.locator('#f-orc2');
    // sem custo: nada inventado
    await expect(page.locator('#orc2-origem')).toContainText('Falta informar custo');
    await expect(page.locator('#orc2-resumo')).toContainText('Falta informar custo');
    await expect(page.locator('[data-abaixo]')).toHaveCount(0);
    await f.locator('[name=cliente]').fill('Sítio Boa Vista <b>');
    await f.locator('[name=tel]').fill('(64) 99999-1234');
    await f.locator('[name=areaHa]').fill('30');
    await f.locator('[name=custoHa]').fill('67,12'); // valor do exemplo DC-A1
    await f.locator('[name=precoHa]').fill('60');
    const aviso = page.locator('#orc2-resumo [data-abaixo]');
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText('Preço abaixo do custo');
    await expect(aviso.locator('[data-minimo]')).toHaveText(/R\$\s67,12\/ha/);
    await expect(aviso).toContainText(/perde R\$\s213,60/);
    const cor = await aviso.evaluate((el) => getComputedStyle(el).backgroundColor);
    const [r, g, b] = cor.match(/\d+/g).map(Number);
    expect(r > 150 && g < 90 && b < 90, `fundo vermelho (${cor})`).toBe(true);
    // subir o preço tira o aviso
    await f.locator('[name=precoHa]').fill('70');
    await expect(page.locator('[data-abaixo]')).toHaveCount(0);
    await expect(page.locator('#orc2-resumo [data-minimo]')).toHaveText(/R\$\s67,12\/ha/);
    // margem: o preço com margem aparece e entra com um toque
    await f.locator('[name=margemPct]').fill('20');
    await expect(page.locator('#orc2-resumo [data-sugerido]')).toHaveText(/R\$\s83,90\/ha/);
    await page.locator('[data-orc2-sug]').click();
    await expect(f.locator('[name=precoHa]')).toHaveValue('83,9');
    // volta para o preço ruim e salva: o aviso continua na OS
    await f.locator('[name=precoHa]').fill('60');
    await semVazar(page, 'orcamento preenchido');
    await f.locator('button[value=salvar]').click();
    await page.waitForFunction(() => document.body.dataset.tela === 'os' && location.hash.startsWith('#os/'));
    await expect(page.locator('.os-det .os-vermelho')).toContainText(/Preço mínimo: R\$\s67,12\/ha/);
    await expect(page.locator('.os-cab h1')).toContainText('Sítio Boa Vista <b>'); // texto do produtor aparece como texto
    expect(await page.locator('.os-cab h1 b').count()).toBe(0);
    await expect(page.locator('.os-onde .os-chip')).toHaveText('Orçamento');
    // critério 1 na tela: cada transição com quem e quando, no fuso
    const linhas = page.locator('.os-hist li');
    await expect(linhas).toHaveCount(1);
    await expect(linhas.first()).toContainText(/demonstração · \d{2}\/\d{2}\/\d{4} \d{2}:\d{2} \(horário de /);
    await page.locator('[data-os-prox="contrato"]').click();
    await expect(page.locator('.os-onde .os-chip')).toHaveText('Contrato');
    await expect(linhas).toHaveCount(2);
    await expect(linhas.first()).toContainText('Contrato');
    // voltar etapa pede motivo e o motivo fica no histórico
    await page.locator('[data-os-voltar]').click();
    await page.locator('#f-os-mot textarea').fill('cliente pediu para rever o preço');
    await page.locator('#f-os-mot button.bt-laranja').click();
    await expect(page.locator('.os-onde .os-chip')).toHaveText('Orçamento');
    await expect(linhas).toHaveCount(3);
    await expect(linhas.first()).toContainText('cliente pediu para rever o preço');
    const d = await dados(page), o = d.ordens.find((x) => x.contato && x.contato.nome === 'Sítio Boa Vista <b>');
    expect(o.etapas.map((h) => h.etapa)).toEqual(['orcamento', 'contrato', 'orcamento']);
    for (const h of o.etapas) { expect(h.por).toBe('demonstração'); expect(h.em).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/); expect(h.local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/); expect(h.fuso).toMatch(/^America\//); }
    expect(o.orcamento.precoMinimo).toBe(67.12);
    await semVazar(page, 'os detalhe');
    await fim(page, erros);
  });

  test('critério 3: pedido simulado na fila de respostas vira OS "pedido" uma única vez', async ({ page, context }) => {
    const erros = []; await preparar(context); vigiar(page, erros);
    await abrir(page, 'os');
    const antes = (await dados(page)).ordens.length;
    // a resposta do portal (linha de nexo_link_respostas) chega como recibo no armazém do aparelho
    const guardar = () => page.evaluate(async () => {
      const resposta = { id: 9001, token: 'tokenDeTeste0123456789', acao: 'pedido', criado: '2026-12-10T13:00:00.000Z',
        dados: { nome: 'Dona Marta <script>', tel: '(66) 98888-1111', municipio: 'Sinop', uf: 'MT', cultura: 'Milho', area: '210', alvo: 'cigarrinha', data: '2026-12-22' } };
      await window.hersaArmazem.guardar('recibos', { id: 'resposta:9001', tipo: 'pedido', resposta });
    });
    await guardar();
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.tela === 'os' && !document.querySelector('#tela .carregando'));
    await expect.poll(async () => (await dados(page)).ordens.filter((o) => o.pedido && o.pedido.respostaId === 9001).length).toBe(1);
    await expect(page.locator('.os-cartao[href="#os/os-ped-9001"]')).toHaveCount(1);
    // a mesma resposta de novo (recibo reentregue): continua uma só
    await guardar();
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.tela === 'os' && !document.querySelector('#tela .carregando'));
    await expect.poll(() => page.evaluate(async () => (await window.hersaArmazem.listar('recibos')).length)).toBe(0);
    const d = await dados(page);
    expect(d.ordens.filter((o) => o.pedido && o.pedido.respostaId === 9001).length).toBe(1);
    expect(d.ordens.length).toBe(antes + 1);
    const o = d.ordens.find((x) => x.id === 'os-ped-9001');
    expect(o.etapa).toBe('pedido'); expect(o.etapas.length).toBe(1); expect(o.etapas[0].por).toBe('produtor (link de pedido)');
    // o pedido aparece como texto na tela e o próximo passo é orçar com a área do pedido
    await ir(page, 'os/os-ped-9001');
    await expect(page.locator('.os-cab h1')).toContainText('Dona Marta <script>');
    await expect(page.locator('.os-dados').first()).toContainText('cigarrinha');
    await page.locator('a.os-prox').click();
    await page.waitForFunction(() => document.body.dataset.tela === 'orcamento');
    await expect(page.locator('#f-orc2 [name=areaHa]')).toHaveValue('210');
    await semVazar(page, 'orcamento do pedido');
    // pedido de exemplo da demonstração: um toque, uma OS
    await ir(page, 'os');
    await page.locator('[data-os-link]').click();
    await page.locator('[data-os-exemplo]').click();
    await expect.poll(async () => (await dados(page)).ordens.length).toBe(antes + 2);
    await fim(page, erros);
  });

  test('critério 4: primeira OS em no máximo 12 interações, e o resto do app continua abrindo', async ({ page, context }) => {
    const erros = []; await preparar(context); vigiar(page, erros);
    // empresa em branco (como uma conta nova), uma vez só
    await context.addInitScript(() => {
      if (sessionStorage.getItem('__vazio')) return;
      sessionStorage.setItem('__vazio', '1');
      localStorage.setItem('hersa-v1', JSON.stringify({ v: 2, comecouVazia: true, empresa: { nome: 'Minha empresa de aplicação' }, talhoes: [], aplicacoes: [] }));
    });
    await abrir(page, 'os');
    await expect(page.locator('.os-vazio')).toContainText('Nenhuma OS ainda');
    let toques = 0;
    const tocar = async (l) => { toques++; await l.click(); };
    const escrever = async (l, v) => { toques++; await l.fill(v); };
    await tocar(page.locator('.os-vazio a[href="#comecar"]'));
    await page.waitForFunction(() => document.body.dataset.tela === 'comecar');
    await semVazar(page, 'comecar');
    const f = page.locator('#f-cm');
    await escrever(f.locator('[name=empresa]'), 'Voa Baixo Drones');
    await escrever(f.locator('[name=cliente]'), 'Fazenda Santa Luzia');
    await escrever(f.locator('[name=tel]'), '(65) 99999-0000');
    await escrever(f.locator('[name=municipio]'), 'Sorriso');
    toques++; await f.locator('[name=uf]').selectOption('MT');
    await expect(page.locator('#cm-fuso')).toContainText('horário de Cuiabá');
    await escrever(f.locator('[name=areaHa]'), '120');
    // data (amanhã) e preço (o da empresa) já vêm preenchidos
    await tocar(f.locator('button.cm-criar'));
    await page.waitForFunction(() => document.body.dataset.tela === 'os' && location.hash.startsWith('#os/'));
    expect(toques, 'interações até a primeira OS').toBeLessThanOrEqual(12);
    await expect(page.locator('.os-onde .os-chip')).toHaveText('Agendada');
    await expect(page.locator('.os-cab h1')).toContainText('Fazenda Santa Luzia');
    // receita, piloto e drone viram travas explicadas (motor de regras), não bloqueio do cadastro
    await expect(page.locator('[data-os-regras] .rg-item').first()).toBeVisible();
    await expect(page.locator('[data-os-regras]')).toContainText('Sem receita agronômica');
    await expect(page.locator('[data-os-regras]')).toContainText('Como resolver');
    await expect(page.locator('.os-hist li').first()).toContainText('horário de Cuiabá');
    await semVazar(page, 'primeira os');
    const d = await dados(page);
    expect(d.empresa.nome).toBe('Voa Baixo Drones');
    expect([d.clientes.length, d.fazendas.length, d.talhoes.length, d.ordens.length, d.aplicacoes.length]).toEqual([1, 1, 1, 1, 1]);
    expect(d.fazendas[0].fuso).toBe('America/Cuiaba');
    expect(d.ordens[0].etapa).toBe('agendada');
    expect(d.ordens[0].orcamento.areaHa).toBe(120);
    // botões de toque com pelo menos 44 px e o principal com 56 px
    const alturas = await page.evaluate(() => [...document.querySelectorAll('.os-det button, .os-det a.bt')].filter((el) => el.getClientRects().length).map((el) => [el.textContent.trim().slice(0, 20), Math.round(el.getBoundingClientRect().height)]));
    expect(alturas.filter((x) => x[1] < 44), 'toque menor que 44 px').toEqual([]);
    expect(Math.round(await page.locator('.os-prox').first().evaluate((el) => el.getBoundingClientRect().height))).toBeGreaterThanOrEqual(56);
    // ir a campo trava com explicação; liberar com justificativa fica registrado
    await page.locator('[data-os-prox="campo"]').click();
    await expect(page.locator('#toast')).toContainText('Antes de ir a campo');
    await expect(page.locator('.os-onde .os-chip')).toHaveText('Agendada');
    // o cadastro mínimo não quebra as outras telas
    const porRota = {};
    for (const rota of ['hoje', 'agenda', 'aplicacoes', 'fazendas', `fazenda/${d.fazendas[0].id}`, 'piloto', `piloto/${d.aplicacoes[0].id}`, `aplicacao/${d.aplicacoes[0].id}`, 'contratos', 'financeiro', 'resultado', 'frota', 'equipe', 'documentos', 'receitas', 'mapa', 'config', 'os']) {
      const n = erros.length;
      await ir(page, rota); await page.waitForTimeout(250); await semVazar(page, rota);
      if (erros.length > n) porRota[rota.split('/')[0]] = erros.splice(n);
    }
    expect(porRota, 'telas que quebram com o talhão só com a área (sem desenho)').toEqual({});
    await fim(page, erros);
  });

  // talhaoNoMapa (mapa.js) pula talhão com menos de 3 pontos: a fazenda abre mesmo sem desenho
  test('a tela da fazenda abre com talhão só com a área (sem desenho)', async ({ page, context }) => {
    const erros = []; await preparar(context); vigiar(page, erros);
    await abrir(page, 'comecar');
    const f = page.locator('#f-cm');
    await f.locator('[name=cliente]').fill('Sem desenho'); await f.locator('[name=municipio]').fill('Catalão'); await f.locator('[name=uf]').selectOption('GO'); await f.locator('[name=areaHa]').fill('40');
    await f.locator('button.cm-criar').click();
    await page.waitForFunction(() => location.hash.startsWith('#os/'));
    const d = await dados(page);
    const faz = d.fazendas[d.fazendas.length - 1];
    await ir(page, `fazenda/${faz.id}`); await page.waitForTimeout(300);
    await semVazar(page, 'fazenda sem desenho');
    await fim(page, erros);
  });

  test('da OS agendada até recebida: escala, campo, faturar e receber, tudo no histórico', async ({ page, context }) => {
    const erros = []; await preparar(context); vigiar(page, erros);
    await abrir(page, 'comecar');
    const f = page.locator('#f-cm');
    await f.locator('[name=cliente]').fill('Produtor do fluxo');
    await f.locator('[name=municipio]').fill('Catalão');
    await f.locator('[name=uf]').selectOption('GO');
    await f.locator('[name=areaHa]').fill('40');
    await f.locator('button.cm-criar').click();
    await page.waitForFunction(() => location.hash.startsWith('#os/'));
    const id = await page.evaluate(() => location.hash.slice(4));
    // escala piloto e drone pela OS (regra de frota.js) e marca o produto separado
    await page.locator('[data-os-escalar]').click();
    await page.locator('#f-os-esc [name=pilotoId]').selectOption({ index: 1 });
    await page.locator('#f-os-esc [name=droneId]').selectOption({ index: 1 });
    await page.locator('#f-os-esc [name=separado]').check();
    await page.locator('#f-os-esc button.bt-laranja').click();
    await expect(page.locator('[data-os-regras]')).toContainText('Sem receita agronômica');
    await expect(page.locator('.os-escala')).toContainText('produto separado');
    // o talhão encerrado no campo conclui a OS sozinha (aqui o encerramento é simulado nos dados)
    await page.evaluate((osId) => { const d = window.veltriaDados(), o = d.ordens.find((x) => x.id === osId); d.aplicacoes.filter((a) => a.ordemId === o.id).forEach((a) => { a.status = 'concluida'; a.fim = '09:00'; a.areaHa = 40; a.lacre = { v: 3, hash: 'x'.repeat(64) }; }); localStorage.setItem('hersa-v1', JSON.stringify(d)); }, id);
    await ir(page, `os/${id}`);
    await expect(page.locator('.os-onde .os-chip')).toHaveText('Concluída');
    await page.locator('[data-os-prox="faturada"]').click();
    await page.locator('#f-os-ft [name=numero]').fill('NF 55');
    await page.locator('#f-os-ft button.bt-laranja').click();
    await expect(page.locator('.os-onde .os-chip')).toHaveText('Faturada');
    await page.locator('[data-os-prox="recebida"]').click();
    await page.locator('#f-os-rc button.bt-laranja').click();
    await expect(page.locator('.os-onde .os-chip')).toHaveText('Recebida');
    await expect(page.locator('.os-fim')).toBeVisible();
    const o = (await dados(page)).ordens.find((x) => x.id === id);
    expect(o.etapas.map((h) => h.etapa)).toEqual(['contrato', 'agendada', 'campo', 'concluida', 'faturada', 'recebida']);
    expect(o.etapas.every((h) => h.por && h.em && h.local && h.fuso)).toBe(true);
    expect(o.fiscal.numero).toBe('NF 55'); expect(o.cobranca.parcelas[0].pagoEm).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await expect(page.locator('.os-hist li')).toHaveCount(6);
    await semVazar(page, 'os recebida');
    await fim(page, erros);
  });
});
