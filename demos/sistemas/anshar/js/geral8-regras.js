// Anshar · geral, parte 8: contas e textos sem tela (Pix copia e cola, preço abaixo do custo, planilhas e fechamento).
const reais = (v) => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const dia = (s) => (/^\d{4}-\d\d-\d\d/.test(s || '') ? String(s).slice(0, 10).split('-').reverse().join('/') : '');

// ---------------------------------------------------------------- Pix copia e cola (BR Code do Banco Central)
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const limpaPix = (s, n) => semAcento(s).replace(/[^A-Za-z0-9 ]/g, ' ').replace(/ +/g, ' ').trim().slice(0, n).trim();
function cpfValido(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  return [9, 10].every((n) => { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); return ((s * 10) % 11) % 10 === Number(c[n]); });
}
export const TIPOS_PIX = { cpf: 'CPF', cnpj: 'CNPJ', celular: 'Celular', email: 'E-mail', aleatoria: 'Chave aleatória' };
// devolve { tipo, chave } no formato do Banco Central, ou null quando não dá para ter certeza
export function chavePix(texto, tipo) {
  const bruto = String(texto || '').trim(), rotulo = semAcento(bruto).toLowerCase();
  const t = bruto.replace(/^\s*(chave\s*)?(pix)?\s*(cpf|cnpj|celular|telefone|tel|e-?mail|aleat[oó]ria|whats(app)?)?\s*[:\-]\s*/i, '').trim();
  const d = t.replace(/\D/g, ''), soNum = /^[\d\s().+\-/]+$/.test(t);
  const fone = () => { const n = d.length >= 12 && d.startsWith('55') ? d.slice(2) : d; return /^[1-9]\d(9\d{8}|[2-5]\d{7})$/.test(n) ? { tipo: 'celular', chave: '+55' + n } : null; };
  const tipos = {
    email: () => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) && t.length <= 77 ? { tipo: 'email', chave: t.toLowerCase() } : null),
    aleatoria: () => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t) ? { tipo: 'aleatoria', chave: t.toLowerCase() } : null),
    cnpj: () => { const l = t.toUpperCase().replace(/[.\-/\s]/g, ''); return soNum && d.length === 14 ? { tipo: 'cnpj', chave: d } : /[A-Z]/.test(l) && /^[0-9A-Z]{12}\d{2}$/.test(l) ? { tipo: 'cnpj', chave: l } : null; },
    cpf: () => (soNum && cpfValido(d) ? { tipo: 'cpf', chave: d } : null),
    celular: () => (soNum ? fone() : null),
  };
  if (tipo && tipos[tipo]) return tipos[tipo]();
  const pediuFone = /\b(cel|celular|tel|telefone|whats|whatsapp|fone)\b/.test(rotulo) || /^\+|\(/.test(t);
  return tipos.email() || tipos.aleatoria() || tipos.cnpj() || (pediuFone ? tipos.celular() : tipos.cpf() || tipos.celular());
}
export function crc16(s) {
  let c = 0xffff;
  for (const ch of s) { c ^= ch.charCodeAt(0) << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;
export function brCode({ chave, tipo, nome, cidade, valor }) {
  const k = chavePix(chave, tipo), n = limpaPix(nome, 25), c = limpaPix(cidade, 15) || 'BRASIL', v = valor == null || valor === '' ? null : Math.round(Number(valor) * 100) / 100;
  if (!k || !n || (v != null && !(v > 0 && v < 1e10))) return '';
  const s = campo('00', '01') + campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', k.chave)) + campo('52', '0000') + campo('53', '986')
    + (v == null ? '' : campo('54', v.toFixed(2))) + campo('58', 'BR') + campo('59', n) + campo('60', c) + campo('62', campo('05', '***')) + '6304';
  return s + crc16(s);
}
// o código a partir do cadastro da empresa (ans_config)
export const pixDe = (cfg, valor) => brCode({ chave: cfg?.pix, tipo: cfg?.g8_pix_tipo, nome: cfg?.g8_pix_nome || cfg?.nome, cidade: cfg?.g8_pix_cidade, valor });
// trecho que entra na mensagem do WhatsApp; sem código possível, fica a chave como sempre foi
export function pixMensagem(cfg, valor) {
  if (!cfg?.pix) return '';
  const c = Number(valor) > 0 ? pixDe(cfg, valor) : '';
  return c ? `\nPix copia e cola de ${reais(valor)}:\n${c}\n` : `Chave Pix: ${cfg.pix}.`;
}
export const comPix = (msg, cfg, valor) => String(msg).replace(`Chave Pix: ${cfg?.pix}.`, () => pixMensagem(cfg, valor)).replace(/\n +/g, '\n').trim();

// ---------------------------------------------------------------- 4 · preço abaixo do custo
export function custoDaLinha(info, qtd, preco) {
  const custo = Number(info.custo || 0), q = Number(qtd || 0), p = Number(preco || 0), pct = Number(info.pct || 0) / 100;
  const com = info.base === 'fixo' ? Number(info.fixo || 0) * q : info.base === 'lucro' ? Math.max(0, p - custo) * q * pct : p * q * pct;
  return Math.round((custo * q + com) * 100) / 100;
}
export const abaixoDoCusto = (info, qtd, preco) => info?.custo != null && Number(qtd) > 0 && custoDaLinha(info, qtd, preco) > Math.round(Number(qtd) * Number(preco) * 100) / 100;

// ---------------------------------------------------------------- 8 · número da OS e nome do cliente em cada planilha
export function comNomes(linhas, pedidos, clientes) {
  const P = new Map((pedidos || []).map((p) => [p.id, p])), C = new Map((clientes || []).map((c) => [c.id, c.nome]));
  return linhas.map((l) => {
    const p = P.get(l.pedido_id), cid = l.cliente_id || p?.cliente_id, extra = {};
    if (l.pedido_id) extra.numero_da_os = p?.numero ?? '';
    if (l.pedido_id || l.cliente_id !== undefined) extra.cliente = C.get(cid) || '';
    return { ...extra, ...l };
  });
}

// ---------------------------------------------------------------- 6 · fechamento do mês: um arquivo só, com seções
const soma = (l) => Math.round(l.reduce((s, x) => s + Number(x.valor || 0), 0) * 100) / 100;
export function resumoFechamento(d) {
  const cat = {}; d.despesas.forEach((x) => { cat[x.categoria] = Math.round(((cat[x.categoria] || 0) + Number(x.valor)) * 100) / 100; });
  const receitas = soma(d.receitas), despesas = soma(d.despesas), devolvido = soma(d.estornos.filter((x) => x.sentido === 'saida')), voltou = soma(d.estornos.filter((x) => x.sentido === 'entrada'));
  return { receitas, despesas, devolvido, voltou, sobra: Math.round((receitas - despesas - devolvido + voltou) * 100) / 100, a_receber: soma(d.a_receber), sem_nota: soma(d.sem_nota), notas: soma(d.notas), categorias: Object.entries(cat).sort((a, b) => b[1] - a[1]) };
}
const cel = (v) => { let s = v == null ? '' : typeof v === 'number' ? v.toFixed(2).replace('.', ',') : String(v); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function csvFechamento(d, formas = {}) {
  const r = resumoFechamento(d), L = [], linha = (...v) => L.push(v.map(cel).join(';')), n = (v) => Number(v || 0), f = (k) => formas[k] || k || '';
  const secao = (titulo, cab, itens, total) => { L.push(''); linha(titulo.toUpperCase()); linha(...cab); itens.forEach((i) => linha(...i)); if (total != null) linha('Total', ...Array(cab.length - 2).fill(''), total); };
  linha('Fechamento do mês', `${d.mes.slice(5, 7)}/${d.mes.slice(0, 4)}`); linha('Empresa', d.empresa?.nome, d.empresa?.documento);
  secao('Resumo', ['O que', 'Valor'], [['Recebido', r.receitas], ['Pago', r.despesas], ['Devolvido a clientes', r.devolvido], ['Devolvido para a empresa', r.voltou], ['Sobra do mês', r.sobra], ['A receber no fim do mês', r.a_receber], ['Serviços sem nota', r.sem_nota]]);
  secao('Receitas recebidas', ['Dia', 'Descrição', 'Categoria', 'Cliente', 'CPF/CNPJ', 'Pedido', 'Forma', 'Valor'], d.receitas.map((x) => [dia(x.dia), x.descricao, x.categoria, x.cliente, x.documento, x.pedido == null ? '' : String(x.pedido), f(x.forma), n(x.valor)]), r.receitas);
  secao('Despesas por categoria', ['Categoria', 'Valor'], r.categorias, r.despesas);
  secao('Despesas pagas', ['Dia', 'Categoria', 'Descrição', 'Fornecedor', 'Forma', 'Valor'], d.despesas.map((x) => [dia(x.dia), x.categoria, x.descricao, x.favorecido, f(x.forma), n(x.valor)]), r.despesas);
  secao('Estornos e devoluções', ['Dia', 'Descrição', 'Entrou ou saiu', 'Forma', 'Valor'], d.estornos.map((x) => [dia(x.dia), x.descricao, x.sentido === 'saida' ? 'saiu' : 'entrou', f(x.forma), n(x.valor)]));
  secao('A receber', ['Vence', 'Descrição', 'Cliente', 'CPF/CNPJ', 'Pedido', 'Valor'], d.a_receber.map((x) => [dia(x.vencimento), x.descricao, x.cliente, x.documento, x.pedido == null ? '' : String(x.pedido), n(x.valor)]), r.a_receber);
  secao('Serviços sem nota', ['Pedido', 'Entregue', 'Serviço', 'Cliente', 'CPF/CNPJ', 'Valor'], d.sem_nota.map((x) => [String(x.pedido), dia(x.dia), x.titulo, x.cliente, x.documento, n(x.valor)]), r.sem_nota);
  secao('Notas anotadas', ['Pedido', 'Nota', 'Tipo', 'Entregue', 'Cliente', 'CPF/CNPJ', 'Valor'], d.notas.map((x) => [String(x.pedido), String(x.nota), x.origem, dia(x.dia), x.cliente, x.documento, n(x.valor)]), r.notas);
  return '\ufeff' + L.join('\r\n');
}

// ---------------------------------------------------------------- 5 · aviso de garantia
export const msgGarantia = (g, empresa) => `Olá, ${String(g.cliente || '').split(' ')[0]}! Aqui é da ${empresa}. A garantia de “${g.oque}”${g.aparelho ? ` (${g.aparelho})` : ''} vale até ${dia(g.ate)}. Se notou algum problema, chame antes dessa data.`;
