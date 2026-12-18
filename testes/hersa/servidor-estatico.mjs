// Servidor estático só para os testes de ponta a ponta (playwright.config.mjs): serve a raiz do repositório.
// Faz o mesmo que `python -m http.server 8880`, mas aguenta a rajada de pedidos do sw.js (80 arquivos de uma vez) sem
// deixar pedido pendurado: o http.server do Python, no Windows, às vezes não responde um módulo e o app fica em
// "Abrindo o Hersa…". Uso: node testes/hersa/servidor-estatico.mjs [porta]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORTA = +(process.argv[2] || process.env.PORTA || 8880);
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.pdf': 'application/pdf', '.wasm': 'application/wasm' };

const srv = http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400).end(); return; }
  let arq = path.join(RAIZ, rel);
  { const r2 = path.relative(RAIZ, arq); if (r2.startsWith('..') || path.isAbsolute(r2)) { res.writeHead(403).end(); return; } }
  fs.stat(arq, (e, st) => {
    if (!e && st.isDirectory()) { arq = path.join(arq, 'index.html'); st = fs.existsSync(arq) ? fs.statSync(arq) : null; e = st ? null : e || new Error('sem index'); }
    if (e || !st) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('não encontrado'); return; }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arq).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(arq).pipe(res);
  });
});
srv.listen(PORTA, 'localhost', () => console.log(`servidor de teste em http://localhost:${PORTA}/`));
