// Cadastrar e lançar rápido: contas puras. Sem tela e sem banco (testes/rapido.test.mjs).
const liso = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const c2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
// "1.250,00", "12,5", "12.50", "1.200" -> número
export const valorDe = (s) => c2(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s);

// ---------------------------------------------------------------- código de barras (EAN-13, UPC-A e EAN-8)
export const confereEAN = (c) => { if (!/^(\d{8}|\d{13})$/.test(c)) return false; const d = [...c].map(Number), v = d.pop(), s = d.reverse().reduce((a, x, i) => a + x * (i % 2 ? 1 : 3), 0); return (10 - (s % 10)) % 10 === v; };
// larguras das 4 listras de cada algarismo, metade esquerda ímpar (L). A par (G) é a mesma ao contrário; a direita (R) tem as larguras da L.
const LARG = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map((x) => [...x].map(Number));
const PARES = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function algarismo(c, i, comG) {
  const t = c[i] + c[i + 1] + c[i + 2] + c[i + 3]; if (!t) return null; let m = null;
  LARG.forEach((p, n) => { for (const g of comG ? [0, 1] : [0]) { let e = 0; for (let k = 0; k < 4; k++) e += Math.abs((c[i + k] * 7) / t - (g ? p[3 - k] : p[k])); if (!m || e < m.e) m = { e, n, g }; } });
  return m.e < 1.6 ? m : null;
}
const iguais = (c, i, n) => { const s = c.slice(i, i + n), a = s.reduce((x, y) => x + y, 0) / n; return s.every((x) => Math.abs(x - a) < a * 0.65); };
// uma linha de listras já em preto e branco: larguras alternadas começando por uma clara
function lerLarguras(c) {
  for (let i = 1; i + 59 <= c.length; i += 2) { // EAN-13: 3 + 24 + 5 + 24 + 3 listras
    if (!iguais(c, i, 3) || c[i - 1] < c[i] * 4 || !iguais(c, i + 27, 5) || !iguais(c, i + 56, 3)) continue;
    let s = '', p = ''; for (let k = 0; k < 6; k++) { const a = algarismo(c, i + 3 + k * 4, true); if (!a) { s = ''; break; } s += a.n; p += a.g ? 'G' : 'L'; }
    const pr = PARES.indexOf(p); if (s.length !== 6 || pr < 0) continue;
    for (let k = 0; k < 6; k++) { const a = algarismo(c, i + 32 + k * 4, false); if (!a) break; s += a.n; } if (confereEAN(pr + s) && s.length === 12) return pr + s;
  }
  for (let i = 1; i + 43 <= c.length; i += 2) { // EAN-8: 3 + 16 + 5 + 16 + 3 listras
    if (!iguais(c, i, 3) || c[i - 1] < c[i] * 4 || !iguais(c, i + 19, 5) || !iguais(c, i + 40, 3)) continue;
    let s = ''; for (const b of [i + 3, i + 24]) for (let k = 0; k < 4; k++) { const a = algarismo(c, b + k * 4, false); if (a) s += a.n; } if (s.length === 8 && confereEAN(s)) return s;
  }
  return null;
}
// foto em tons de cinza (0 a 255) -> código, ou null. Lê várias linhas no meio, nos dois sentidos.
export function lerBarras(cinza, larg, alt) {
  const votos = new Map();
  for (const f of [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7]) {
    const y = Math.floor(alt * f), l = new Float32Array(larg); for (let x = 0; x < larg; x++) l[x] = cinza[y * larg + x];
    const J = Math.max(8, Math.round(larg / 24)), som = new Float32Array(larg + 1); for (let x = 0; x < larg; x++) som[x + 1] = som[x] + l[x]; // claro ou escuro em relação à vizinhança: aguenta sombra
    let mn = 255, mx = 0; for (const v of l) { if (v < mn) mn = v; if (v > mx) mx = v; } if (mx - mn < 40) continue;
    const c = []; let cor = 0, ini = 0, da = 0; // a borda entre claro e escuro é achada entre dois pontos da foto, não no ponto inteiro
    for (let x = 0; x < larg; x++) { const a = Math.max(0, x - J), b = Math.min(larg, x + J + 1), dif = l[x] - Math.min((som[b] - som[a]) / (b - a), mx - (mx - mn) * 0.25) + 2, e = dif < 0 ? 1 : 0; if (e !== cor) { const em = x - (x ? Math.abs(dif) / (Math.abs(dif) + Math.abs(da) || 1) : 0); c.push(Math.max(0.01, em - ini)); ini = em; cor = e; } da = dif; }
    c.push(larg - ini); if (c.length % 2 === 0) c.push(0);
    const r = lerLarguras(c) || lerLarguras([...c].reverse()); if (!r) continue;
    const v = (votos.get(r) || 0) + 1; votos.set(r, v); if (v >= 2) return r; // duas linhas iguais: evita leitura torta
  }
  return null;
}

