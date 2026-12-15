// Hersa · portal do produtor sem conta (P13), no celular de 375 px: relatório com conferência do lacre, aceite,
// contestação (que vira OS filha no app), link revogado, formulário de pedido e aviso a vizinho.
//
// O banco de verdade não entra: app/config.js é trocado por um que aponta para o endereço que a CSP de /c/ aceita, e
// todo pedido a esse endereço é respondido aqui (nexo_portal_ler, nexo_portal_responder e a função hersa-portal).
// O "servidor" do teste assina o lacre com uma chave Ed25519 criada na hora, do mesmo jeito que a hersa-lacre.
//   npx playwright test testes/hersa/e2e/portal.spec.mjs
import { test, expect } from '@playwright/test';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { canon } from '../../../demos/sistemas/hersa/canon.js';

// O lado do app roda num Node à parte: o carregador do Playwright trata os .js do app como CommonJS e não aceita o
// ciclo os.js ⇄ custos.js. O código recebe `entrada` (JSON) e devolve o que deixar em `saida`.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
function noApp(codigo, entrada) {
  const pasta = fileURLToPath(new URL('../../../demos/sistemas/hersa/', import.meta.url));
  const prog = `const entrada = JSON.parse(process.env.ENTRADA); let saida = null;
    const R = await import('./reaplicacao.js'), OS = await import('./os.js'), { vazio } = await import('./modelo.js');
    ${codigo}
    process.stdout.write('\\n@@' + JSON.stringify(saida));`;
  const out = execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', prog], { cwd: pasta, env: { ...process.env, ENTRADA: JSON.stringify(entrada) }, encoding: 'utf8' });
  return JSON.parse(out.slice(out.lastIndexOf('\n@@') + 3));
}

const BASE = (process.env.HERSA_URL || 'http://localhost:8880').replace(/\/$/, '');
const NUVEM = 'https://yihnfzwtkqdfnwziutqa.supabase.co';
const TOKEN = 'tokenDoRelatorio_0123456789abcd';
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const CHAVES = { atual: 'teste-1', chaves: [{ chave_id: 'teste-1', alg: 'Ed25519', publica: publicKey.export({ format: 'jwk' }).x }] };

const POL = [[-12.5, -55.7], [-12.5, -55.69], [-12.51, -55.69], [-12.51, -55.7]];
const LINHA = [[-12.501, -55.699], [-12.509, -55.699], [-12.509, -55.697], [-12.501, -55.697], [-12.501, -55.695], [-12.509, -55.695]];
const RETRATO = { v: 3, tipo: 'aplicacao', ref: 'ap1',
  proprios: { id: 'ap1', ordemId: 'os1', fuso: 'America/Cuiaba', dia: '2026-12-14', ini: '07:00', fim: '09:30', areaHa: 118.4, produtoL: 59.2, produtoEstimado: false,
    voos: [{ id: 'v1', ini: '07:00', fim: '07:20', minutos: 20, caldaL: 40, areaHa: 4, pontos: LINHA.length, trajeto: sha(canon(LINHA)) }],
    clima: [{ emUTC: '2026-12-14T11:00:00.000Z', h: '07:00', origem: 'medicao', aparelho: 'Kestrel 3000', vento: 6, rajada: 9, dir: 90, temp: 24, ur: 70, dt: 3.1, chuva: false },
      { emUTC: '2026-12-14T12:00:00.000Z', h: '08:00', origem: 'previsao', aparelho: null, vento: 8, rajada: 14, dir: 100, temp: 26, ur: 64, dt: 4, chuva: false }],
    pausas: [], liberacoes: [], conferencias: [] },
  nomes: { empresa: 'Voa Baixo', cliente: 'Sítio Novo <img src=x onerror="window.__xss=1">', contrato: 'CT-001', fazenda: 'Fazenda Boa Vista', municipio: 'Sorriso', uf: 'MT', talhao: 'Talhão 3', poligono: sha(canon(POL)),
    receita: { numero: 'RA-0042', alvo: 'Ferrugem asiática', taxaLha: 10, itens: [{ produto: 'Fungicida de exemplo', dose: 0.5, unidade: 'L/ha' }] }, voos: [{ drone: 'DJI Agras T50', piloto: 'Rafael Lima' }] } };
