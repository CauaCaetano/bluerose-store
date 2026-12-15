// Playwright dos testes de ponta a ponta (Hersa). Rodar na raiz: npx playwright test
// Sobe o servidor estático da raiz na porta 8880 (testes/hersa/servidor-estatico.mjs, em Node: o http.server do
// Python no Windows deixa pedido pendurado na rajada do sw.js e o app fica em "Abrindo o Hersa…").
// Se já houver servidor na 8880, usa o que estiver de pé.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'testes/hersa/e2e',
  testMatch: '**/*.spec.mjs',
  timeout: 120_000,
  workers: 2,
  reporter: [['list']],
  use: { browserName: 'chromium' },
  webServer: {
    command: 'node testes/hersa/servidor-estatico.mjs 8880',
    url: 'http://localhost:8880/demos/sistemas/hersa/app.html',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
