// Anshar · leitor de extrato bancário (OFX 1.x em SGML, OFX 2.x em XML e planilha CSV). Roda só no navegador: o arquivo não sai do aparelho.
// Sem nada de tela aqui (os testes leem este arquivo direto no Node).

// código do banco (COMPE) -> nome curto
export const BANCOS = { '001': 'Banco do Brasil', '033': 'Santander', '104': 'Caixa', '237': 'Bradesco', '341': 'Itaú', '260': 'Nubank', '077': 'Inter', '756': 'Sicoob', '748': 'Sicredi', '336': 'C6 Bank',
  '212': 'Banco Original', '290': 'PagBank', '323': 'Mercado Pago', '380': 'PicPay', '422': 'Safra', '041': 'Banrisul', '070': 'BRB', '136': 'Unicred', '655': 'Votorantim', '208': 'BTG Pactual', '403': 'Cora', '197': 'Stone', '085': 'Ailos', '389': 'Mercantil' };
export const nomeBanco = (cod) => { const c = String(cod || '').replace(/\D/g, ''); return c ? BANCOS[c.padStart(3, '0').slice(-3)] || '' : ''; };

// bytes -> texto: UTF-8 quando é UTF-8 válido; senão Windows-1252 (latin1), que é o que a maioria dos bancos manda com CHARSET:1252
export function texto(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^\ufeff/, ''); } catch { return new TextDecoder('windows-1252').decode(b); }
}
export const ehOFX = (t) => /<OFX>|OFXHEADER|<\?OFX/i.test(String(t).slice(0, 4000));

// número do banco: "-1.234,56", "1234.56", "R$ 1.234,56", "(12,00)", "12,00 D", "12,00-"
export function valorBR(v) {
  let s = String(v ?? '').trim(); if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || /-\s*$/.test(s) || /\sD$/i.test(s) || /^-/.test(s.replace(/^R\$\s*/i, ''));
  s = s.replace(/[^\d,.]/g, ''); if (!s) return null;
  const v1 = s.lastIndexOf(','), p1 = s.lastIndexOf('.');
  if (v1 > -1 && p1 > -1) s = v1 > p1 ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (v1 > -1) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (p1 > -1 && s.split('.').length > 2) s = s.replace(/\./g, '');
  const n = Number(s); if (!Number.isFinite(n)) return null; return Math.round((neg ? -n : n) * 100) / 100;
}
// data do banco: 20261215, 20261215120000[-3:BRT], 15/12/2026, 15/12/26, 2026-12-15, 15-12-2026, 15.12.2026
export function dataBanco(v) {
  const s = String(v ?? '').trim(); let m;
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})/))) return ok(m[1], m[2], m[3]);
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return ok(m[1], m[2], m[3]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/))) return ok(m[3].length === 2 ? '20' + m[3] : m[3], m[2], m[1]);
  return null;
}
function ok(a, m, d) { const y = Number(a), mm = Number(m), dd = Number(d); const t = new Date(Date.UTC(y, mm - 1, dd)); if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mm - 1 || t.getUTCDate() !== dd) return null; return `${a}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`; }

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const limpa = (s) => String(s ?? '').replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (x, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? x)).replace(/\s+/g, ' ').trim();
// valor de um campo, com ou sem a tag de fechamento (SGML do OFX 1.x não fecha os campos)
const campo = (bloco, tag) => { const m = bloco.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i')); return m ? limpa(m[1]) : ''; };
const blocos = (t, tag) => { const r = [...t.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'gi'))].map((m) => m[1]); if (r.length) return r;
  return t.split(new RegExp(`<${tag}>`, 'i')).slice(1).map((x) => x.split(/<\/BANKTRANLIST>|<\/?(?:LEDGERBAL|AVAILBAL)>/i)[0]); }; // banco que não fecha nem o bloco
// linhas que alguns bancos põem no meio e não são movimento
const SALDO = /^(saldo|s a l d o|sdo\b|saldo anterior|saldo do dia|saldo final|saldo bloqueado|saldo disponivel|saldo disponível)/i;

