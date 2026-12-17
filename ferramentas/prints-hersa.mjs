// Refaz os prints da página de venda do Hersa (img/sistemas/hersa-v2-<tela>-{375,1280}.webp).
// Rodar na raiz com o servidor de pé: node testes/hersa/servidor-estatico.mjs 8880 & node ferramentas/prints-hersa.mjs
// Mesmo horário em todos, sem a faixa "Demonstração", sem barra de rolagem e só depois do satélite carregar.
import { chromium } from '@playwright/test';

const BASE = 'http://localhost:8880/demos/sistemas/hersa/app.html';
// relógio real em todas (o exemplo acompanha a hora); só o MAPA usa um dia antes do prazo (dia 15), senão aparece 'venceu'
const HORA_MAPA = new Date(new Date().getFullYear(), new Date().getMonth(), 10, 10, 20);
const HORA = (() => { const d = new Date(); d.setHours(10, 20, 0, 0); return d; })(); // manhã de hoje: equipe no campo e luz do dia
const SAIDA = 'img/sistemas';
const LIMPO = `.demo-topo{display:none!important}
*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}
.leaflet-tile{opacity:1!important}
.toast,#faixa-versao,.faixa-fila{display:none!important}`;

const so = process.argv.slice(2); // ex.: node ferramentas/prints-hersa.mjs relatorio campo