// ---------------------------------------------------------------- lista de produtos colada: "Coca 2L 12,00 24"
// último número com vírgula é o preço; um inteiro depois dele é a quantidade. Sem vírgula, o último número é o preço.
export function lerProdutos(texto, atuais = []) {
  const ja = new Set(atuais.map((i) => liso(i.nome))), vi = new Set();
  return String(texto || '').split(/\r?\n/).map((t) => t.trim()).filter(Boolean).slice(0, 500).map((linha) => {
    const r = linha.replace(/[\t;|]+/g, ' ').replace(/R\$\s*/gi, ' ').replace(/\s+/g, ' ').trim(); let nome = r, preco = null, qtd = null;
    const q = /^(.*\S)\s+(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+\.\d{2})\s*(?:reais)?[\s,–-]+(\d{1,5})\s*(?:un|unid|unidades|pç|pc|peças)?\.?$/i.exec(r), p = /^(.*\S)[\s:=–-]+(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:reais)?$/i.exec(r);
    if (q) { nome = q[1]; preco = valorDe(q[2]); qtd = Number(q[3]); } else if (p) { nome = p[1]; preco = valorDe(p[2]); }
    nome = nome.replace(/^[\s,:=–-]+|[\s,:=–-]+$/g, '').slice(0, 160); const k = liso(nome), rep = ja.has(k) || vi.has(k); if (k) vi.add(k);
    return { linha, nome, preco, qtd, rep, erro: !nome || /^[\d\s.,]+$/.test(nome) ? 'falta o nome' : !(preco > 0) ? 'falta o preço' : preco > 1e6 ? 'confira o preço' : null };
  });
}