// a forma de pagamento que o sistema vai gravar na baixa
export function formaDe(desc, tipo = '') {
  const d = String(desc || '').toUpperCase();
  if (/\bPIX\b/.test(d)) return 'pix';
  if (/BOLETO|T[IÍ]TULO|COBRAN|BLOQUETO|CONVENIO|CONV[EÊ]NIO/.test(d)) return 'boleto';
  if (/\bPOS\b|COMPRA.*(CART|D[EÉ]BITO)|CART[AÃ]O.*D[EÉ]BITO|\bD[EÉ]BITO VISA|ELO D[EÉ]BITO|MAESTRO/.test(d) || /^POS$/i.test(tipo)) return 'debito';
  if (/CR[EÉ]DITO VISA|MASTERCARD CR|CIELO|REDE\b|GETNET|STONE|SUMUP|ANTECIPA/.test(d)) return 'credito';
  return 'transferencia';
}

// OFX: { banco, codigo, agencia, numero, cartao, inicio, fim, saldo, saldoEm, linhas: [{ data, valor, descricao, documento, fitid, tipo, forma }] }
export function lerOFX(t) {
  t = String(t).replace(/^\ufeff/, '');
  if (!ehOFX(t)) throw new Error('Este arquivo não é um extrato OFX.');
  const corpo = t.slice(t.search(/<OFX>/i) > -1 ? t.search(/<OFX>/i) : 0);
  const codigo = campo(corpo, 'BANKID'), org = campo(corpo, 'ORG'), cartao = /<CCSTMTRS>/i.test(corpo);
  const linhas = [];
  for (const b of blocos(corpo, 'STMTTRN')) {
    const data = dataBanco(campo(b, 'DTPOSTED') || campo(b, 'DTUSER')), valor = valorBR(campo(b, 'TRNAMT')), tipo = campo(b, 'TRNTYPE');
    const nome = campo(b, 'NAME'), memo = campo(b, 'MEMO'), descricao = (nome && memo && !memo.toUpperCase().includes(nome.toUpperCase()) && !nome.toUpperCase().includes(memo.toUpperCase()) ? `${nome} ${memo}` : (memo.length >= nome.length ? memo : nome)) || tipo;
    if (!data || valor == null || valor === 0 || SALDO.test(descricao)) continue;
    linhas.push({ data, valor, descricao: descricao.slice(0, 200), documento: (campo(b, 'CHECKNUM') || campo(b, 'REFNUM')).slice(0, 60) || null, fitid: campo(b, 'FITID').slice(0, 120) || null, tipo, forma: formaDe(descricao, tipo) });
  }
  const lb = blocos(corpo, 'LEDGERBAL')[0] || '', datas = linhas.map((l) => l.data).sort();
  const sl = lb ? valorBR(campo(lb, 'BALAMT')) : null;
  return { formato: 'ofx', codigo, banco: nomeBanco(codigo) || org || '', agencia: campo(corpo, 'BRANCHID'), numero: campo(corpo, 'ACCTID'), cartao,
    inicio: dataBanco(campo(corpo, 'DTSTART')) || datas[0] || null, fim: dataBanco(campo(corpo, 'DTEND')) || datas.at(-1) || null,
    saldo: sl, saldoEm: sl == null ? null : dataBanco(campo(lb, 'DTASOF')) || datas.at(-1) || null, linhas };
}