async function tilesProntos(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForFunction(() => [...document.querySelectorAll('img.leaflet-tile')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800);
}

function kmlDoTalhao(pol, voos) {
  const anel = (p) => p.concat([p[0]]).map(([la, lo]) => `${lo},${la},0`).join(' ');
  const lat = pol.map((p) => p[0]), lon = pol.map((p) => p[1]);
  const [a, b, c, d] = [Math.min(...lat), Math.max(...lat), Math.min(...lon), Math.max(...lon)];
  const trajeto = (meia) => {
    const pts = [], n = 18, lo0 = meia ? c : (c + d) / 2, lo1 = meia ? (c + d) / 2 : d;
    for (let k = 0; k <= n; k++) { const la = a + (b - a) * (k / n); pts.push(k % 2 ? [la, lo1] : [la, lo0], k % 2 ? [la, lo0] : [la, lo1]); }
    return pts;
  };
  const pm = voos.map((v, i) => `<Placemark><name>${v.nome}</name><TimeSpan><begin>${v.ini}</begin><end>${v.fim}</end></TimeSpan>
<ExtendedData><Data name="Pilot_Name"><value>${v.piloto}</value></Data><Data name="Aircraft_Name"><value>${v.drone}</value></Data>
<Data name="Task_Area"><value>${v.ha}</value></Data><Data name="Spray_amount"><value>${v.calda}</value></Data></ExtendedData>
<LineString><coordinates>${trajeto(i === 0).map(([la, lo]) => `${lo},${la},0`).join(' ')}</coordinates></LineString></Placemark>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>voos-agras</name>
<Placemark><name>limite</name><Polygon><outerBoundaryIs><LinearRing><coordinates>${anel(pol)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
${pm}</Document></kml>`;
}

const TELAS = [
  { n: 'relatorio', hash: 'aplicacao/a1' },
  { n: 'mapa', hash: 'mapa', hora: HORA_MAPA },
  { n: 'resultado', hash: 'resultado' },
  { n: 'importar', hash: 'importar', importar: true },
  { n: 'piloto', hash: 'piloto', piloto: true, soCelular: true },
  { n: 'campo', hash: 'campo' },
  { n: 'financeiro', hash: 'financeiro' },
  { n: 'os', hash: 'os' },
];

const browser = await chromium.launch();
for (const [larg, alt, esc, suf] of [[375, 650, 2, '375'], [1280, 800, 1, '1280']]) {
  for (const t of TELAS) {
    if (so.length && !so.includes(t.n)) continue;
    if (t.soCelular && suf !== '375') continue;
    const ctx = await browser.newContext({ viewport: { width: larg, height: alt }, deviceScaleFactor: esc, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block', hasTouch: larg < 800 });
    const page = await ctx.newPage();
    await page.clock.setFixedTime(t.hora || HORA);
    // relógio parado de manhã: a previsão real do Open-Meteo vem do dia inteiro (start/end_date), não só das próximas horas
    await page.route(/api\.open-meteo\.com\/v1\/forecast/, (r) => {
      const u = new URL(r.request().url()), h = t.hora || HORA, ymd = (x) => new Date(x).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
      u.searchParams.delete('past_hours'); u.searchParams.delete('forecast_days');
      u.searchParams.set('start_date', ymd(h)); u.searchParams.set('end_date', ymd(+h + 2 * 864e5));
      r.continue({ url: u.toString() });
    });
    page.on('console', (m) => { if (/clima|meteo|previs/i.test(m.text())) console.log('  console:', m.text().slice(0, 160)); });
    page.on('requestfailed', (r) => { if (/meteo/.test(r.url())) console.log('  falhou:', r.url().slice(0, 120), r.failure()?.errorText); });
    await page.goto(`${BASE}#hoje`);
    await page.waitForFunction(() => document.body.dataset.tela && !document.querySelector('#tela .carregando'));
    await page.addStyleTag({ content: LIMPO });
    let hash = t.hash;
    if (t.piloto) {
      hash = await page.evaluate(() => {
        const d = JSON.parse(localStorage.getItem('hersa-v1'));
        const a = d.aplicacoes.find((x) => x && x.status === 'andamento' && (x.voos || []).length) || d.aplicacoes.find((x) => x && x.status === 'andamento');
        return `piloto/${a.id}`;
      });
    }
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForFunction((h) => location.hash === `#${h}` && !document.querySelector('#tela .carregando'), hash);
    if (t.importar) {
      const info = await page.evaluate(() => {
        const d = JSON.parse(localStorage.getItem('hersa-v1'));
        const a = d.aplicacoes.find((x) => x && x.status === 'andamento') || d.aplicacoes[0];
        const tl = d.talhoes.find((x) => x.id === a.talhaoId);
        return { pol: tl.pol, dia: a.dia, ha: tl.ha || tl.area || tl.areaHa };
      });
      const kml = kmlDoTalhao(info.pol, [
        { nome: 'Voo 1', ini: `${info.dia}T07:52:00-03:00`, fim: `${info.dia}T08:04:00-03:00`, piloto: 'Rafael Souza', drone: 'T50-01', ha: (info.ha / 2).toFixed(1), calda: '154' },
        { nome: 'Voo 2', ini: `${info.dia}T08:08:00-03:00`, fim: `${info.dia}T08:20:00-03:00`, piloto: 'Rafael Souza', drone: 'T50-02', ha: (info.ha / 2).toFixed(1), calda: '154' },
      ]);
      await page.locator('#iv-arq').setInputFiles({ name: 'voos-agras.kml', mimeType: 'application/vnd.google-earth.kml+xml', buffer: Buffer.from(kml) });
      await page.waitForSelector('#iv-res .bloco, #iv-res section, #iv-res article', { timeout: 10000 }).catch(() => {});
      await page.locator('#iv-res').scrollIntoViewIfNeeded().catch(() => {});
      await page.evaluate(() => { const r = document.querySelector('#iv-res'); if (r) window.scrollTo(0, r.getBoundingClientRect().top + scrollY - 12); });
    }
    await tilesProntos(page);
    const arq = `${SAIDA}/hersa-v2-${t.n}-${suf}.png`; // depois: python converte para .webp (ver fim do arquivo)
    await page.screenshot({ path: arq });
    console.log('ok', arq);
    await ctx.close();
  }
}
await browser.close();
// conversão: python -c "from PIL import Image;import glob,os;[ (Image.open(f).save(f[:-4]+'.webp',quality=86,method=6), os.remove(f)) for f in glob.glob('img/sistemas/hersa-v2-*.png')]"