function registro(retrato, extra = {}) {
  const l = { id: 1, espaco: '11111111-2222-3333-4444-555555555555', tipo: 'aplicacao', ref: retrato.ref, versao: 1, hash: sha(canon(retrato)), retrato, anexos: [], anterior: null, recebido: '2026-12-14T22:42:00.123Z', chave_id: 'teste-1', lacrado_aparelho: '2026-12-14T13:31:00.000Z', motivo: null, ...extra };
  l.cadeia = sha((l.anterior || '') + l.hash + l.recebido);
  l.assinatura = sign(null, Buffer.from(canon({ v: 3, espaco: l.espaco, tipo: l.tipo, ref: l.ref, versao: l.versao, hash: l.hash, anexos: sha(canon(l.anexos)), anterior: l.anterior, recebido: l.recebido, cadeia: l.cadeia, chave_id: l.chave_id }), 'utf8'), privateKey).toString('base64url');
  return l;
}
const emHoras = (h) => new Date(Date.now() + h * 3600e3).toISOString();
const relatorio = (mais = {}) => ({ tipo: 'hersarelatorio', app: 'hersa', empresa: 'Voa Baixo', dados: { v: 1, _empresa: { nome: 'Voa Baixo Aplicações', telefone: '(65) 99999-0000', cidade: 'Sorriso', uf: 'MT', regMapa: 'MT-00123', cor: '#1E4A2C' },
  os: { num: 'OS-012' }, fuso: 'America/Cuiaba', publicadoEm: emHoras(-2), contestacaoH: 48, prazo: emHoras(46), aplicacoes: ['ap1'], itens: [{ ref: 'ap1', retrato: RETRATO, mapa: { talhao: POL, voos: [LINHA], simplificado: false } }], arquivos: [], resposta: null, expira: emHoras(24 * 170), ...mais } });

// servidor de mentira: `ler` é o que nexo_portal_ler devolve; `lacres` o que a hersa-portal devolve; guarda as respostas
async function nuvem(context, { ler, lacres = [registro(RETRATO)], erroLacre = null }) {
  const respostas = [], cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
  await context.route('**/app/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.BR_OFICIAL = true; window.NEXO_NUVEM = { url: '${NUVEM}', chave: 'sb_publishable_teste' };` }));
  await context.route('**/hersa/lacre-chave.json', (r) => r.fulfill({ json: CHAVES }));
  await context.route(`${NUVEM}/**`, async (r) => {
    const req = r.request(), caminho = new URL(req.url()).pathname;
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const corpo = req.postDataJSON() || {};
    if (caminho.endsWith('/rpc/nexo_portal_ler')) return r.fulfill({ headers: cors, json: ler });
    if (caminho.endsWith('/rpc/nexo_portal_responder')) { respostas.push({ token: corpo.p_token, acao: corpo.p_acao, dados: corpo.p_dados }); return r.fulfill({ headers: cors, json: { ok: true } }); }
    if (caminho.endsWith('/functions/v1/hersa-portal')) return erroLacre ? r.fulfill({ status: erroLacre.status, headers: cors, json: { erro: erroLacre.erro } }) : r.fulfill({ headers: cors, json: { lacres } });
    return r.fulfill({ status: 404, headers: cors, json: {} });
  });
  await context.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective}: ${e.blockedURI || 'embutido'}`)); });
  return respostas;
}
function vigiar(page) {
  const erros = [];
  page.on('console', (m) => { if (m.type() === 'error') erros.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => erros.push(`exceção: ${e.message}`));
  page.on('response', (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) erros.push(`HTTP ${r.status()}: ${r.url()}`); });
  return erros;
}
const abrir = (page, token = TOKEN) => page.goto(`${BASE}/c/#${token}`);
async function limpo(page, erros) {
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, 'página mais larga que a tela').toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => window.__csp), 'recusas da CSP').toEqual([]);
  expect(await page.evaluate(() => window.__xss), 'texto de fora não pode virar código').toBeUndefined();
  expect(erros, 'erros de console').toEqual([]);
}

test.use({ viewport: { width: 375, height: 812 }, serviceWorkers: 'block', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });

test('critério 1: o relatório abre em 375 px sem conta, com mapa, clima rotulado, produto e lacre conferido', async ({ page, context }) => {
  const respostas = await nuvem(context, { ler: relatorio() }), erros = vigiar(page);
  await abrir(page);
  const selo = page.locator('[data-lacre="confere"]');
  await expect(selo).toContainText('Confere com o registro do servidor');
  await expect(selo).toContainText('Registrado no servidor em 14/12/2026 às 18:42 (horário de Cuiabá), versão 1.');
  await expect(selo).toContainText('Assinatura digital do servidor conferida neste aparelho (chave teste-1)');
  await expect(selo).toContainText('Encerrado no aparelho da empresa em 14/12/2026 às 09:31');
  await expect(page.locator('.hp-topo')).toContainText('Voa Baixo Aplicações');
  await expect(page.locator('h1')).toHaveText('Fazenda Boa Vista · Talhão 3');
  await expect(page.locator('.hp-doc')).toContainText('OS-012');
  // sem conta: nenhum campo de senha e nada de sessão guardada
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /auth|sb-/.test(k)))).toEqual([]);
  // mapa vetorial com o talhão e o trajeto, conferidos com o lacre
  await expect(page.locator('svg.hp-mapa .hp-mapa-talhao')).toHaveCount(1);
  await expect(page.locator('svg.hp-mapa .hp-mapa-voo')).toHaveCount(1);
  await expect(page.locator('.hp-item')).toContainText('Desenho do talhão igual ao que foi lacrado. Trajeto dos voos igual ao que foi lacrado.');
  // clima: cada leitura com a origem; previsão nunca aparece como medição
  await expect(page.locator('.hp-origem-medicao .hp-origem')).toHaveText('medição em campo (Kestrel 3000)');
  await expect(page.locator('.hp-origem-previsao .hp-origem')).toHaveText('previsão do modelo');
  await expect(page.locator('.hp-origem-previsao')).toContainText('Não é leitura de aparelho no campo.');
  expect((await page.locator('.hp').innerText()).toLowerCase()).not.toContain('medido');
  // produto e números no formato brasileiro, horário no fuso da fazenda
  const item = page.locator('.hp-item');
  for (const x of ['Fungicida de exemplo', '0,50 L/ha', '118,4 ha', '59,2 L', '07:00 às 09:30', 'horário de Cuiabá', 'RA-0042', 'Rafael Lima', 'DJI Agras T50']) await expect(item).toContainText(x);
  // o nome do cliente com HTML dentro aparece como texto
  await expect(item).toContainText('Sítio Novo <img src=x onerror="window.__xss=1">');
  await expect(page.locator('.hp img[src="x"]')).toHaveCount(0);
  // aceite e contestação à mão, com prazo, e botões grandes
  await expect(page.locator('[data-resposta="pendente"]')).toContainText('Você pode aceitar ou contestar até');
  expect(await page.locator('.hp-barra .hp-bt').first().evaluate((b) => b.getBoundingClientRect().height)).toBeGreaterThanOrEqual(48);
  await expect.poll(() => respostas.filter((x) => x.acao === 'abriu').length).toBe(1);
  await limpo(page, erros);
  await page.screenshot({ path: 'test-results/portal-relatorio-375.png', fullPage: true });
});

test('critério 2: retrato adulterado no link mostra "diferente do registro do servidor" e trava o aceite até ver a versão registrada', async ({ page, context }) => {
  const mexido = JSON.parse(JSON.stringify(RETRATO)); mexido.proprios.areaHa = 150;
  const d = relatorio(); d.dados.itens[0].retrato = mexido;
  await nuvem(context, { ler: d }); const erros = vigiar(page);
  await abrir(page);
  const selo = page.locator('[data-lacre="diferente"]');
  await expect(selo).toContainText('Diferente do registro do servidor (veja a versão 1)');
  await expect(page.locator('.hp-item')).toContainText('150,0 ha');
  await expect(page.locator('[data-acao="aceitar"]')).toBeDisabled();
  await expect(page.locator('[data-resposta="pendente"]')).toContainText('Não dá para aceitar um relatório que não confere');
  await expect(page.locator('[data-acao="contestar"]')).toBeEnabled();
  await selo.getByRole('button', { name: 'Ver a versão 1 registrada no servidor' }).click();
  await expect(page.locator('.hp-faixa-servidor')).toContainText('Você está vendo a versão 1, como está registrada no servidor.');
  await expect(page.locator('.hp-item')).toContainText('118,4 ha'); await expect(page.locator('.hp-item')).not.toContainText('150,0 ha');
  await expect(page.locator('[data-acao="aceitar"]')).toBeEnabled();
  await limpo(page, erros);
});