// CSV: separador ; , ou tab; aspas; linhas antes do cabeçalho (Inter, BB) são puladas
export function linhasCSV(t) {
  t = String(t).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const amostra = t.split('\n').slice(0, 30).join('\n'); const sep = [';', '\t', ','].map((s) => [s, amostra.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const ls = []; let l = [], c = '', asp = false;
  for (let i = 0; i < t.length; i++) { const k = t[i];
    if (asp) { if (k === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else asp = false; } else c += k; }
    else if (k === '"') asp = true; else if (k === sep) { l.push(c.trim()); c = ''; } else if (k === '\n') { l.push(c.trim()); ls.push(l); l = []; c = ''; } else c += k; }
  if (c || l.length) { l.push(c.trim()); ls.push(l); }
  return ls.filter((x) => x.some((y) => y !== ''));
}
const sa = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// adivinha onde está o cabeçalho e o que é cada coluna
export function mapaCSV(ls) {
  let cab = ls.findIndex((l, i) => i < 25 && l.some((x) => /^(data|date|dt\b|dia)/.test(sa(x))) && l.length >= 2);
  if (cab < 0) cab = -1; // sem cabeçalho: a pessoa escolhe as colunas
  const h = cab >= 0 ? ls[cab].map(sa) : [], ach = (re, menos) => h.findIndex((x) => re.test(x) && !(menos && menos.test(x)));
  const m = { cab, data: ach(/^(data|date|dt\b|dia)/, /balancete/), descricao: ach(/descri|title|memo|detalhe|estabelecimento|nome/, /^(data|dt)/), historico: ach(/historico|lancamento/, /^(data|dt)/), valor: ach(/^valor|amount|^value|quantia|montante/, /saldo/),
    entrada: ach(/credito|entrada|^creditos?$/), saida: ach(/debito|saida|^debitos?$/), documento: ach(/document|^doc|^dcto|identificador|^id$|n[uº°]mero|^nr/), dc: ach(/^(d\/c|c\/d|tipo|natureza)$/) };
  if (m.descricao < 0) { m.descricao = m.historico; m.historico = -1; }
  if (m.valor >= 0) { m.entrada = -1; m.saida = -1; }
  if (cab < 0) { const l = ls.find((x) => x.length >= 2) || []; m.data = l.findIndex((x) => dataBanco(x)); m.valor = l.findIndex((x, i) => i !== m.data && valorBR(x) != null && /\d[,.]\d{2}\b/.test(x)); m.descricao = l.findIndex((x, i) => i !== m.data && i !== m.valor && /[a-z]/i.test(x)); }
  return m;
}
// aplica o mapa: { cab, data, descricao, valor | entrada + saida, documento, dc }
export function lerCSV(ls, m) {
  const linhas = [], col = (l, i) => (i >= 0 ? l[i] ?? '' : '');
  for (const l of ls.slice(m.cab + 1)) {
    const data = dataBanco(col(l, m.data)); if (!data) continue;
    let valor = m.valor >= 0 ? valorBR(col(l, m.valor)) : (Math.abs(valorBR(col(l, m.entrada)) || 0) - Math.abs(valorBR(col(l, m.saida)) || 0));
    if (m.valor >= 0 && m.dc >= 0 && valor != null) { const dc = sa(col(l, m.dc)); if (/^(d|debito|saida)/.test(dc)) valor = -Math.abs(valor); else if (/^(c|credito|entrada)/.test(dc)) valor = Math.abs(valor); }
    valor = valor == null ? null : Math.round(valor * 100) / 100;
    const h = m.historico >= 0 && m.historico !== m.descricao ? limpa(col(l, m.historico)) : '', d0 = limpa(col(l, m.descricao)), descricao = [h, d0].filter(Boolean).join(' ') || 'Sem descrição';
    if (!valor || SALDO.test(descricao)) continue;
    const doc = limpa(col(l, m.documento)) || null;
    linhas.push({ data, valor, descricao: descricao.slice(0, 200), documento: doc ? doc.slice(0, 60) : null, fitid: doc && doc.length >= 12 ? doc.slice(0, 120) : null, forma: formaDe(descricao) });
  }
  const d = linhas.map((x) => x.data).sort(); return { formato: 'csv', linhas, inicio: d[0] || null, fim: d.at(-1) || null, saldo: null, saldoEm: null };
}
// arquivo qualquer -> leitura pronta (CSV vem com as colunas adivinhadas; a tela deixa trocar)
export function lerExtrato(bytes) {
  const t = texto(bytes);
  if (ehOFX(t)) return lerOFX(t);
  const ls = linhasCSV(t); if (ls.length < 2) throw new Error('Não encontrei lançamentos neste arquivo. Use o extrato em OFX ou em planilha CSV.');
  const m = mapaCSV(ls); return { ...lerCSV(ls, m), mapa: m, tabela: ls };
}
