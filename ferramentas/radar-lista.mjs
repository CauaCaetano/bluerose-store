// Grava as 25 primeiras empresas de cada página do Radar dentro do HTML, para abrir na hora e aparecer no Google.
// Usa a mesma consulta pública e o mesmo filtro do site. Uso: node ferramentas/radar-lista.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const R = 'radar-recuperacao-judicial/', LIMITE = 25;
const js = readFileSync(R + 'radar.js', 'utf8');
const BASE = js.match(/BASE = '([^']+)'/)[1], CHAVE = js.match(/CHAVE = '([^']+)'/)[1];
function carregaModulo(f, nome) {
  const w = {}; vm.runInNewContext(readFileSync(R + f, 'utf8'), { window: w, String, RegExp });
  if (!w[nome]) throw new Error('não achei ' + nome); return w[nome];
}
const F = carregaModulo('filtro.js', 'RADAR_FILTRO'), S = carregaModulo('setor-class.js', 'RADAR_SETOR');
const esc = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const data = d => { const p = String(d || '').split('-'); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ''; };
const cnpj = c => { c = String(c || '').replace(/\D/g, ''); return c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : 'veja no processo'; };
const memo = {};
async function busca(uf) {
  if (!memo[uf || 'BR']) memo[uf || 'BR'] = fetch(BASE + 'rpc/radar_rj_publico', { method: 'POST', headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' }, body: JSON.stringify(uf ? { p_uf: uf, p_limite: 500 } : { p_limite: 500 }) })
    .then(r => { if (!r.ok) throw new Error('consulta ' + uf + ': ' + r.status); return r.json(); }).then(j => F.limpar(j));
  return memo[uf || 'BR'];
}
// páginas nacionais e de setor: a consulta só devolve as 500 mais recentes do país, então somamos estado por estado
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const porData = (a, b) => String(b.data).localeCompare(String(a.data));
const todas = F.limpar([await busca(''), ...await Promise.all(UFS.map(busca))].flat().filter(r => r.situacao_nome)).sort(porData);
if (todas.length < 200) { console.error('Só ' + todas.length + ' empresas: parece falha na consulta. Nada foi gravado.'); process.exit(1); }
const campos = ['data', 'uf', 'empresa', 'cnpj', 'processo', 'tipo_evento', 'razao_social'];
writeFileSync(R + 'confirmadas.json', '[\n' + todas.map(r => JSON.stringify(Object.fromEntries(campos.map(c => [c, r[c] ?? null])))).join(',\n') + '\n]\n');
const paginas = [R + 'index.html', R + 'lista-2026.html', ...['uf', 'setor'].flatMap(d => readdirSync(R + d).filter(f => f.endsWith('.html')).map(f => R + d + '/' + f))];
for (const f of paginas) {
  const h = readFileSync(f, 'utf8'), body = h.match(/<body[^>]*>/)[0];
  if (!h.includes('id="corpo"')) continue;
  const uf = (body.match(/data-uf="([^"]*)"/)?.[1] || '').toUpperCase(), setor = body.match(/data-setor="([^"]*)"/)?.[1] || '';
  let l = uf ? await busca(uf) : todas; if (setor) l = l.filter(r => S.classify(r).includes(setor));
  const datas = l.map(r => r.data).filter(Boolean).sort(), conf = l.filter(r => r.situacao_nome);
  const linhas = conf.slice(0, LIMITE).map(r => `<tr><td class="nw">${data(r.data)}</td><td class="nw">${esc(r.uf)}</td><td><span class="tag${r.situacao_nome === 'falencia' ? ' fal' : ''}">${esc(F.rotulo(r))}</span></td><td>${esc(String(r.empresa || '').toLocaleUpperCase('pt-BR'))}</td><td class="nw">${cnpj(r.cnpj)}</td><td class="nw">${esc(r.processo)}</td></tr>`);
  const st = conf.length ? `${conf.length} ${conf.length === 1 ? 'empresa encontrada' : 'empresas encontradas'}. Publicadas de ${data(datas[0])} a ${data(datas.at(-1))}.` : 'Carregando publicações…';
  let n = h.replace(/<tbody id="corpo">[\s\S]*?<\/tbody>/, () => `<tbody id="corpo">${linhas.length ? '\n' + linhas.join('\n') + '\n' : ''}</tbody>`).replace(/(<p id="status"[^>]*>)[^<]*/, (_, a) => a + st);
  if (f.endsWith('lista-2026.html')) {
    const poe = (id, v) => { n = n.replace(new RegExp('(<b id="' + id + '">)[^<]*'), (_, a) => a + v); };
    poe('res-rj', conf.filter(r => r.situacao_nome !== 'falencia').length); poe('res-fal', conf.filter(r => r.situacao_nome === 'falencia').length);
    poe('res-uf', new Set(conf.map(r => r.uf).filter(Boolean)).size); poe('res-data', data(datas.at(-1)));
  }
  if (n !== h) writeFileSync(f, n);
  console.log(f.replace(R, ''), conf.length, datas.at(-1) || '-');
}
// página que lista os setores
const fs = R + 'setor/index.html'; let hs = readFileSync(fs, 'utf8');
for (const k of Object.keys(S.SETORES)) hs = hs.replace(new RegExp('(<b id="n-' + k + '">)[^<]*'), (_, a) => a + todas.filter(r => S.classify(r).includes(k)).length);
writeFileSync(fs, hs);