test('lacre ainda não registrado, registro com assinatura forjada e servidor fora do ar', async ({ page, context }) => {
  await nuvem(context, { ler: relatorio(), lacres: [] });
  await abrir(page);
  await expect(page.locator('[data-lacre="sem-registro"]')).toContainText('Ainda não registrado no servidor');
  await context.unrouteAll();
  const falso = registro(RETRATO); falso.assinatura = registro({ ...RETRATO, ref: 'outra' }).assinatura;
  await nuvem(context, { ler: relatorio(), lacres: [falso] });
  await page.reload();
  await expect(page.locator('[data-lacre="invalido"]')).toContainText('não passou na conferência');
  await expect(page.locator('[data-acao="aceitar"]')).toBeDisabled();
  await context.unrouteAll();
  await nuvem(context, { ler: relatorio(), erroLacre: { status: 500, erro: 'Falha no servidor.' } });
  await page.reload();
  await expect(page.locator('[data-lacre="indisponivel"]')).toContainText('Não deu para consultar o servidor agora');
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
});

test('critério 3: aceite vai para o servidor sem hora do aparelho; depois do prazo os botões somem e aparece a data em que venceu', async ({ page, context }) => {
  const respostas = await nuvem(context, { ler: relatorio() }), erros = vigiar(page);
  await abrir(page);
  await expect(page.locator('[data-lacre="confere"]')).toBeVisible();
  await page.locator('.hp-barra').getByRole('button', { name: 'Aceito' }).click();
  const form = page.locator('[data-form="aceite"]');
  await form.getByRole('button', { name: 'Confirmar aceite' }).click();
  await expect(form.locator('[data-erro="nome"]')).toHaveText('Escreva o seu nome completo.');
  await form.getByLabel('Seu nome completo').fill('João da Silva');
  await form.getByLabel('CPF ou CNPJ').fill('123');
  await form.getByRole('button', { name: 'Confirmar aceite' }).click();
  await expect(form.locator('[data-erro="doc"]')).toContainText('CPF tem 11 números');
  await form.getByLabel('CPF ou CNPJ').fill('123.456.789-09');
  await form.getByRole('button', { name: 'Confirmar aceite' }).click();
  await expect(page.locator('[data-resposta="aceito"]')).toContainText('Aceite enviado');
  await expect(page.locator('[data-resposta="aceito"]')).toContainText('A hora que vale é a do servidor');
  await expect(page.locator('.hp-barra')).toHaveCount(0);
  const a = respostas.find((x) => x.acao === 'aceite');
  expect(a.token).toBe(TOKEN);
  expect(a.dados).toEqual({ nome: 'João da Silva', doc: '12345678909', texto: '', ref: 'ap1', hash: sha(canon(RETRATO)), versao: 1, itens: [{ ref: 'ap1', hash: sha(canon(RETRATO)), versao: 1 }] });
  await limpo(page, erros);
  // recarregar não deixa responder de novo neste aparelho
  await page.reload();
  await expect(page.locator('[data-resposta="aceito"]')).toBeVisible(); await expect(page.locator('[data-acao="aceitar"]')).toHaveCount(0);

  // prazo vencido: nenhum botão de resposta, e a data em que venceu (no horário da fazenda)
  await context.unrouteAll(); await page.evaluate(() => localStorage.clear());
  await nuvem(context, { ler: relatorio({ publicadoEm: '2026-01-10T15:00:00.000Z', prazo: '2026-01-12T15:00:00.000Z' }) });
  await page.reload();
  await expect(page.locator('[data-resposta="vencido"]')).toContainText('venceu em 12/01/2026 às 11:00 (horário de Cuiabá)');
  await expect(page.locator('[data-acao="aceitar"], [data-acao="contestar"], .hp-barra, [data-form]')).toHaveCount(0);

  // quando a empresa sincroniza, o link passa a mostrar o aceite com a hora do servidor
  await context.unrouteAll();
  await nuvem(context, { ler: relatorio({ resposta: { tipo: 'aceite', em: '2026-12-15T13:12:40.000Z', nome: 'João da Silva' } }) });
  await page.reload();
  await expect(page.locator('[data-resposta="aceito"]')).toContainText('Aceito por João da Silva em 15/12/2026 às 09:12 (horário de Cuiabá).');
  await expect(page.locator('[data-resposta="aceito"]')).toContainText('Hora registrada pelo servidor.');
});