// ---------------------------------------------------------------- uma frase vira lançamento: "vendi 80 pix corrente", "gastei 50 gasolina"
const FORMA = [['prazo', /\b(fiado|a prazo|pendura|pendurou|depois)\b/], ['pix', /\bpix\b/], ['credito', /\bcredito\b/], ['debito', /\bdebito\b/], ['dinheiro', /\b(dinheiro|especie|vista)\b/], ['credito', /\bcartao\b/]];
const GASTO = /\b(gastei|gasto|gastamos|paguei|pagamos|comprei|compramos|despesa|saida)\b/, VENDA = /\b(vendi|venda|vendemos|recebi|recebemos|entrou|fiz|entrada|fiado|cobrei)\b/;
const CATEG = [['Transporte', /gasolina|combustivel|etanol|alcool|diesel|frete|uber|pedagio|estacionamento/], ['Contas da loja', /\bluz\b|energia|\bagua\b|internet|telefone|celular/], ['Aluguel', /aluguel/], ['Salários', /salario|diaria|vale|ajudante|funcionari/], ['Impostos', /imposto|\bdas\b|taxa|simples|\bmei\b/], ['Marketing', /anuncio|propaganda|panfleto/], ['Equipamentos', /ferramenta|maquina|equipamento/], ['Fornecedores', /fornecedor|mercadoria|peca|material|produto|estoque/]];
const VAZIAS = /^(de|do|da|no|na|em|com|para|pra|por|o|a|um|uma|e|r\$|reais|real|hoje|que|foi)$/;
export function lerFrase(frase, clientes = []) {
  const r = String(frase || '').replace(/\s+/g, ' ').trim(), t = liso(r); if (!t) return { erro: '' };
  const gasto = GASTO.test(t), venda = VENDA.test(t), forma = FORMA.find(([, x]) => x.test(t))?.[0] || null;
  const ns = [...r.matchAll(/(?:^|[\s$])(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?=\s|$|,\s)/g)]; if (!ns.length) return { erro: 'Escreva o valor. Ex.: vendi 80 no pix' };
  const m = ns.find((x) => /,\d{1,2}$/.test(x[1])) || ns.find((x) => /^\s*(reais|real)\b/i.test(r.slice(x.index + x[0].length))) || (ns.length === 1 ? ns[0] : null); if (!m) return { erro: 'Achei mais de um número. Escreva o valor com vírgula: 80,00' };
  if (!gasto && !venda) return { erro: 'Comece com “vendi” ou “gastei”.' }; if (gasto && venda) return { erro: 'Escreva uma coisa de cada vez: uma venda ou um gasto.' };
  const valor = valorDe(m[1]); if (!(valor > 0) || valor > 1e6) return { erro: 'Confira o valor.' };
  // o cliente é um nome já cadastrado que aparece inteiro na frase; vale o mais comprido, e nome repetido não é adivinhado
  let cli = null; if (!gasto) { const l = clientes.filter((c) => c.ativo !== false && liso(c.nome).length > 2 && ` ${t.replace(/[.,;:]/g, ' ')} `.includes(` ${liso(c.nome)} `)).sort((a, b) => b.nome.length - a.nome.length); if (l.length && !(l[1] && liso(l[1].nome) === liso(l[0].nome))) cli = l[0]; }
  let resto = (r.slice(0, m.index) + ' ' + r.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim(); if (cli) { const i = liso(resto).indexOf(liso(cli.nome)); if (i >= 0 && liso(resto).length === resto.length) resto = resto.slice(0, i) + ' ' + resto.slice(i + cli.nome.length); }
  const pal = resto.split(' ').filter((w) => { const x = liso(w).replace(/[.,;:]/g, ''); return x && !VAZIAS.test(x) && !GASTO.test(x) && !VENDA.test(x) && !/^(pix|credito|debito|cartao|dinheiro|especie|vista|prazo|pendura|pendurou|depois)$/.test(x); }), que = pal.join(' ').replace(/^[\s,.;:]+|[\s,.;:]+$/g, '').slice(0, 120);
  const descricao = que ? que[0].toUpperCase() + que.slice(1) : gasto ? 'Gasto' : 'Venda';
  if (gasto) return { tipo: 'gasto', valor, forma: forma === 'prazo' ? 'pix' : forma || 'pix', descricao, categoria: CATEG.find(([, x]) => x.test(t))?.[0] || 'Outros', adivinhou: !forma || forma === 'prazo' };
  return { tipo: 'venda', valor, forma: forma || 'pix', descricao, cliente: cli, adivinhou: !forma };
}

// ---------------------------------------------------------------- uma tarefa por dia no teste
// [chave conferida na tela, título, por que vale a pena, endereço ou ação]
const T = {
  fiado: ['Cole a lista de quem te deve', 'Leva uns 2 minutos. Depois é só tocar no nome para a cobrança abrir pronta no WhatsApp.', '@caderno'],
  cobra: ['Mande a cobrança para uma pessoa', 'A mensagem já vem escrita, com o valor. Você só confere e envia.', 'clientes?f=devendo'],
  lanca: ['Lance uma venda ou um gasto em uma frase', 'Escreva “vendi 80 no pix” ou “gastei 50 de gasolina”.', '@frase'],
  produto: ['Cadastre os 5 produtos que mais saem', 'Não precisa cadastrar tudo. Use a câmera, cole uma lista ou traga a nota do fornecedor.', '@produtos'],
  servico: ['Cadastre os 3 serviços que você mais faz', 'Com nome e preço, o próximo orçamento sai em poucos toques.', 'itens'],
  marca: ['Marque o próximo serviço na agenda', 'Com dia e hora, ele aparece na tela Hoje e ninguém esquece.', 'pedido/novo'],
  custo: ['Lance as contas do mês', 'Aluguel, luz, fornecedor. Sem elas, o lucro aparece maior do que é.', 'contas?aba=pagar'],
  lucro: ['Veja quanto sobrou até agora', 'O que entrou, o que saiu e o que ficou com você.', 'resultado'],
};
const ORDEM = { venda: ['fiado', 'cobra', 'lanca', 'produto', 'custo', 'lucro'], servico: ['fiado', 'cobra', 'lanca', 'servico', 'marca', 'custo', 'lucro'] };
export const ehLoja = (ramo) => ['loja', 'roupas', 'construcao', 'atacado', 'alimentacao'].includes(ramo);
// a primeira tarefa que ainda falta. feitas: conjunto de chaves; pode(endereço): a conta abre essa tela?
export function tarefaDoDia(ramo, feitas, pode = () => true) {
  const l = ORDEM[ehLoja(ramo) ? 'venda' : 'servico'].filter((k) => pode(T[k][2])), k = l.find((x) => !feitas.has(x)); return { k: k || null, n: l.filter((x) => feitas.has(x)).length, total: l.length, ...(k ? { titulo: T[k][0], porque: T[k][1], vai: T[k][2] } : {}) };
}

// lucro do mês mesmo sem custo cadastrado: nas vendas sem custo vale a margem que o dono informou (quanto fica de cada R$ 100)
export function lucroMes(m, margem) { const c2 = (x) => Math.round(x * 100) / 100, sc = c2(Math.min((m.itens || []).filter((i) => Number(i.venda) > 0 && Number(i.lucro) === Number(i.venda)).reduce((a, i) => a + Number(i.venda), 0), Number(m.vendido))), sem = sc < Number(m.vendido) * 0.03 ? 0 : sc /* troco sem custo não muda a conta */, certo = c2(Number(m.vendido) - Number(m.custo) - sem), mg = Number(margem); return { sem, certo, total: sem && mg > 0 && mg <= 100 ? c2(certo + sem * mg / 100) : sem ? null : certo, estimado: !!sem }; }
// ---------------------------------------------------------------- "troca de óleo do João quinta às 14h" vira serviço marcado (escrito ou falado)
const achata = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), SEM = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const dd = (n) => String(n).padStart(2, '0'), isoD = (d) => `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}`;
export function lerServico(frase, H, clientes = [], animais = []) {
  let r = ` ${String(frase || '').normalize('NFC').replace(/[,;.!](?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim()} `; if (r.trim().length < 3) return { erro: '' };
  const tira = (re) => { const m = re.exec(achata(r)); if (m) r = `${r.slice(0, m.index)} ${r.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').replace(/^(?=\S)|(?<=\S)$/g, ' '); return m; };
  tira(/^\s*(?:marca|marcar|marque|agenda|agendar|anota|anotar|lanca|lancar)(?= )/);
  const fone = tira(/ (?:(?:o |no )?(?:telefone|whatsapp|zap|celular) )?(\(?\d{2}\)? ?9?\d{4}[- ]?\d{4})(?= )/)?.[1]?.trim() || '';
  let hora = '', m;
  if (tira(/ (?:ao |as |a )?meio[- ]dia(?: e meia)?(?= )/)) hora = '12:00';
  else if ((m = tira(/ (?:as |a |pelas )?(\d{1,2}) ?(?:h(?:oras?|rs?)?|:) ?(?:e )?(\d{2}|meia)?(?: ?min\w*)?(?: (?:da|de) (manha|tarde|noite))?(?= )/) || tira(/ (?:as|pelas) (\d{1,2})(?: e (meia|\d{2}))?(?: (?:da|de) (manha|tarde|noite))?(?= )/))) {
    let h = Number(m[1]); const mi = m[2] === 'meia' ? 30 : Number(m[2] || 0); if (h < 12 && (m[3] === 'tarde' || m[3] === 'noite' || (!m[3] && h > 0 && h < 7))) h += 12; if (h > 23 || mi > 59) return { erro: 'Confira a hora.' }; hora = `${dd(h)}:${dd(mi)}`;
  }
  const [A, M, D] = H.split('-').map(Number), mais = (n) => isoD(new Date(A, M - 1, D + n)); let dia = H, disse = true;
  if (tira(/ depois de amanha(?= )/)) dia = mais(2); else if (tira(/ (?:para |pra )?amanha(?= )/)) dia = mais(1); else if (tira(/ (?:para |pra )?hoje(?= )/)) dia = H;
  else if ((m = tira(/ (?:n[ao] |para |pra |ness[ae] |est[ae] )?(?:proxim[ao] )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:[- ]feira)?(?: que vem)?(?= )/))) { const n = (SEM.indexOf(m[1]) - new Date(A, M - 1, D).getDay() + 7) % 7; dia = mais(n || 7); }
  else if ((m = tira(/ (?:no |para |pra )?(?:o )?(?:dia )?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?= )/) || tira(/ (?:no |para |pra )?(?:o )?dia (\d{1,2})(?= )/))) {
    const mes = m[2] ? Number(m[2]) : M, ano = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : A; let d = new Date(ano, mes - 1, Number(m[1])); if (!m[2] && isoD(d) < H) d = new Date(ano, mes, Number(m[1])); else if (m[2] && !m[3] && isoD(d) < H) d = new Date(ano + 1, mes - 1, Number(m[1]));
    if (d.getDate() !== Number(m[1]) || mes < 1 || mes > 12) return { erro: 'Confira a data.' }; dia = isoD(d);
  } else disse = false;
  // cliente: um nome já cadastrado que aparece inteiro (o mais comprido), um animal cadastrado, ou "do João" no fim da frase
  const plano = achata(r), tem = (n) => n && achata(n).length > 2 && plano.includes(` ${achata(n.normalize('NFC'))} `), um = (l) => { const x = l.filter((y) => tem(y.nome)).sort((a, b) => b.nome.length - a.nome.length); return x.length && !(x[1] && achata(x[1].nome) === achata(x[0].nome)) ? x[0] : null; };
  let cliente = um(clientes.filter((c) => c.ativo !== false)), nome = ''; const bicho = cliente ? null : um(animais);
  if (cliente) tira(new RegExp(`(?: (?:d[aeo]|para(?: [ao])?|pr[ao]|com(?: [ao])?|n[ao]))? ${achata(cliente.nome.normalize('NFC')).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= )`)); else if (bicho) cliente = clientes.find((c) => c.id === bicho.cliente_id) || null;
  if (!cliente) { const x = / (?:d[aeo]|para(?: [ao])?|pr[ao]|com(?: [ao])?|n[ao]) ((?:Dona |Seu |dona |seu )?\p{Lu}[\p{L}'’]+(?: (?:d[aeo]s? )?\p{Lu}[\p{L}'’]+){0,4}) $/u.exec(r); if (x) { nome = x[1]; r = r.slice(0, x.index) + ' '; } }
  let texto = r.trim().replace(/ (?:d[aeo]|para|pra|pro|com|as|a|no|na|e)$/i, '').slice(0, 160); if (texto.length < 2) return { erro: 'Diga o que é para fazer. Ex.: troca de óleo do João quinta às 14h' }; texto = texto[0].toUpperCase() + texto.slice(1);
  return { texto, dia, hora, cliente, nome: cliente ? '' : nome, telefone: cliente ? '' : fone, semDia: !disse };
}
// o ditado às vezes escreve o número por extenso: "vendi oitenta e cinco reais" -> "vendi 85 reais"
const UNID = Object.fromEntries('zero um dois tres quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove'.split(' ').map((x, i) => [x, i])), DEZ = Object.fromEntries('vinte trinta quarenta cinquenta sessenta setenta oitenta noventa'.split(' ').map((x, i) => [x, (i + 2) * 10]));
const CEN = { cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 }, VALE = { ...UNID, catorze: 14, ...DEZ, ...CEN };
export function porAlgarismo(frase) {
  const p = String(frase || '').split(/\s+/), k = (i) => achata(p[i] || ''), out = [];
  for (let i = 0; i < p.length; i++) {
    if (!(k(i) in VALE) && !(k(i) === 'mil')) { out.push(p[i]); continue; }
    let v = 0, tot = 0, j = i, n = 0; for (;;) { if (k(j) in VALE) { v += VALE[k(j)]; j++; n++; } else if (k(j) === 'mil') { tot += (v || 1) * 1000; v = 0; j++; n++; } else break; if (k(j) === 'e' && (k(j + 1) in VALE)) j++; else if (!(k(j) === 'mil') && !(tot && !v && k(j) in VALE)) break; }
    if (n === 1 && k(i) === 'um') { out.push(p[i]); continue; } out.push(String(tot + v)); i = j - 1;
  }
  return out.join(' ');
}

// dias da última semana que ficaram sem nenhuma venda. Só vale para quem já lançava: conta da primeira venda em diante, e pula o dia da semana em que a empresa nunca vendeu (domingo, por exemplo)
export function diasEmBranco(hoje, vendas, fora = []) {
  const v = new Set(vendas), ds = (s) => new Date(s + 'T12:00:00Z').getUTCDay(), menos = (n) => { const d = new Date(hoje + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const prim = [...v].sort()[0]; if (!prim || prim >= hoje) return []; const abre = new Set([...v].map(ds)), novo = prim > menos(14), out = [];
  for (let n = 7; n >= 1; n--) { const d = menos(n); if (d > prim && !v.has(d) && !fora.includes(d) && (abre.has(ds(d)) || (novo && ds(d) !== 0))) out.push(d); } return out;
}
