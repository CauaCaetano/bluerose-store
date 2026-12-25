// A mensagem que o cliente mandou no WhatsApp vira serviço: acha o que é, de quem, onde, o dia e a hora. Só regra, sem tela.
import { lerServico } from './rapido-regras.js';
const liso = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), dd = (n) => String(n).padStart(2, '0');
// "[09:31, 25/12/2026] Maria: oi"  |  "[25/12/2026 09:31:12] Maria: oi"  |  "25/12/2026 09:31 - Maria: oi"
const CAB = [/^\[(\d{1,2}:\d{2})(?::\d{2})?,? (\d{1,2})\/(\d{1,2})\/(\d{2,4})\] ([^:]{1,60}): ?/, /^\[(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}:\d{2})(?::\d{2})?\] ([^:]{1,60}): ?/, /^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}:\d{2}) - ([^:]{1,60}): ?/];
const RUA = /(?:^|[\s,;(:])((?:rua|r\.|avenida|av\.?|travessa|alameda|rodovia|estrada|praça|praca)\s[^\n!?;]{3,140})/iu;
const FIM = /(?:[.,]?\s+(?:pode|podem|amanhã|amanha|hoje|tem como|consegue|obrigad[oa]|meu nome|me chamo|telefone|fone|whats\w*|zap|dia \d|às \d|as \d|na (?:segunda|terça|quarta|quinta|sexta)|no (?:sábado|sabado|domingo)|segunda|terça|quarta|quinta|sexta|sábado)(?=[\s,.:!]|$)|(?<=\d)\.\s|(?<=[\p{Ll}]{3})\.\s).*$/iu;
const FONE = /(?<![\d.])(?:\+?55[ -]?)?(\(?\d{2}\)?[ -]?(?:9[ ]?\d{4}|[2-5]\d{3})[- ]?\d{4})(?![\d-])/;
const OI = /^(?:(?:oi+e?|ol[aá]|opa|e a[ií]|bom dia|boa tarde|boa noite|tudo (?:bem|bom|certo)|td bem|como vai|por favor|pfv?|amig[oa]|mo[cç][oa]|então|entao)(?=[\s,.!?]|$)[\s,.!?]*)+/iu;
const PEDE = /^(?:(?:eu|a gente|será que|sera que|você|voce|vocês|voces|vcs?|estou|to|tô|preciso|precisamos|precisando|precisava|queremos|queria|quero|querendo|gostaria|tem|teria|como|consegue|conseguem|consegui|pode|podem|poderia|poderiam|faz|fazem|vir|vim|que|de|saber|se|um|uma|fazer|marcar|agendar|pra|para|me|mandar|passar)(?=\s)\s+)+/iu;
// "..., consegue vir sexta?": o convite no fim não faz parte do serviço
const VEM = /(?<=.{6})[\s,]+(?:e\s+)?(?:(?:voc[eê]s?|vcs?)\s+)?(?:consegue[m]?|pode[m]?|poderiam?|d[aá]|tem como|teria como|seria)\s+(?:vir|ser|passar|atender|vim|pra|para|hoje|amanh[aã]|sexta|segunda|ter[cç]a|quarta|quinta|s[aá]bado|me)(?=[\s,]|$).*$/iu;
const QUER = /precis|queri|quero|gostaria|tem como|conseg|pode|arrum|consert|troca|troc[oa]r|instal|limp|manuten|orcament|visita|vazan|quebr|parou|nao (?:liga|funciona|gela|abre|fecha)|dedetiz|barata|cupim|rato|formiga|escorpi|medir|fazer|solda|pint|revis/;
const DIAS = /\b(?:hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo|dia \d{1,2}|\d{1,2}\/\d{1,2})\b/g;
const maiusc = (s) => s.replace(/(^|\s)(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase()).replace(/\s(D[aeo]s?|E)(?=\s)/g, (x) => x.toLowerCase());
const encurta = (s, n) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, ''));