test('critério 4: a contestação enviada pelo portal vira OS filha de reaplicação no próximo sincronismo do app', async ({ page, context }) => {
  const respostas = await nuvem(context, { ler: relatorio() }), erros = vigiar(page);
  await abrir(page);
  await page.locator('[data-acao="contestar"]').click();
  const form = page.locator('[data-form="contestacao"]');
  await form.getByLabel('Seu nome completo').fill('João da Silva');
  await form.getByRole('button', { name: 'Enviar contestação' }).click();
  await expect(form.locator('[data-erro="motivo"]')).toHaveText('Escolha o motivo.');
  await expect(form.getByLabel('Quantas horas depois da aplicação choveu?')).toBeHidden();
  await form.getByText('Choveu logo depois da aplicação').click();
  await form.getByLabel('Quantas horas depois da aplicação choveu?').fill('2,5');
  await form.getByLabel('Conte o que aconteceu').fill('x'.repeat(1001));
  await expect(form.locator('.hp-conta.passou')).toHaveText('1001 de 1000');
  await form.getByRole('button', { name: 'Enviar contestação' }).click();
  await expect(form.locator('[data-erro="texto"]')).toContainText('1001 letras. O limite é 1000.');
  expect(respostas.some((x) => x.acao === 'contestacao')).toBe(false);
  await form.getByLabel('Conte o que aconteceu').fill('Choveu forte duas horas e meia depois do último voo.');
  await form.getByRole('button', { name: 'Enviar contestação' }).click();
  await expect(page.locator('[data-resposta="contestado"]')).toContainText('Contestação enviada');
  await limpo(page, erros);
  const enviada = respostas.find((x) => x.acao === 'contestacao');
  expect(enviada.dados).toMatchObject({ nome: 'João da Silva', motivo: 'chuva', horas: 2.5, ref: 'ap1' });

  // lado do app: a fila traz a linha de nexo_link_respostas (com o `criado` do servidor) e o reaplicacao.js aplica
  const { o, filha } = noApp(`
    const db = vazio('Voa Baixo');
    const { ordem: o } = OS.primeiraOS(db, { empresa: 'Voa Baixo', cliente: 'Sítio Novo', tel: '(65) 98888-0000', municipio: 'Sorriso', uf: 'MT', areaHa: 120, dia: '2026-12-14', precoHa: 95 }, { por: 'Bruna', agora: '2026-12-10T12:00:00.000Z' });
    o.etapa = 'concluida'; o.portal = entrada.portal;
    const ouv = {}, fila = { ao: (t, f) => { ouv[t] = f; }, publicarLink: async (x) => ({ token: x.token, url: '' }) };
    R.ligarPortal({ db: () => db, salvar: () => true, fila });
    ouv.contestacao(entrada.resposta);
    saida = { o, filha: db.ordens.find((x) => x.paiId === o.id) };`,
  { portal: { token: TOKEN, publicadoEm: emHoras(-2), contestacaoH: 48, prazo: emHoras(46) }, resposta: { id: 4321, token: enviada.token, acao: enviada.acao, dados: enviada.dados, criado: new Date().toISOString() } });
  expect(filha).toMatchObject({ id: 'os-rea-4321', origem: 'reaplicacao', paiId: o.id, etapa: 'pedido', clienteId: o.clienteId });
  expect(filha.reaplicacao).toMatchObject({ motivo: 'chuva', horas: 2.5 });
  expect(o.etapa).toBe('contestada'); expect(o.contestacao.filhaId).toBe(filha.id);
});

