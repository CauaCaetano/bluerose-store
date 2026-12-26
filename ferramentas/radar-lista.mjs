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
// cadastro da Receita (ferramentas/radar-receita-monta.py): a lista grande, que muda uma vez por mês
const RECEITA = JSON.parse(readFileSync(R + 'receita.json', 'utf8')), num = v => v.toLocaleString('pt-BR');
const UFNOME = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' };
// páginas nacionais e de setor: a consulta só devolve as 500 mais recentes do país, então somamos estado por estado
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const porData = (a, b) => String(b.data).localeCompare(String(a.data));
const todas = F.limpar([await busca(''), ...await Promise.all(UFS.map(busca))].flat().filter(r => r.situacao_nome)).sort(porData);
if (todas.length < 200) { console.error('Só ' + todas.length + ' empresas: parece falha na consulta. Nada foi gravado.'); process.exit(1); }
const campos = ['data', 'uf', 'empresa', 'cnpj', 'processo', 'tipo_evento', 'razao_social'];
writeFileSync(R + 'confirmadas.json', '[\n' + todas.map(r => JSON.stringify(Object.fromEntries(campos.map(c => [c, r[c] ?? null])))).join(',\n') + '\n]\n');
const juntas = F.junta(todas.map(r => ({ ...r })), F.daReceita(RECEITA));
const conta = (l, s) => l.filter(r => r.situacao_nome === s).length;
const paginas = [R + 'index.html', R + 'lista-2026.html', R + 'lista-falencia-2026.html', ...['uf', 'setor'].flatMap(d => readdirSync(R + d).filter(f => f.endsWith('.html')).map(f => R + d + '/' + f))];
for (const f of paginas) {
  const h = readFileSync(f, 'utf8'), body = h.match(/<body[^>]*>/)[0];
  if (!h.includes('id="corpo"')) continue;
  const uf = (body.match(/data-uf="([^"]*)"/)?.[1] || '').toUpperCase(), setor = body.match(/data-setor="([^"]*)"/)?.[1] || '', sit = body.match(/data-sit="([^"]*)"/)?.[1] || '';
  let l = uf ? F.junta((await busca(uf)).map(r => ({ ...r })), F.daReceita({ e: RECEITA.e.filter(r => r[4] === uf) })) : juntas; if (setor) l = l.filter(r => S.classify(r).includes(setor));
  const datas = l.map(r => r.data).filter(Boolean).sort(), conf = l.filter(r => r.situacao_nome && (!sit || r.situacao_nome === sit));
  const linhas = conf.slice(0, LIMITE).map(r => `<tr><td class="nw">${data(r.data)}</td><td class="nw">${esc(r.uf)}</td><td><span class="tag${r.situacao_nome === 'falencia' ? ' fal' : ''}">${esc(F.rotulo(r))}</span></td><td>${esc(String(r.empresa || '').toLocaleUpperCase('pt-BR'))}${r.cidade ? `<small class="cid">${esc(r.cidade)}</small>` : ''}</td><td class="nw">${cnpj(r.cnpj)}</td><td class="nw">${esc(r.processo || 'cadastro da Receita')}</td></tr>`);
  const st = conf.length ? `${num(conf.length)} ${conf.length === 1 ? 'empresa encontrada' : 'empresas encontradas'}.${sit ? '' : ` ${num(conta(conf, 'recuperacao'))} em recuperação judicial e ${num(conta(conf, 'falencia'))} em falência.`}` : 'Carregando publicações…';
  let n = h.replace(/<tbody id="corpo">[\s\S]*?<\/tbody>/, () => `<tbody id="corpo">${linhas.length ? '\n' + linhas.join('\n') + '\n' : ''}</tbody>`).replace(/(<p id="status"[^>]*>)[^<]*/, (_, a) => a + st);
  if (f.endsWith('lista-2026.html')) {
    const poe = (id, v) => { n = n.replace(new RegExp('(<b id="' + id + '">)[^<]*'), (_, a) => a + v); };
    poe('res-rj', num(conta(conf, 'recuperacao'))); poe('res-fal', num(conta(conf, 'falencia')));
    poe('res-uf', new Set(conf.map(r => r.uf).filter(Boolean)).size); poe('res-data', data(datas.at(-1)));
  }
  if (f.endsWith('lista-2026.html')) { // recuperações por mês (este ano e o anterior) e por setor, pela data do registro na Receita
    const ano = f.match(/20\d\d/)[0], rj = RECEITA.e.filter(r => !r[2]), doAno = a => rj.filter(r => r[3].startsWith(a)), este = doAno(ano), antes = doAno(String(ano - 1));
    const MES = 'Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' '), noMes = (l, i) => l.filter(r => +r[3].slice(5, 7) === i + 1).length;
    n = n.replace(/(<tbody id="tab-mes">)[\s\S]*?<\/tbody>/, (_, a) => a + '\n' + MES.map((m, i) => `<tr><td>${m}${RECEITA.posicao.startsWith(ano + '-' + String(i + 1).padStart(2, '0')) ? ` (em ${ano}, até o dia ${+RECEITA.posicao.slice(8)})` : ''}</td><td>${num(noMes(antes, i))}</td><td>${num(noMes(este, i))}</td></tr>`).join('\n') + `\n<tr><td><b>Ano</b></td><td><b>${num(antes.length)}</b></td><td><b>${num(este.length)}</b></td></tr>\n</tbody>`);
    const NOMES = [['varejo', 'Comércio e oficinas'], ['industria', 'Indústria'], ['alimentacao', 'Restaurantes, lanchonetes e hotéis'], ['transporte', 'Transporte e armazenagem'], ['construcao', 'Construção'], ['agronegocio', 'Agropecuária'], ['saude', 'Saúde'], ['', 'Outras atividades']], doSetor = (l, k) => l.filter(r => (r[6] || '') === k).length;
    n = n.replace(/(<tbody id="tab-setor">)[\s\S]*?<\/tbody>/, (_, a) => a + '\n' + NOMES.map(([k, m]) => [m, doSetor(este, k), doSetor(rj, k), k]).sort((x, y) => !x[3] - !y[3] || y[1] - x[1]).map(([m, q, t]) => `<tr><td>${m}</td><td>${num(q)}</td><td>${num(t)}</td></tr>`).join('\n') + '\n</tbody>');
    const dias = {}; este.forEach(r => { dias[r[3]] = (dias[r[3]] || 0) + 1; }); const [dia, q] = Object.entries(dias).sort((x, y) => y[1] - x[1])[0] || ['', 0], im = +dia.slice(5, 7) - 1;
    const pico = q > 30 ? `Em ${MES[im].toLowerCase()} foram ${num(noMes(este, im))}, e ${num(q)} delas têm a data do mesmo dia, ${data(dia)}.` : '';
    n = n.replace(/(<b data-n="ano">)[^<]*/g, (_, a) => a + num(este.length)).replace(/(<span data-n="pico">)[^<]*/, (_, a) => a + pico);
  }
  // frase de abertura com o número do estado ou do setor, e as tabelas por estado e por mês
  n = n.replace(/(<b data-n="rj">)[^<]*/g, (_, a) => a + num(conta(conf, 'recuperacao'))).replace(/(<b data-n="fal">)[^<]*/g, (_, a) => a + num(conta(conf, 'falencia'))).replace(/(<b data-n="pos">)[^<]*/g, (_, a) => a + data(RECEITA.posicao));
  n = n.replace(/(<b data-n="tot">)[^<]*/g, (_, a) => a + num(conf.length)).replace(/(Receita Federal, sem produtor rural pessoa física nem empresa baixada, contamos )\S+( em )[\d/]+/g, (_, a, b) => a + num(RECEITA.e.filter(r => !r[2]).length) + b + data(RECEITA.posicao));
  if (uf) { const q = RECEITA.e.filter(r => r[4] === uf && !r[2]).length; n = n.replace(/(Empresas em recuperação judicial [^:<"]+: )(?:[\d.]+|lista)( com CNPJ)/g, (_, a, b) => a + (q < 10 ? 'lista' : num(q)) + b); }
  if (uf) { // cidades do estado com mais empresas: tocar no nome filtra a lista
    const onde = (h.match(/<h1>[^<]*falência (n[oa]s? [^<]+|em [^<]+|d[oa]s? [^<]+)<\/h1>/) || [])[1], cs = {};
    conf.forEach(r => { if (r.cidade) { const c = cs[r.cidade] = cs[r.cidade] || [0, 0]; c[r.situacao_nome === 'falencia' ? 1 : 0]++; } });
    const top = Object.entries(cs).sort((x, y) => (y[1][0] + y[1][1]) - (x[1][0] + x[1][1]) || x[0].localeCompare(y[0], 'pt-BR')).slice(0, 15), nl = h.includes('\r\n') ? '\r\n' : '\n';
    n = n.replace(/<section class="bloco" id="cidades">[\s\S]*?<\/section>\r?\n/, '');
    if (onde && top.length > 2) n = n.replace(/(<section class="bloco" id="lista">[\s\S]*?<\/section>\r?\n)/, (_, s) => s + ['<section class="bloco" id="cidades">', `  <h2>Recuperação judicial e falência por cidade ${onde}</h2>`, `  <p>A lista tem empresas de ${num(Object.keys(cs).length)} cidades. Toque no nome para ver quais são.</p>`,
      '  <div class="tabela-box"><table>', '<thead><tr><th scope="col">Cidade</th><th scope="col">Recuperação</th><th scope="col">Falência</th></tr></thead>', '<tbody>',
      ...top.map(([c, [q, w]]) => `<tr><td><button type="button" class="cidade" data-cidade="${esc(c)}">${esc(c)}</button></td><td>${num(q)}</td><td>${num(w)}</td></tr>`), '</tbody></table></div>', '</section>', ''].join(nl));
  }
  if (sit) { // falências do ano, mês a mês, pela data do registro na Receita
    const ano = f.match(/20\d\d/)[0], doAno = RECEITA.e.filter(r => r[2] && r[3].startsWith(ano)), MES = 'Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ');
    n = n.replace(/(<tbody id="tab-mes">)[\s\S]*?<\/tbody>/, (_, a) => a + '\n' + MES.map((m, i) => [m, doAno.filter(r => +r[3].slice(5, 7) === i + 1).length]).filter(x => x[1]).map(([m, q]) => `<tr><td>${m}</td><td>${num(q)}</td></tr>`).join('\n') + `\n<tr><td><b>${ano}</b></td><td><b>${num(doAno.length)}</b></td></tr>\n</tbody>`)
      .replace(/(<b data-n="ano">)[^<]*/g, (_, a) => a + num(doAno.length)).replace(/(Receita Federal registrou )\S+( falências de empresas em 2026 até o arquivo de )[^\s.]+/g, (_, a, b) => a + num(doAno.length) + b + data(RECEITA.posicao)).replace(/(em falência em 2026: )[\d.]+( no ano)/g, (_, a, b) => a + num(doAno.length) + b);
  }
  n = n.replace(/(<tbody id="tab-uf">)[\s\S]*?<\/tbody>/, (_, a) => a + '\n' + UFS.map(u => [u, RECEITA.e.filter(r => r[4] === u)]).map(([u, e]) => [u, e.filter(r => !r[2]).length, e.filter(r => r[2]).length]).sort((x, y) => y[1] - x[1])
    .map(([u, a1, b1]) => `<tr><td><a href="/radar-recuperacao-judicial/uf/${u.toLowerCase()}.html">${UFNOME[u]}</a></td><td>${num(a1)}</td><td>${num(b1)}</td></tr>`).join('\n') + `\n<tr><td><b>Brasil</b></td><td><b>${num(RECEITA.e.filter(r => !r[2]).length)}</b></td><td><b>${num(RECEITA.e.filter(r => r[2]).length)}</b></td></tr>\n</tbody>`);
  if (n !== h) writeFileSync(f, n);
  console.log(f.replace(R, ''), conf.length, datas.at(-1) || '-');
}
// página que lista os setores
const fs = R + 'setor/index.html'; let hs = readFileSync(fs, 'utf8');
for (const k of Object.keys(S.SETORES)) hs = hs.replace(new RegExp('(<b id="n-' + k + '">)[^<]*'), (_, a) => a + num(juntas.filter(r => r.situacao_nome && S.classify(r).includes(k)).length));
writeFileSync(fs, hs);
// página da consulta por CNPJ
const fc = R + 'consulta-cnpj/index.html'; let hc = readFileSync(fc, 'utf8');
for (const [id, v] of [['cc-pos', data(RECEITA.posicao)], ['cc-rj', num(RECEITA.e.filter(r => !r[2]).length)], ['cc-fal', num(RECEITA.e.filter(r => r[2]).length)]]) hc = hc.replace(new RegExp('(<b id="' + id + '">)[^<]*'), (_, a) => a + v);
writeFileSync(fc, hc);