// mesmo telefone? 'sim' (final e DDD iguais), 'talvez' (final igual, mas falta o DDD em um dos dois) ou '' (outro telefone)
const partes = (x) => { let d = String(x || '').replace(/\D/g, ''); if (d.length > 11 && d.startsWith('55')) d = d.slice(2); d = d.replace(/^0+/, ''); return d.length < 8 ? null : { fim: d.slice(-8), ddd: d.length >= 10 ? d.slice(0, 2) : '' }; };
export function mesmoFone(a, b) { const x = partes(a), y = partes(b); if (!x || !y || x.fim !== y.fim) return ''; return !x.ddd || !y.ddd ? 'talvez' : x.ddd === y.ddd ? 'sim' : ''; }

export function lerConversa(texto, H, clientes = [], animais = []) {
  const original = String(texto || '').normalize('NFC').replace(/\r/g, '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/[\u00a0\u202f]/g, ' ').trim(); if (original.length < 3) return { erro: '' };
  const quem = new Set(); let base = H;
  const linhas = original.slice(0, 6000).split('\n').map((l) => { l = l.trim(); for (let k = 0; k < 3; k++) { const m = CAB[k].exec(l); if (!m) continue; const [d, me, a, n] = k === 0 ? [m[2], m[3], m[4], m[5]] : [m[1], m[2], m[3], m[5]], dia = `${a.length === 2 ? '20' + a : a}-${dd(me)}-${dd(d)}`; if (Number(me) <= 12 && dia <= H) base = dia; quem.add(n.trim()); return l.slice(m[0].length).trim(); } return l; }).filter((l) => l && !/^<.*>$/.test(l));
  let t = linhas.join('\n'); if (t.length < 3) return { erro: '' };
  let telefone = '', endereco = '', nome = ''; const f = FONE.exec(t); if (f) { telefone = f[1].trim(); t = t.replace(f[0], ' '); }
  const e = RUA.exec(t); if (e) { const x = e[1].replace(FIM, '').replace(/[\s,.]+$/, ''); if (/\d/.test(x)) { endereco = x[0].toUpperCase() + x.slice(1, 240); t = t.replace(x, ' '); } }
  // de quem é: cliente já cadastrado, quem escreveu (quando é uma pessoa só) ou "meu nome é"
  const plano = ` ${liso(linhas.join(' ')).replace(/[.,;:!?]/g, ' ')} `, unico = quem.size === 1 ? [...quem][0] : '';
  const ativos = clientes.filter((c) => c.ativo !== false), umSo = (l) => (l.length === 1 ? l[0] : null);
  if (!telefone && FONE.test(unico)) telefone = FONE.exec(unico)[1];
  const porFone = (v) => ativos.filter((c) => mesmoFone(c.telefone, telefone) === v); let cliente = umSo(porFone('sim')) || (porFone('sim').length ? null : umSo(porFone('talvez'))) || (unico && umSo(ativos.filter((c) => liso(c.nome) === liso(unico)))) || null;
  const apres = /(?:meu nome [eé]|me chamo)\s+(\p{L}[\p{L}'’]+(?:\s+(?:d[aeo]s?\s+)?\p{Lu}[\p{L}'’]+){0,3})/iu.exec(t) || /(?:[Aa]qui [eé]|[Qq]uem fala [eé]|[Ss]ou)\s*(?:[ao]\s+|d[ao]\s+)?(\p{Lu}[\p{L}'’]+(?:\s+(?:d[aeo]s?\s+)?\p{Lu}[\p{L}'’]+){0,3})/u.exec(t);
  if (apres) { nome = maiusc(apres[1].split(/\s+(?=(?:e|preciso|queria|moro|quero|gostaria|tudo)\b)/i)[0]); t = t.replace(apres[0], '\u0001').replace(/\u0001(?: d[aeo] [^,.\n]{2,30}(?=,))?/, ' '); }
  if (!cliente && nome) cliente = umSo(ativos.filter((c) => liso(c.nome) === liso(nome)));
  if (!cliente && !nome) { const l = ativos.filter((c) => liso(c.nome).length > 4 && plano.includes(` ${liso(c.nome)} `)).sort((a, b) => b.nome.length - a.nome.length); if (l.length && !(l[1] && liso(l[1].nome) === liso(l[0].nome))) cliente = l[0]; }
  if (!cliente && !nome && unico && !FONE.test(unico) && !/^\+?[\d ()-]+$/.test(unico)) nome = unico.replace(/^~\s*/, '').slice(0, 120);
  // só liga ao cadastro com certeza: o telefone bate com DDD, ou a mensagem não traz telefone e o nome é igual. O resto vira "parecido", e a pessoa confirma
  let parecido = null; const solta = () => { if (cliente && telefone && mesmoFone(cliente.telefone, telefone) !== 'sim') { parecido = cliente; if (!nome && !mesmoFone(cliente.telefone, telefone)) nome = cliente.nome; cliente = null; } }; solta();
  // dia e hora: "faz 2 dias" e "há 3 horas" contam o passado, não marcam nada
  const limpo = t.replace(/(?:^|\s)(?:h[aá]|faz|tem|uns|umas)\s+(?:uns |umas )?\d+\s*(?:dias?|horas?|h|semanas?|meses|m[eê]s|anos?)(?=[\s,.!?]|$)/giu, ' ').replace(/r\$\s*[\d.,]+/gi, ' ').replace(/[?!()]/g, ' ').replace(/\s+/g, ' ');
  const q = lerServico('serviço ' + limpo, base, [], []), achou = q.erro == null ? q : { dia: H, hora: '', semDia: true }; let dia = achou.dia, passou = false; if (dia < H) { dia = H; passou = !achou.semDia; } if (achou.semDia) dia = H;
  const dias = new Set(liso(limpo).match(DIAS) || []);
  // o que é: a primeira frase que pede alguma coisa, sem o "oi, tudo bem" e sem o "eu queria"
  const frases = t.split(/[\n.!?;]+/).map((x) => x.replace(/^[\s,:-]+/, '').replace(OI, '').trim()).filter((x) => x.length > 2 && !/^(?:obrigad|valeu|ok|bjs?|att|grat[oa]|quanto (?:fica|custa|sai)$)/i.test(x)), f1 = frases.find((x) => QUER.test(liso(x))) || frases[0] || '';
  let oq = f1.replace(/(?<=.{6})[\s,]+quanto (?:fica|custa|sai|[eé])(?=[\s,]|$).*$/iu, '').replace(VEM, '').replace(PEDE, ''); if (oq.length < 3) oq = f1; const s = oq ? lerServico(oq, base, cliente ? [cliente] : [], animais) : { erro: 1 }; oq = (s.erro == null ? s.texto : oq).replace(/\s+/g, ' ').replace(/[\s,:-]+$/, ''); oq = encurta(oq.replace(/\s+(?:ou|e)$/i, '').replace(/\s+(?:de|na|no|a|pela|pelo)\s+(?:manh[aã]|tarde|noite)$/iu, ''), 110);
  if (!cliente && !nome && s.nome) nome = s.nome; if (!cliente && !parecido && s.cliente) { cliente = s.cliente; solta(); }
  return { texto: oq ? oq[0].toUpperCase() + oq.slice(1) : '', cliente, nome: cliente ? '' : nome, telefone, parecido, endereco, dia, hora: passou ? '' : achou.hora, semDia: !!achou.semDia, passou, duvida: dias.size > 1, original: original.slice(0, 3900) };
}
// a resposta pronta para o cliente
export function confirmacao({ nome, texto, quando, hora, endereco, empresa }) {
  const p = String(nome || '').trim().split(/\s+/)[0], ola = p && !/^cliente$/i.test(p) ? `Oi, ${p}!` : 'Oi!';
  return `${ola} Está marcado: ${texto[0].toLowerCase() + texto.slice(1)}, ${quando}${hora ? `, às ${hora}` : ''}.${endereco ? `\nEndereço: ${endereco}.` : ''}\nSe precisar mudar, é só responder aqui.${empresa ? `\n${empresa}` : ''}`;
}