test('critério 5: link revogado mostra mensagem clara, com a marca da empresa para quem já tinha aberto', async ({ page, context }) => {
  const revogado = { erro: 'Este link não está mais disponível.' };
  // quem nunca abriu: a mensagem do servidor, sem nada do relatório
  await nuvem(context, { ler: revogado }); const erros = vigiar(page);
  await abrir(page);
  await expect(page.locator('#p')).toHaveText('Este link não está mais disponível.');
  await limpo(page, erros);
  // quem já abriu e volta depois da revogação
  await context.unrouteAll(); await nuvem(context, { ler: relatorio() });
  await page.reload(); await expect(page.locator('[data-lacre="confere"]')).toBeVisible();
  await context.unrouteAll(); await nuvem(context, { ler: revogado });
  await page.reload();
  const fim = page.locator('[data-link="indisponivel"]');
  await expect(fim.locator('h1')).toHaveText('Este link não está mais disponível');
  await expect(fim).toContainText('Para receber um link novo, fale com Voa Baixo Aplicações.');
  await expect(page.locator('.hp-item, [data-lacre], .hp-barra')).toHaveCount(0);
  // revogado com a página aberta: a conferência do lacre volta 404 e o relatório sai da tela
  await context.unrouteAll(); await nuvem(context, { ler: relatorio(), erroLacre: { status: 404, erro: 'Este link não está mais disponível.' } });
  await page.reload();
  await expect(page.locator('[data-link="indisponivel"] h1')).toHaveText('Este link não está mais disponível');
  await expect(page.locator('.hp-item')).toHaveCount(0);
  // link vencido (dados.expira)
  await context.unrouteAll(); await nuvem(context, { ler: relatorio({ expira: '2026-01-01T12:00:00.000Z' }) });
  await page.reload();
  await expect(page.locator('[data-link="indisponivel"] h1')).toHaveText('Este link venceu');
});

test('critério 6: o formulário de pedido recusa o campo isca preenchido e texto acima do limite, e envia o pedido certo', async ({ page, context }) => {
  const TK = 'tokenDoPedido_0123456789abcdefg';
  const respostas = await nuvem(context, { ler: { tipo: 'hersapedido', app: 'hersa', empresa: 'Voa Baixo', dados: { empresa: 'Voa Baixo Aplicações', tel: '(65) 99999-0000', cidade: 'Sorriso', uf: 'MT' } } }), erros = vigiar(page);
  await abrir(page, TK);
  const form = page.locator('[data-form="pedido"]');
  await expect(page.locator('h1')).toHaveText('Peça a sua aplicação');
  await expect(page.locator('.hp-topo')).toContainText('Voa Baixo Aplicações');
  // o campo isca existe, mas pessoa não vê nem alcança pelo teclado
  const isca = form.locator('input[name="site"]');
  await expect(isca).toHaveAttribute('tabindex', '-1');
  expect(await isca.evaluate((x) => x.getBoundingClientRect().right)).toBeLessThan(0);
  const preencher = async () => {
    await form.getByLabel('Seu nome').fill('Maria Souza'); await form.getByLabel('Telefone com DDD').fill('(65) 98888-7777');
    await form.getByLabel('Município da lavoura').fill('Sorriso'); await form.getByLabel('Estado').selectOption('MT');
    await form.getByLabel('Cultura').fill('Soja'); await form.getByLabel('Área (hectares)').fill('85');
    await form.getByLabel('Produto ou alvo').fill('Fungicida para ferrugem'); await form.getByLabel('Observação').fill('Entrada pela porteira azul <script>window.__xss=1</script>');
  };
  // vazio: aponta o que falta
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(form.locator('[data-erro="nome"]')).toHaveText('Escreva o seu nome.'); await expect(form.locator('[data-erro="tel"]')).toHaveText('Escreva o telefone com DDD.');
  // robô: isca preenchida não envia nada
  await preencher();
  await isca.evaluate((x) => { x.value = 'https://spam.example'; });
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(form.locator('[data-aviso]')).toHaveText('Não foi possível enviar por aqui. Ligue ou mande mensagem para a empresa.');
  expect(respostas.filter((x) => x.acao === 'pedido')).toEqual([]);
  await isca.evaluate((x) => { x.value = ''; });
  // texto acima do limite não envia
  await form.getByLabel('Observação').fill('a'.repeat(501));
  await expect(form.locator('.hp-conta.passou')).toHaveText('501 de 500');
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(form.locator('[data-erro="obs"]')).toHaveText('Observação com 501 letras. O limite é 500.');
  expect(respostas.filter((x) => x.acao === 'pedido')).toEqual([]);
  // pedido bom
  await preencher();
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(page.locator('[data-pedido="enviado"]')).toContainText('Pedido enviado');
  const p = respostas.filter((x) => x.acao === 'pedido');
  expect(p).toHaveLength(1); expect(p[0].token).toBe(TK);
  expect(p[0].dados).toEqual({ nome: 'Maria Souza', tel: '65988887777', municipio: 'Sorriso', uf: 'MT', cultura: 'Soja', area: 85, alvo: 'Fungicida para ferrugem', data: '', obs: 'Entrada pela porteira azul <script>window.__xss=1</script>', ponto: null });
  // o app transforma em OS "pedido" com o texto tratado como texto
  const ordem = noApp(`saida = OS.aplicarPedido(vazio('Voa Baixo'), entrada, {}).ordem;`, { id: 77, token: TK, acao: 'pedido', dados: p[0].dados, criado: new Date().toISOString() });
  expect(ordem.etapa).toBe('pedido'); expect(ordem.pedido.dados.areaHa).toBe(85); expect(ordem.pedido.dados.tel).toBe('65988887777');
  await limpo(page, erros);
  await page.screenshot({ path: 'test-results/portal-pedido-enviado-375.png', fullPage: true });
});

test('F29: o vizinho abre o aviso e confirma "recebi o aviso"', async ({ page, context }) => {
  const TK = 'tokenDoVizinho_0123456789abcdef';
  const respostas = await nuvem(context, { ler: { tipo: 'hersavizinho', app: 'hersa', empresa: 'Voa Baixo', dados: { v: 1, _empresa: { nome: 'Voa Baixo Aplicações', telefone: '(65) 99999-0000', cor: '#F2C200' },
    aviso: { vizinho: 'Seu Antônio', fazenda: 'Fazenda Boa Vista', municipio: 'Sorriso', uf: 'MT', dia: '2026-12-20', ini: '06:00', fim: '09:00', fuso: 'America/Cuiaba', cultura: 'Soja', produtos: ['Inseticida de exemplo'], abelhas: true, orientacoes: ['Mantenha os animais longe da cerca no horário.'] } } } }), erros = vigiar(page);
  await abrir(page, TK);
  await expect(page.locator('h1')).toHaveText('Aplicação prevista para 20/12/2026');
  await expect(page.locator('.hp')).toContainText('06:00 às 09:00 (horário de Cuiabá)');
  await expect(page.locator('.hp')).toContainText('Produto tóxico para abelhas');
  await expect(page.locator('[data-lacre]')).toHaveCount(0);
  // cor clara da empresa: o texto do topo fica escuro para dar contraste
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--marca-tx').trim())).toBe('#1F2A22');
  await page.getByLabel('Seu nome').fill('Antônio');
  await page.getByRole('button', { name: 'Recebi o aviso' }).click();
  await expect(page.locator('[data-aviso-estado="recebido"]')).toContainText('A hora que vale é a do servidor');
  expect(respostas.map((x) => x.acao).sort()).toEqual(['abriu', 'recebi']);
  expect(respostas.find((x) => x.acao === 'recebi').dados).toEqual({ nome: 'Antônio' });
  await limpo(page, erros);
});

test('os outros apps de /c/ continuam com a página deles (o despacho só pega os tipos hersa*)', async ({ page, context }) => {
  await nuvem(context, { ler: { tipo: 'cobranca', app: 'financeiro', empresa: 'Outra', dados: { _empresa: { nome: 'Outra Empresa' }, descricao: 'Mensalidade', valor: 100, vencimento: '2027-01-10', status: 'pago' } } });
  const pedidos = []; page.on('request', (r) => { if (/\/c\/hersa\.(js|css)/.test(r.url())) pedidos.push(r.url()); });
  await abrir(page);
  await expect(page.locator('.p-cab h1')).toHaveText('Mensalidade');
  await expect(page.locator('.hp')).toHaveCount(0);
  expect(pedidos).toEqual([]);
});
