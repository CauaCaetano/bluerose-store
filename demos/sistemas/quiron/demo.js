// Quíron · demonstração: um "banco" em memória com a mesma interface do cliente do Supabase (from/select/insert/update/delete/rpc).
// Nada sai do navegador. Os dados são de exemplo (clínica inventada) e voltam ao início quando a página recarrega.
import { FOTOS_DEMO } from './fotos-demo.js?v=14';
export { FOTOS_DEMO };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
const tokenNovo = () => (uuid() + uuid()).replace(/-/g, '');
const ESP = 'demo-espaco';
const DEFAULTS = {
  tutores: () => ({ aceita_whatsapp: true, ativo: true, token: tokenNovo() }), pets: () => ({ especie: 'cao', obito: false, ativo: true }),
  profissionais: () => ({ comissao_pct: 0, ativo: true, funcao: 'veterinario' }), servicos: () => ({ duracao_min: 30, preco: 0, usa_tabela: false, ativo: true }),
  pacotes: () => ({ recorrente: false, creditos: 4, ativo: true }), assinaturas_pet: () => ({ creditos_usados: 0, status: 'aguardando', recorrente: false }),
  cobrancas: () => ({ status: 'pendente', forma: 'pix' }), agenda: () => ({ status: 'agendado', etapa: 'agendado', valor: 0, confirmado_whatsapp: false }),
  produtos: () => ({ area: 'loja', unidade: 'un', estoque: 0, minimo: 0, custo: 0, ativo: true }), vendas: () => ({ status: 'paga', forma: 'pix', desconto: 0 }),
  atendimentos: () => ({ tipo: 'Consulta' }), vacinas: () => ({}), receitas: () => ({ itens: [], controlado: false, uso_continuo: false }), despesas: () => ({ area: 'geral', paga: true }),
  comissoes: () => ({ paga: false }), caixas: () => ({ valor_abertura: 0 }),
  exames: () => ({ status: 'pedido', pedido_em: dia(new Date()) }), internacoes: () => ({ status: 'internado', entrada_em: iso(new Date()) }), espera: () => ({ status: 'aguardando' }),
  lembretes: () => ({ status: 'aberto' }), arquivos: () => ({ categoria: 'outro' }), protocolos: () => ({ ativo: true }),
};
const iso = (d) => d.toISOString();
const dia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

class Q {
  constructor(db, t, op, body, opt) { Object.assign(this, { db, t, op, body, opt, f: [], ord: null, lim: null, rng: null, one: null, sel: false }); }
  select() { this.sel = true; return this; }
  eq(c, v) { this.f.push((r) => r[c] === v); return this; } neq(c, v) { this.f.push((r) => r[c] !== v); return this; }
  in(c, v) { this.f.push((r) => v.includes(r[c])); return this; } is(c, v) { this.f.push((r) => (r[c] ?? null) === v); return this; }
  gte(c, v) { this.f.push((r) => r[c] != null && String(r[c]) >= String(v)); return this; } lte(c, v) { this.f.push((r) => r[c] != null && String(r[c]) <= String(v)); return this; }
  gt(c, v) { this.f.push((r) => r[c] != null && String(r[c]) > String(v)); return this; } lt(c, v) { this.f.push((r) => r[c] != null && String(r[c]) < String(v)); return this; }
  order(c, o) { this.ord = [c, !o || o.ascending !== false]; return this; } limit(n) { this.lim = n; return this; } range(a, b) { this.rng = [a, b]; return this; }
  single() { this.one = 'single'; return this; } maybeSingle() { this.one = 'maybe'; return this; }
  then(res, rej) { return Promise.resolve().then(() => { try { return this.exec(); } catch (e) { return { data: null, error: { message: e.message } }; } }).then(res, rej); }
  exec() {
    const T = this.db.T; T[this.t] = T[this.t] || []; const lista = T[this.t]; let out;
    const barra = barreira(this.db, this.t, this.op, this.body); if (barra === 'vazio') return { data: this.one ? null : [], error: null }; if (barra) return { data: null, error: { message: barra } };
    if (this.op === 'insert') {
      const linhas = (Array.isArray(this.body) ? this.body : [this.body]).map((b) => ({ id: uuid(), criado: iso(new Date()), ...(DEFAULTS[this.t] ? DEFAULTS[this.t]() : {}), ...b }));
      lista.push(...linhas); out = linhas;
    } else if (this.op === 'upsert') {
      const k = this.opt?.onConflict || 'id'; const i = lista.findIndex((r) => r[k] === this.body[k]);
      if (i >= 0) { lista[i] = { ...lista[i], ...this.body }; out = [lista[i]]; } else { const n = { ...this.body }; lista.push(n); out = [n]; }
    } else {
      let r = lista.filter((x) => this.f.every((fn) => fn(x)));
      if (this.op === 'update') { if (this.t === 'caixas' && (this.db.funcao || 'dono') !== 'dono' && r.some((x) => x.fechado_em)) throw new Error('permission denied: caixa fechado só o dono altera'); if (this.t === 'atendimentos') r.forEach((x) => { const mudou = ['queixa', 'exame_clinico', 'diagnostico', 'conduta', 'evolucao', 'peso', 'temperatura', 'tipo', 'retorno_em'].some((k) => k in this.body && this.body[k] !== x[k]); if (mudou) { if (!String(this.body.motivo_correcao || '').trim() || this.body.corrigido_em === x.corrigido_em) throw new Error('Informe o motivo da correção. A evolução não é apagada: fica o registro de quem corrigiu e quando.'); this.body.corrigido_em = iso(new Date()); this.body.corrigido_por = 'Mariana Costa'; } }); r.forEach((x) => { x.__antes = JSON.parse(JSON.stringify(x)); Object.assign(x, this.body); }); out = r; }
      else if (this.op === 'delete') { if (this.t === 'atendimentos') throw new Error('permission denied: a evolução não é apagada'); this.db.T[this.t] = lista.filter((x) => !r.includes(x)); out = r; }
      else {
        if (this.ord) { const [c, asc] = this.ord; r = [...r].sort((a, b) => (a[c] == null ? 1 : b[c] == null ? -1 : a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0) * (asc ? 1 : -1)); }
        if (this.rng) r = r.slice(this.rng[0], this.rng[1] + 1); if (this.lim) r = r.slice(0, this.lim); out = r;
      }
    }
    if (['insert', 'update', 'delete'].includes(this.op)) registrar(this.db, this.t, this.op, out, this.body);
    out = out.map((x) => ({ ...x }));
    if (this.one) { if (out.length === 1) return { data: out[0], error: null }; if (this.one === 'maybe' && !out.length) return { data: null, error: null }; return { data: null, error: { message: 'Nenhuma linha encontrada' } }; }
    return { data: out, error: null };
  }
}
export function criarDemo(plano = 'completo', funcao = 'dono') {
  // ?atraso=1 simula assinatura atrasada: cadastro, agenda, prontuário e pacotes são recusados; venda, caixa e estoque seguem
  const db = { T: {}, plano, funcao, atrasado: new URLSearchParams(location.search).get('atraso') === '1' };
  // nota fiscal simulada: ?nota=demora faz a primeira emissão ficar 'conferir' (como um emissor que não respondeu)
  db.nota = { conectado: true, provedor: 'focus', ambiente: 'homologacao', tem_teste: true, tem_producao: false, seq: 150, demora: new URLSearchParams(location.search).get('nota') === 'demora', demoraUsada: false };
  db.from = (t) => { const n = t.replace(/^quiron_/, ''); return { select: () => new Q(db, n, 'select').select(), insert: (b) => new Q(db, n, 'insert', b), update: (b) => new Q(db, n, 'update', b), delete: () => new Q(db, n, 'delete'), upsert: (b, o) => new Q(db, n, 'upsert', b, o) }; };
  // sem rede (navegador offline) a chamada falha como falha de rede de verdade; a leitura segue do cache
  db.rpc = async (nome, a) => { if (typeof navigator !== 'undefined' && navigator.onLine === false) return { data: null, error: { message: 'Failed to fetch' } }; try { return { data: await RPC[nome.replace(/^quiron_/, '')](db, a || {}), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } };
  db.storage = criarStorage(db);
  db.functions = { invoke: async (nome, { body } = {}) => { try { return { data: await notaDemo(db, body || {}), error: null }; } catch (e) { return { data: null, error: { message: 'Edge Function returned a non-2xx status code', context: { json: async () => ({ erro: e.message }) } } }; } } };
  db.auth = { getSession: async () => ({ data: { session: { user: { id: 'demo', email: 'demo@exemplo.invalid' } } } }), signOut: async () => ({}) };
  semear(db); return db;
}

// ---- regras do servidor, repetidas na demonstração (no banco de verdade quem manda é o RLS)
const PRONTUARIO = ['atendimentos', 'receitas', 'pesos', 'exames', 'arquivos', 'internacoes', 'internacao_itens', 'historico'];
const SO_CLINICA = ['atendimentos', 'receitas', 'vacinas', 'exames', 'arquivos', 'internacoes', 'internacao_itens', 'protocolos'];
function barreira(db, t, op, body) {
  const f = db.funcao || 'dono'; const pront = ['dono', 'veterinario'].includes(f); const dono = f === 'dono';
  if (op !== 'select') {
    if (t === 'config' && !dono && !Object.keys(body || {}).every((k) => ['espaco', 'ultima_exportacao'].includes(k))) return 'permission denied: quiron_config';
    if (['profissionais', 'comissoes'].includes(t) && !dono) return 'permission denied: ' + t;
    if (['produtos', 'servicos'].includes(t) && op === 'update' && body && 'fiscal' in body && !dono) return 'permission denied: campos fiscais só o dono muda';
    if (db.atrasado && ['tutores', 'pets', 'agenda', 'atendimentos', 'receitas', 'vacinas', 'pesos', 'exames', 'arquivos', 'internacoes', 'internacao_itens', 'pacotes', 'assinaturas_pet', 'profissionais', 'servicos', 'tabela_banho', 'termos', 'protocolos'].includes(t)) return 'new row violates row-level security policy for table "quiron_' + t + '"';
  }
  if (PRONTUARIO.includes(t) && !pront) return op === 'select' ? 'vazio' : 'new row violates row-level security policy for table "quiron_' + t + '"';
  if (t === 'despesas' && f !== 'dono') return op === 'select' ? 'vazio' : 'new row violates row-level security policy for table "quiron_despesas"';
  const clin = ['clinica', 'completo'].includes(db.plano), ban = ['banho', 'completo'].includes(db.plano);
  if (op !== 'select') {
    if (SO_CLINICA.includes(t) && !clin) return 'new row violates row-level security policy for table "quiron_' + t + '"';
    if (['pacotes', 'assinaturas_pet'].includes(t) && !ban) return 'new row violates row-level security policy for table "quiron_' + t + '"';
    if (t === 'termos' && op === 'insert' && !(['banho', 'tosa'].includes(body?.tipo) ? ban : clin && pront)) return 'new row violates row-level security policy for table "quiron_termos"';
    if (t === 'agenda' && op === 'insert' && !(body?.tipo === 'banho' ? ban : clin)) return 'new row violates row-level security policy for table "quiron_agenda"';
    if (t === 'arquivos' && op === 'insert') { const x = body || {}; if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(x.tipo) || !(x.tamanho > 0 && x.tamanho <= 8388608)) return 'new row for relation "quiron_arquivos" violates check constraint'; }
    if (['pets', 'profissionais', 'produtos'].includes(t) && body && 'foto' in body && body.foto && !(/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+\/]+={0,2}$/.test(String(body.foto)) && String(body.foto).length <= 30000)) return 'new row for relation "quiron_' + t + '" violates check constraint "foto_check"';
  }
  return null;
}
const AUDITADAS = ['atendimentos', 'receitas', 'exames', 'internacoes', 'vacinas'];
function registrar(db, t, op, linhas, body) {
  db.T.historico = db.T.historico || [];
  if (AUDITADAS.includes(t)) linhas.forEach((x) => db.T.historico.push({ id: uuid(), espaco: ESP, pet_id: x.pet_id || null, tabela: t, registro_id: x.id, acao: op === 'insert' ? 'criou' : op === 'update' ? 'corrigiu' : 'removeu', motivo: op === 'update' ? body?.motivo_correcao || null : null, usuario: 'demo', usuario_nome: 'Mariana Costa', antes: x.__antes || null, depois: op === 'delete' ? null : { ...x, __antes: undefined }, criado: iso(new Date()) }));
  linhas.forEach((x) => { delete x.__antes; });
}
function criarStorage(db) {
  const arquivos = new Map();
  return { from: () => ({
    upload: async (caminho, file) => { if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return { data: null, error: { message: 'mime type não permitido' } }; if (file.size > 8388608) return { data: null, error: { message: 'O arquivo é maior que o limite permitido' } }; if (!String(caminho).startsWith(ESP + '/')) return { data: null, error: { message: 'new row violates row-level security policy' } }; arquivos.set(caminho, file); return { data: { path: caminho }, error: null }; },
    createSignedUrl: async (caminho) => { const f = arquivos.get(caminho); if (!f) return { data: null, error: { message: 'Object not found' } }; return { data: { signedUrl: URL.createObjectURL(f) }, error: null }; },
    remove: async (lista) => { lista.forEach((c) => arquivos.delete(c)); return { data: lista, error: null }; },
  }) };
}
const mais = (T, t) => (T[t] = T[t] || []);
const lotesDe = (db, pid) => (db.T.lotes || []).filter((l) => l.produto_id === pid && Number(l.saldo) > 0).sort((a, b) => (a.validade ? 0 : 1) - (b.validade ? 0 : 1) || String(a.validade || '').localeCompare(String(b.validade || '')) || String(a.criado).localeCompare(String(b.criado)));
// baixa FIFO: o lote que vence antes sai primeiro; o que não tem lote fica sem lote (estoque negativo, como antes)
function consumir(db, p, qtd, { tipo, motivo = null, venda = null, quando = new Date() } = {}) {
  let falta = Number(qtd); const usados = [];
  for (const l of lotesDe(db, p.id)) { if (falta <= 0) break; const t = Math.min(Number(l.saldo), falta); l.saldo = Number(l.saldo) - t; falta -= t; usados.push({ lote_id: l.id, qtd: t }); }
  if (falta > 0) usados.push({ lote_id: null, qtd: falta });
  p.estoque = Number(p.estoque) - Number(qtd);
  mais(db.T, 'estoque_mov').push({ id: uuid(), espaco: ESP, produto_id: p.id, tipo, qtd: -Number(qtd), motivo, venda_id: venda, custo_unit: Number(p.custo), area: p.area, lotes: usados, saldo_depois: Number(p.estoque), criado: iso(quando) });
  return usados;
}
// entrada em lote novo (ou acréscimo de contagem)
function entrar(db, p, qtd, { tipo = 'entrada', motivo = null, lote = null, validade = null, quando = new Date() } = {}) {
  const l = { id: uuid(), espaco: ESP, produto_id: p.id, lote, validade, entrada: iso(quando), saldo: Number(qtd), criado: iso(quando) }; mais(db.T, 'lotes').push(l);
  p.estoque = Number(p.estoque) + Number(qtd);
  mais(db.T, 'estoque_mov').push({ id: uuid(), espaco: ESP, produto_id: p.id, tipo, qtd: Number(qtd), motivo, lote, validade, lotes: [{ lote_id: l.id, qtd: Number(qtd) }], saldo_depois: Number(p.estoque), custo_unit: Number(p.custo), area: p.area, criado: iso(quando) });
  return l;
}
function lancarVenda(db, { tutor, pet, forma = 'pix', desconto = 0, itens, quando = new Date(), status = 'paga', agenda, ref = null }) {
  const T = db.T; let sub = 0; itens.forEach((i) => { sub += i.qtd * i.preco; });
  const d = Math.min(Math.max(desconto, 0), sub), tot = sub - d, fator = sub > 0 ? tot / sub : 1;
  const pct = Number((T.config?.[0]?.taxas || {})[forma] || 0); const taxa = +(tot * pct / 100).toFixed(2); // taxa da forma (config), calculada pelo banco
  const v = { id: uuid(), espaco: ESP, ref, tutor_id: tutor || null, pet_id: pet || null, data: iso(quando), subtotal: sub, desconto: d, total: tot, taxa, forma, status, agenda_id: agenda || null, criado: iso(quando) };
  mais(T, 'vendas').push(v);
  itens.forEach((i) => {
    const p = i.produto_id ? T.produtos.find((x) => x.id === i.produto_id) : null; const area = p ? p.area : i.area || 'loja';
    const usados = status === 'paga' && p ? consumir(db, p, i.qtd, { tipo: 'venda', venda: v.id, quando }) : [];
    mais(T, 'venda_itens').push({ id: uuid(), espaco: ESP, venda_id: v.id, tipo: i.tipo, produto_id: p?.id || null, servico_id: i.servico_id || null, descricao: p ? p.nome : i.descricao, area, qtd: i.qtd, preco_unit: i.preco, custo_unit: p ? Number(p.custo) : 0, profissional_id: i.profissional_id || null, lotes: usados });
    if (status === 'paga') {
      const pr = i.profissional_id && T.profissionais.find((x) => x.id === i.profissional_id);
      if (pr && Number(pr.comissao_pct) > 0) mais(T, 'comissoes').push({ id: uuid(), espaco: ESP, profissional_id: pr.id, venda_id: v.id, area, base: +(i.qtd * i.preco * fator).toFixed(2), pct: pr.comissao_pct, valor: +(i.qtd * i.preco * fator * pr.comissao_pct / 100).toFixed(2), data: iso(quando), paga: false });
    }
  });
  if (agenda && status === 'paga') { const a = T.agenda.find((x) => x.id === agenda); if (a) { a.status = 'concluido'; a.venda_id = v.id; if (a.tipo === 'banho' && ['agendado', 'recebido', 'em_banho', 'em_tosa'].includes(a.etapa)) a.etapa = 'finalizado'; } }
  return v.id;
}
const RPC = {
  plano: async (db) => db.plano, iniciar: async () => false,
  vender: async (db, a) => {
    const jaFoi = a.p_ref && db.T.vendas.find((v) => v.ref === a.p_ref); if (jaFoi) return jaFoi.id; // a mesma ref não duplica
    let quando = new Date(); if (a.p_quando) { quando = new Date(a.p_quando); const idade = Date.now() - quando; if (isNaN(quando) || idade > 3 * 864e5 || idade < -60000) throw new Error('A hora da venda tem que ser de até 3 dias atrás.'); }
    return lancarVenda(db, { tutor: a.p_tutor, pet: a.p_pet, forma: a.p_forma, desconto: a.p_desconto || 0, status: a.p_status || 'paga', agenda: a.p_agenda, ref: a.p_ref || null, quando,
      itens: a.p_itens.map((i) => { const p = i.tipo === 'produto' ? db.T.produtos.find((x) => x.id === i.produto_id) : null; if (i.tipo === 'produto' && !p) throw new Error('produto não encontrado'); if (!(Number(i.qtd) > 0)) throw new Error('item inválido'); return { ...i, qtd: Number(i.qtd), preco: i.preco != null ? Number(i.preco) : Number(p.preco) }; }) });
  },
  criar_assinatura: async (db, a) => {
    const pk = db.T.pacotes.find((x) => x.id === a.p_pacote), pt = db.T.pets.find((x) => x.id === a.p_pet); if (!pk || !pt) throw new Error('pacote ou pet não encontrado');
    const s = { id: uuid(), espaco: ESP, pet_id: pt.id, tutor_id: pt.tutor_id, pacote_id: pk.id, nome: pk.nome, creditos_total: pk.creditos, creditos_usados: 0, valor: pk.preco, recorrente: pk.recorrente, proxima_cobranca: a.p_inicio, status: 'aguardando', criado: iso(new Date()) };
    mais(db.T, 'assinaturas_pet').push(s); mais(db.T, 'cobrancas').push({ id: uuid(), espaco: ESP, assinatura_id: s.id, vencimento: a.p_inicio, valor: pk.preco, status: 'pendente', forma: 'pix', criado: iso(new Date()) }); return s.id;
  },
  marcar_pago: async (db, a) => {
    const c = db.T.cobrancas.find((x) => x.id === a.p_cobranca && x.status === 'pendente'); if (!c) throw new Error('cobrança não encontrada ou já paga');
    c.status = 'paga'; c.pago_em = iso(new Date()); c.pago_por = 'Mariana Costa'; const s = db.T.assinaturas_pet.find((x) => x.id === c.assinatura_id);
    lancarVenda(db, { tutor: s.tutor_id, pet: s.pet_id, forma: 'pix', itens: [{ tipo: 'servico', descricao: 'Pacote: ' + s.nome, area: 'banho', qtd: 1, preco: Number(c.valor) }] });
    s.status = 'ativa';
    if (s.recorrente) { const v = new Date(c.vencimento + 'T12:00:00'); v.setMonth(v.getMonth() + 1); s.creditos_usados = 0; s.proxima_cobranca = dia(v); db.T.cobrancas.push({ id: uuid(), espaco: ESP, assinatura_id: s.id, vencimento: dia(v), valor: s.valor, status: 'pendente', forma: 'pix', criado: iso(new Date()) }); } else s.proxima_cobranca = null;
  },
  usar_credito: async (db, a) => { const s = db.T.assinaturas_pet.find((x) => x.id === a.p_assinatura); if (!s || s.status !== 'ativa' || s.creditos_usados >= s.creditos_total) throw new Error('sem crédito disponível neste pacote'); s.creditos_usados++; const g = db.T.agenda.find((x) => x.id === a.p_agenda); if (g) { g.assinatura_id = s.id; g.valor = 0; } },
  cancelar_assinatura: async (db, a) => { const s = db.T.assinaturas_pet.find((x) => x.id === a.p_assinatura); if (s) { s.status = 'cancelada'; s.proxima_cobranca = null; } db.T.cobrancas.filter((c) => c.assinatura_id === a.p_assinatura && c.status === 'pendente').forEach((c) => { c.status = 'cancelada'; }); },
  notas: async (db, a) => (db.T.notas_fiscais || []).filter((n) => String(n.criado).slice(0, 10) >= String(a.p_desde || '0000-00-00')).sort((x, y) => String(y.criado).localeCompare(String(x.criado))).map((n) => ({ tipo: n.tipo, venda: n.venda, id: n.id, numero: n.numero ?? null, status: n.status, ambiente: n.ambiente, url: n.url ?? null, mensagem: n.mensagem ?? null, criado: n.criado })),
  anotar_nota: async (db, a) => { if ((db.funcao || 'dono') === 'veterinario') throw new Error('permission denied: quiron_vendas'); const v = db.T.vendas.find((x) => x.id === a.p_venda); if (!v) throw new Error('venda não encontrada'); const n = String(a.p_numero ?? '').trim().slice(0, 20); v.nf_externa = n || null; return null; },
  minha_funcao: async (db) => db.funcao,
  definir_funcao: async (db, a) => { const m = db.T.nexo_membros.find((x) => x.usuario === a.p_usuario); if (!m) throw new Error('pessoa não encontrada na equipe'); if (m.papel === 'dono') throw new Error('a função do dono não muda'); m.permissoes = { ...(m.permissoes || {}), quiron_funcao: a.p_funcao }; },
  orcamento_vender: async (db, a) => { const v = db.T.vendas.find((x) => x.id === a.p_venda && x.status === 'orcamento'); if (!v) throw new Error('orçamento não encontrado ou já usado'); const its = db.T.venda_itens.filter((i) => i.venda_id === v.id); const novo = lancarVenda(db, { tutor: v.tutor_id, pet: v.pet_id, forma: a.p_forma, desconto: Number(v.desconto), itens: its.map((i) => ({ tipo: i.tipo, produto_id: i.produto_id, servico_id: i.servico_id, descricao: i.descricao, area: i.area, qtd: Number(i.qtd), preco: Number(i.preco_unit), profissional_id: i.profissional_id })) }); v.status = 'cancelada'; v.obs = 'Virou a venda ' + novo; return novo; },
  renovar_link: async (db, a) => { const t = db.T.tutores.find((x) => x.id === a.p_tutor); t.token = tokenNovo(); return t.token; },
  cancelar_venda: async (db, a) => {
    if ((db.funcao || 'dono') !== 'dono') throw new Error('permission denied: só o dono cancela venda');
    const motivo = String(a.p_motivo || '').trim(); if (!motivo) throw new Error('Informe o motivo do cancelamento.');
    const v = db.T.vendas.find((x) => x.id === a.p_venda && x.status === 'paga'); if (!v) throw new Error('venda não encontrada ou já cancelada');
    if (notaValendo(db, v.id)) throw new Error('Esta venda tem nota fiscal valendo. Cancele a nota antes.');
    // o estoque volta para os mesmos lotes de onde saiu
    db.T.venda_itens.filter((i) => i.venda_id === v.id && i.produto_id).forEach((i) => { const p = db.T.produtos.find((x) => x.id === i.produto_id); if (p) { p.estoque = Number(p.estoque) + Number(i.qtd); (i.lotes || []).forEach((u) => { const l = u.lote_id && (db.T.lotes || []).find((x) => x.id === u.lote_id); if (l) l.saldo = Number(l.saldo) + u.qtd; }); mais(db.T, 'estoque_mov').push({ id: uuid(), espaco: ESP, produto_id: p.id, tipo: 'estorno', qtd: Number(i.qtd), custo_unit: Number(p.custo), area: p.area, saldo_depois: Number(p.estoque), criado: iso(new Date()) }); } });
    db.T.comissoes = (db.T.comissoes || []).filter((c) => c.venda_id !== v.id);
    v.status = 'cancelada'; v.motivo_cancelamento = motivo;
  },
  // quiron_movimentar: entrada, uso interno, perda e contagem (ajuste recebe o saldo contado)
  movimentar: async (db, a) => {
    const p = db.T.produtos.find((x) => x.id === a.p_produto); if (!p) throw new Error('produto não encontrado');
    const tipo = a.p_tipo, qtd = Number(a.p_qtd), motivo = String(a.p_motivo || '').trim() || null, saldo = Number(p.estoque);
    if (!['entrada', 'uso', 'perda', 'ajuste'].includes(tipo)) throw new Error('tipo de movimento inválido');
    if (tipo === 'ajuste') {
      if (!Number.isFinite(qtd) || qtd < 0) throw new Error('Informe a quantidade contada.');
      if (!motivo) throw new Error('Informe o motivo do ajuste.');
      const dif = qtd - saldo; if (dif < 0) consumir(db, p, -dif, { tipo, motivo }); else if (dif > 0) entrar(db, p, dif, { tipo, motivo, lote: a.p_lote || null, validade: a.p_validade || null });
    } else {
      if (!(qtd > 0)) throw new Error('Informe uma quantidade maior que zero.');
      if (tipo === 'entrada') entrar(db, p, qtd, { tipo, motivo, lote: a.p_lote || null, validade: a.p_validade || null });
      else { if (qtd > saldo) throw new Error('Quantidade maior que o saldo deste produto.'); if (tipo === 'perda' && !motivo) throw new Error('Informe o motivo da perda.'); consumir(db, p, qtd, { tipo, motivo }); }
    }
    return Number(p.estoque);
  },
  // DRE por área: bruta, descontos, receita líquida, custos (produtos + comissões + taxas + perdas), despesas pagas
  dre: async (db, a) => {
    if ((db.funcao || 'dono') !== 'dono') return [];
    const ini = new Date(a.p_ini + 'T00:00:00'), fim = new Date(a.p_fim + 'T23:59:59.999'); const noPeriodo = (s) => { const d = new Date(s); return d >= ini && d <= fim; };
    const AR = ['banho', 'clinica', 'loja']; const z = () => Object.fromEntries(AR.map((k) => [k, 0]));
    const B = z(), Dsc = z(), Tx = z(), Pr = z(), Cm = z(), Pe = z(), Dp = z(), N = z(), geral = { v: 0 }; const r2 = (x) => Math.round(x * 100) / 100;
    (db.T.vendas || []).filter((v) => v.status === 'paga' && noPeriodo(v.data)).forEach((v) => {
      const its = db.T.venda_itens.filter((i) => i.venda_id === v.id); const sub = Number(v.subtotal) || 0; const as = new Set();
      its.forEach((i) => { const bruta = i.qtd * i.preco_unit, f = sub > 0 ? bruta / sub : 0; B[i.area] += bruta; Dsc[i.area] += Number(v.desconto) * f; Tx[i.area] += Number(v.taxa || 0) * f; Pr[i.area] += i.qtd * i.custo_unit; as.add(i.area); });
      as.forEach((x) => { N[x]++; });
    });
    (db.T.comissoes || []).filter((c) => noPeriodo(c.data)).forEach((c) => { Cm[c.area] += Number(c.valor); });
    (db.T.estoque_mov || []).filter((m) => ['uso', 'perda'].includes(m.tipo) && noPeriodo(m.criado)).forEach((m) => { Pe[m.area] += -Number(m.qtd) * Number(m.custo_unit); });
    (db.T.despesas || []).filter((d) => d.paga !== false && d.data >= a.p_ini && d.data <= a.p_fim).forEach((d) => { if (d.area === 'geral') geral.v += Number(d.valor); else Dp[d.area] += Number(d.valor); });
    const bruta = Object.fromEntries(AR.map((k) => [k, r2(B[k])])), desc = Object.fromEntries(AR.map((k) => [k, r2(Dsc[k])])), rec = Object.fromEntries(AR.map((k) => [k, r2(bruta[k] - desc[k])]));
    const totRec = AR.reduce((t, k) => t + rec[k], 0);
    return AR.map((ar) => { const tx = r2(Tx[ar]), pr = r2(Pr[ar]), cm = r2(Cm[ar]), pe = r2(Pe[ar]); return { area: ar, receita: rec[ar], custos: r2(pr + cm + tx + pe), despesas: r2(Dp[ar] + geral.v * (totRec > 0 ? rec[ar] / totRec : 1 / 3)), vendas: N[ar], bruta: bruta[ar], descontos: desc[ar], taxas: tx, produtos: pr, comissoes: cm, perdas: pe }; });
  },
};

// ---------------------------------------------------------------- dados de exemplo
// ---- nota fiscal (simulada): o emissor de verdade fica no servidor (função quiron-nota). Aqui só se imita a resposta.
const normalD = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const letrasD = (s) => (String(s).match(/\p{L}/gu) || []).length;
function notaValendo(db, vid) { return (db.T.notas_fiscais || []).some((n) => n.venda === vid && n.status === 'autorizada' && n.ambiente === 'producao'); }
const LISTA = (db) => (db.T.notas_fiscais = db.T.notas_fiscais || []);
async function notaDemo(db, a) {
  const f = db.funcao || 'dono'; const dono = f === 'dono'; const emite = ['dono', 'balcao', 'banho'].includes(f); const N = db.nota;
  const negar = (m) => { throw new Error(m); };
  switch (a.acao) {
    case 'status': return { conectado: N.conectado, provedor: N.conectado ? N.provedor : null, ambiente: N.ambiente, tem_teste: N.tem_teste, tem_producao: N.tem_producao };
    case 'conectar': {
      if (!dono) negar('permission denied: só o dono conecta o emissor');
      if (!['focus', 'brasilnfe'].includes(a.provedor) || !['homologacao', 'producao'].includes(a.ambiente)) negar('dados do emissor inválidos');
      const chave = a.ambiente === 'producao' ? 'tem_producao' : 'tem_teste'; const tok = String(a.token || '').trim();
      if (!tok) { if (!N[chave]) return { ok: false, mensagem: 'Cole o token do ambiente ' + (a.ambiente === 'producao' ? 'Valendo' : 'Teste') + '.' }; N.ambiente = a.ambiente; return { ok: true, ambiente: a.ambiente }; }
      if (tok.length < 8) return { ok: false, mensagem: 'O emissor recusou este token. Confira se copiou o token do ambiente certo.' };
      N[chave] = true; N.conectado = true; N.provedor = a.provedor; N.ambiente = a.ambiente; return { ok: true, ambiente: a.ambiente };
    }
    case 'desconectar': if (!dono) negar('permission denied: só o dono desconecta o emissor'); N.conectado = false; return { ok: true };
    case 'emitir': {
      if (!emite) negar('permission denied: sua função não emite nota');
      if (!N.conectado) return { ok: false, mensagem: 'Conecte o emissor em Configurações › Nota fiscal.' };
      const v = db.T.vendas.find((x) => x.id === a.venda); if (!v) negar('venda não encontrada');
      if (v.status !== 'paga') return { ok: false, mensagem: 'Só venda paga recebe nota.' };
      const its = db.T.venda_itens.filter((i) => i.venda_id === v.id); const cfgS = db.T.config[0].fiscal?.servicos || {};
      const faltas = [];
      its.filter((i) => i.tipo === 'produto').forEach((i) => { const fi = db.T.produtos.find((x) => x.id === i.produto_id)?.fiscal || {}; if (!/^\d{8}$/.test(fi.ncm || '')) faltas.push('NCM de ' + i.descricao); else if (!fi.cfop || !fi.cst) faltas.push('CFOP e CST de ' + i.descricao); });
      its.filter((i) => i.tipo === 'servico').forEach((i) => { const sv = cfgS[i.area] || {}; if (!sv.ctn || !sv.lc116) faltas.push('código de serviço da área ' + i.area); });
      if (faltas.length) return { ok: false, mensagem: 'Falta preencher: ' + faltas.slice(0, 3).join(', ') + '. Preencha em Configurações › Nota fiscal.' };
      const pend = LISTA(db).filter((n) => n.venda === v.id && ['processando', 'conferir'].includes(n.status));
      if (pend.length && !a.forcar) return { ok: true, ambiente: N.ambiente, notas: pend.map((n) => ({ tipo: n.tipo, status: n.status, ok: false, numero: n.numero, url: n.url, mensagem: n.mensagem, repetida: true })) };
      if (pend.length) pend.forEach((n) => LISTA(db).splice(LISTA(db).indexOf(n), 1));
      const feitas = LISTA(db).filter((n) => n.venda === v.id && n.status === 'autorizada');
      const tipos = [...new Set(its.map((i) => (i.tipo === 'produto' ? 'nfce' : 'nfse')))];
      const out = [];
      for (const tipo of tipos) {
        const igual = feitas.find((n) => n.tipo === tipo);
        if (igual && !a.forcar) { out.push({ tipo, status: 'autorizada', ok: true, numero: igual.numero, url: igual.url, mensagem: null, repetida: true }); continue; }
        let n;
        if (N.demora && !N.demoraUsada) { N.demoraUsada = true; n = { status: 'conferir', numero: null, url: null, mensagem: 'O emissor não respondeu a tempo. Confira no painel antes de emitir de novo.' }; }
        else { N.seq++; n = { status: 'autorizada', numero: String(N.seq), url: `https://exemplo.invalid/${tipo === 'nfce' ? 'cupom' : 'servico'}/${N.seq}`, mensagem: null }; }
        LISTA(db).push({ id: uuid(), espaco: ESP, venda: v.id, tipo, ambiente: N.ambiente, criado: iso(new Date()), chave: uuid().replace(/-/g, ''), ...n });
        out.push({ tipo, ok: n.status === 'autorizada', repetida: false, ...n });
      }
      return { ok: true, ambiente: N.ambiente, notas: out };
    }
    case 'cancelar': {
      if (!dono) negar('permission denied: só o dono cancela nota');
      const n = LISTA(db).find((x) => x.id === a.id && x.venda === a.venda);
      if (!n || n.status !== 'autorizada') return { ok: false, mensagem: 'Esta nota não está autorizada, então não dá para cancelar.' };
      const motivo = String(a.motivo || '').trim(); if (letrasD(motivo) < 15) return { ok: false, mensagem: 'O motivo precisa ter pelo menos 15 letras.' };
      if (n.tipo === 'nfce' && Date.now() - new Date(n.criado) > 30 * 60e3) return { ok: false, mensagem: 'Cupom só cancela até 30 minutos depois da emissão. Use o painel do emissor.' };
      n.status = 'cancelada'; n.motivo = motivo; return { ok: true, status: 'cancelada' };
    }
    case 'xmls': {
      if (!dono) negar('permission denied: só o dono baixa XML');
      const mes = String(a.mes || '');
      const lista = LISTA(db).filter((n) => String(n.criado).startsWith(mes) && ['autorizada', 'cancelada'].includes(n.status));
      return { notas: lista.map((n) => ({ chave: n.chave, xml: `<!-- Nota de exemplo, sem valor fiscal -->\n<NFe>${n.chave}</NFe>`, xml_cancelamento: n.status === 'cancelada' ? `<!-- cancelamento -->\n<cancelamento>${n.chave}</cancelamento>` : null })), mais: false };
    }
    default: negar('ação desconhecida');
  }
}
// dados fiscais de exemplo: as rações já vêm preenchidas (a demonstração emite); petisco e shampoo não, de propósito (mostram o erro de dado faltando e a sugestão)
function seedNotas(db) {
  const T = db.T;
  T.produtos.forEach((p) => { if (/racao/.test(normalD(p.nome + ' ' + p.categoria))) p.fiscal = { ncm: '23091000', cest: '2200100', cfop: '5405', cst: '500', orig: '0', cclass: null }; });
  T.config[0].fiscal = { modo: 'api', cnpj: '12345678000195', im: '123456', ibge: '3549904', simples: true, mei: false, piscofins: null, auto: false, servicos: { clinica: { ctn: '050101', lc116: '5.01', aliquota: '' }, banho: { ctn: '050801', lc116: '5.08', aliquota: '' }, loja: { ctn: '', lc116: '', aliquota: '' } } };
  const itensDe = (vid) => T.venda_itens.filter((i) => i.venda_id === vid);
  const pagas = T.vendas.filter((v) => v.status === 'paga').sort((x, y) => String(y.data).localeCompare(String(x.data)));
  const cupom = pagas.find((v) => itensDe(v.id).length === 1 && itensDe(v.id)[0].tipo === 'produto' && /racao/.test(normalD(itensDe(v.id)[0].descricao)));
  const servico = pagas.find((v) => itensDe(v.id).some((i) => i.tipo === 'servico'));
  const erro = pagas.find((v) => itensDe(v.id).some((i) => i.tipo === 'produto' && /shampoo/.test(normalD(i.descricao))));
  const nota = (v, tipo, o) => ({ id: uuid(), espaco: ESP, venda: v.id, tipo, ambiente: 'homologacao', criado: v.data, chave: uuid().replace(/-/g, ''), status: 'autorizada', numero: null, url: null, mensagem: null, ...o });
  T.notas_fiscais = [];
  if (cupom) T.notas_fiscais.push(nota(cupom, 'nfce', { numero: '101', url: 'https://exemplo.invalid/cupom/101' }));
  if (servico) T.notas_fiscais.push(nota(servico, 'nfse', { numero: '45', url: 'https://exemplo.invalid/servico/45' }));
  if (erro) T.notas_fiscais.push(nota(erro, 'nfce', { status: 'erro', mensagem: 'Falta o NCM de Shampoo PetCare 500 mL. Preencha em Configurações › Nota fiscal.' }));
}
function semear(db) {
  const T = db.T; let s = 20261209; const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)]; const agora = new Date(); const hoje0 = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const em = (dias, h, m = 0) => { const d = new Date(hoje0); d.setDate(d.getDate() + dias); d.setHours(h, m, 0, 0); return d; };
  const base = (o) => ({ id: uuid(), espaco: ESP, criado: iso(new Date(hoje0.getTime() - 200 * 864e5)), ...o });
  T.profissionais = [['Dra. Camila Mendes', 'veterinario', 'CRMV-SP 12345', 15], ['Dr. Rafael Souza', 'veterinario', 'CRMV-SP 67890', 15], ['João Silva', 'banhista', null, 12], ['Ana Paula', 'tosador', null, 12], ['Paula Ribeiro', 'vendedor', null, 5]]
    .map(([nome, funcao, crmv, p]) => base({ nome, funcao, crmv, comissao_pct: p, ativo: true }));
  const [camila, rafael, joao, anap, paula] = T.profissionais;
  T.servicos = [];
  const sv = (area, nome, dur, preco, tab) => { const x = base({ area, nome, duracao_min: dur, preco, usa_tabela: !!tab, ativo: true }); T.servicos.push(x); return x; };
  const consulta = sv('clinica', 'Consulta', 30, 160), retorno = sv('clinica', 'Retorno', 20, 0), vacinacao = sv('clinica', 'Vacinação', 20, 90);
  const banho = sv('banho', 'Banho', 60, 0, true), bt = sv('banho', 'Banho e tosa', 60, 0, true), tosaH = sv('banho', 'Tosa higiênica', 60, 0, true);
  T.tabela_banho = [];
  [[banho, 1], [bt, 1.6], [tosaH, 0.6]].forEach(([x, f]) => ['pequeno', 'medio', 'grande', 'gigante'].forEach((po, ip) => ['curta', 'media', 'longa', 'encaracolada'].forEach((pe, ie) => {
    T.tabela_banho.push(base({ servico_id: x.id, porte: po, pelagem: pe, preco: Math.round(([60, 80, 110, 150][ip] + [0, 10, 25, 30][ie]) * f / 5) * 5, duracao_min: Math.round(([40, 50, 70, 90][ip] + [0, 10, 20, 25][ie]) * f) }));
  })));
  const nasc = (anos) => { const d = new Date(hoje0); d.setFullYear(d.getFullYear() - anos); d.setMonth(d.getMonth() - 2); return dia(d); };
  const tutDefs = [['Carlos Almeida', '16998765432'], ['Fernanda Oliveira', '16991234567'], ['Patrícia Santos', '16997112233'], ['Marcelo Costa', '16992347788'], ['Ana Ribeiro', '16991556677'], ['Luciana Prado', '16993210987'], ['Roberto Lima', '16994561230'], ['Juliana Matos', '16996781234'], ['Sérgio Dias', '16995432109'], ['Beatriz Nunes', '16998871122']];
  T.tutores = tutDefs.map(([nome, telefone], i) => base({ nome, telefone, email: null, cpf: null, endereco: i % 2 ? 'Rua das Palmeiras, ' + (100 + i * 17) : null, obs: null, aceita_whatsapp: true, ativo: true, token: tokenNovo() }));
  const [t1, t2, t3, t4, t5, t6, t7, t8, t9, t10] = T.tutores;
  const P = (t, nome, especie, raca, sexo, anos, porte, pelagem, peso, extra = {}) => base({ tutor_id: t.id, nome, especie, raca, sexo, nascimento: nasc(anos), porte, pelagem, peso_atual: peso, alergias: null, castrado: true, condicao: null, obito: false, ativo: true, ...extra });
  T.pets = [P(t1, 'Thor', 'cao', 'Golden Retriever', 'macho', 4, 'grande', 'longa', 28.4, { condicao: 'Em tratamento (otite)' }), P(t2, 'Luna', 'cao', 'Golden Retriever', 'femea', 3, 'grande', 'longa', 26.1), P(t3, 'Mel', 'cao', 'Shih-tzu', 'femea', 5, 'pequeno', 'longa', 6.2),
    P(t4, 'Bob', 'cao', 'Poodle', 'macho', 6, 'medio', 'encaracolada', 12.8), P(t3, 'Nina', 'cao', 'Yorkshire', 'femea', 2, 'pequeno', 'media', 3.1), P(t5, 'Billy', 'cao', 'Lhasa Apso', 'macho', 7, 'pequeno', 'longa', 7.4, { alergias: 'Dipirona' }),
    P(t6, 'Tina', 'cao', 'Poodle', 'femea', 4, 'medio', 'longa', 10.9), P(t7, 'Zeus', 'cao', 'Husky Siberiano', 'macho', 3, 'grande', 'longa', 24.5), P(t8, 'Cacau', 'cao', 'SRD', 'femea', 8, 'medio', 'curta', 14.0),
    P(t9, 'Bolt', 'cao', 'Bulldog Francês', 'macho', 5, 'medio', 'curta', 12.1), P(t10, 'Mia', 'gato', 'SRD', 'femea', 2, 'pequeno', 'curta', 4.0), P(t2, 'Simba', 'cao', 'SRD', 'macho', 6, 'medio', 'curta', 15.3), P(t6, 'Bento', 'cao', 'Beagle', 'macho', 4, 'medio', 'curta', 13.7), P(t8, 'Loki', 'cao', 'Pinscher', 'macho', 3, 'pequeno', 'curta', 4.8)];
  T.pets.forEach((p) => { p.foto = FOTOS_DEMO.pets[p.nome] || null; }); T.profissionais.forEach((x) => { x.foto = FOTOS_DEMO.prof[x.nome] || null; });
  const pn = (n) => T.pets.find((p) => p.nome === n); const tut = (p) => T.tutores.find((t) => t.id === p.tutor_id);
  // produtos
  T.produtos = [['Ração Premium Adultos 10 kg', 'Rações', 189.9, 140, 3, 5, 'loja'], ['Shampoo PetCare 500 mL', 'Higiene', 49.9, 26, 5, 6, 'banho'], ['Coleira Antipulgas', 'Antiparasitários', 59.9, 34, 12, 4, 'loja'], ['Vermífugo Canino (2 comp.)', 'Medicamentos', 29.9, 15, 20, 8, 'clinica'],
    ['Ração Gatos Castrados 3 kg', 'Rações', 94.9, 68, 9, 4, 'loja'], ['Condicionador 500 mL', 'Higiene', 44.9, 23, 8, 4, 'banho'], ['Petisco Dental (pacote)', 'Petiscos', 24.9, 12, 30, 10, 'loja'], ['Antibiótico Otológico 10 mL', 'Medicamentos', 68.0, 38, 6, 3, 'clinica'], ['Areia Higiênica 4 kg', 'Higiene', 22.9, 12, 14, 6, 'loja'], ['Brinquedo Mordedor', 'Acessórios', 19.9, 8, 25, 6, 'loja']]
    .map(([nome, categoria, preco, custo, estoque, minimo, area], i) => base({ nome, categoria, sku: 'P' + (100 + i), area, unidade: 'un', preco, custo, estoque, minimo, validade: i === 3 ? dia(em(25, 0)) : i === 7 ? dia(em(120, 0)) : null, ativo: true }));
  T.produtos.forEach((p) => { p.foto = FOTOS_DEMO.prod[p.nome] || null; });
  const prod = (n) => T.produtos.find((p) => p.nome.startsWith(n));
  // agenda: semana atual (segunda a sábado) + próximas semanas
  T.agenda = []; const seg = new Date(hoje0); seg.setDate(seg.getDate() - ((seg.getDay() + 6) % 7));
  const ag = (offsetDia, h, m, petNome, tipo, subtipo, profissional, servicoX, extra = {}) => {
    const p = pn(petNome), d = new Date(seg); d.setDate(d.getDate() + offsetDia); d.setHours(h, m, 0, 0);
    const pr = tipo === 'banho' ? preco2(servicoX, p) : { preco: Number(servicoX.preco), duracao: servicoX.duracao_min };
    T.agenda.push(base({ tipo, subtipo, pet_id: p.id, tutor_id: p.tutor_id, profissional_id: profissional.id, servico_id: servicoX.id, inicio: iso(d), fim: iso(new Date(d.getTime() + pr.duracao * 60000)), status: 'agendado', etapa: 'agendado', valor: pr.preco, obs: null, confirmado_whatsapp: false, assinatura_id: null, venda_id: null, ...extra }));
  };
  const preco2 = (x, p) => { const l = T.tabela_banho.find((y) => y.servico_id === x.id && y.porte === p.porte && y.pelagem === p.pelagem); return l ? { preco: l.preco, duracao: l.duracao_min } : { preco: x.preco, duracao: x.duracao_min }; };
  const hj = (agora.getDay() + 6) % 7; // posição de hoje na semana (0 = segunda)
  const C = { confirmado_whatsapp: true, status: 'confirmado' };
  [[0, 9, 0, 'Thor', 'banho', 'banho_tosa', joao, bt, C], [0, 11, 0, 'Simba', 'consulta', 'retorno', camila, retorno, C], [0, 14, 0, 'Nina', 'consulta', 'consulta', camila, consulta, C], [1, 9, 30, 'Mel', 'consulta', 'vacina', rafael, vacinacao, C], [1, 13, 0, 'Bob', 'banho', 'tosa', anap, tosaH, C], [1, 16, 0, 'Loki', 'consulta', 'consulta', rafael, consulta, C],
    [3, 9, 0, 'Bolt', 'consulta', 'retorno', rafael, retorno, C], [3, 10, 0, 'Billy', 'banho', 'banho', joao, banho, C], [3, 14, 0, 'Mia', 'consulta', 'consulta', camila, consulta, C], [3, 17, 0, 'Cacau', 'consulta', 'vacina', camila, vacinacao, {}], [4, 9, 0, 'Zeus', 'banho', 'banho', joao, banho, C], [4, 13, 0, 'Tina', 'banho', 'banho_tosa', anap, bt, C], [4, 16, 30, 'Bento', 'consulta', 'consulta', rafael, consulta, C],
    [5, 9, 30, 'Luna', 'banho', 'banho', joao, banho, C], [5, 11, 0, 'Simba', 'banho', 'banho', joao, banho, {}], [5, 15, 0, 'Cacau', 'banho', 'tosa', anap, tosaH, C]].forEach((a) => ag(...a.slice(0, 8), a[8]));
  // hoje: os 4 horários da tela inicial e o quadro de banho
  T.agenda = T.agenda.filter((a) => dia(new Date(a.inicio)) !== dia(hoje0));
  ag(hj, 9, 0, 'Luna', 'consulta', 'consulta', camila, consulta, { status: 'concluido' }); ag(hj, 9, 30, 'Thor', 'consulta', 'vacina', camila, vacinacao, { status: 'concluido' }); ag(hj, 10, 0, 'Mel', 'banho', 'banho', joao, banho, { status: 'em_atendimento', etapa: 'em_banho', confirmado_whatsapp: true });
  ag(hj, 10, 30, 'Bento', 'consulta', 'retorno', rafael, retorno, { status: 'em_atendimento', confirmado_whatsapp: true });
  [['Luna', 9, 0, 'banho', 'agendado', banho], ['Nina', 11, 0, 'banho_tosa', 'agendado', bt], ['Bob', 14, 0, 'tosa', 'agendado', tosaH], ['Mel', 9, 30, 'banho', 'recebido', banho], ['Thor', 10, 30, 'banho', 'em_banho', banho], ['Simba', 11, 30, 'banho', 'em_banho', banho], ['Billy', 13, 0, 'tosa', 'em_tosa', tosaH], ['Tina', 15, 0, 'banho_tosa', 'finalizado', bt], ['Zeus', 15, 30, 'banho', 'finalizado', banho], ['Cacau', 8, 30, 'banho', 'entregue', banho], ['Bolt', 10, 0, 'banho', 'entregue', banho], ['Mia', 12, 0, 'banho', 'entregue', banho]]
    .forEach(([n, h, m, st, etapa, srv], i) => ag(hj, h, m, n, 'banho', st, i % 2 ? anap : joao, srv, { etapa, status: etapa === 'entregue' ? 'concluido' : etapa === 'agendado' ? 'agendado' : 'em_atendimento', confirmado_whatsapp: i % 3 !== 0 }));
  ag(hj, 15, 0, 'Loki', 'consulta', 'consulta', rafael, consulta, {}); ag(hj, 16, 0, 'Zeus', 'consulta', 'consulta', rafael, consulta, {});
  ag(7, 9, 0, 'Thor', 'banho', 'banho', joao, banho, { confirmado_whatsapp: false }); ag(8, 10, 0, 'Luna', 'consulta', 'consulta', camila, consulta, {});
  ag(hj + 1 > 5 ? 7 : hj + 1, 10, 0, 'Mel', 'banho', 'banho', joao, banho, {}); ag(hj + 1 > 5 ? 7 : hj + 1, 14, 30, 'Bob', 'consulta', 'consulta', camila, consulta, {});
  // prontuário, peso, vacinas e receitas
  T.atendimentos = []; T.pesos = []; T.vacinas = []; T.receitas = [];
  const at = (n, dias, h, tipo, pr, o) => { const p = pn(n), d = new Date(hoje0); d.setDate(d.getDate() - dias); d.setHours(h, 30, 0, 0); T.atendimentos.push(base({ pet_id: p.id, agenda_id: null, profissional_id: pr.id, profissional_nome: pr.nome, crmv: pr.crmv, data: iso(d), tipo, queixa: null, exame_clinico: null, diagnostico: null, conduta: null, evolucao: null, peso: null, temperatura: null, retorno_em: null, ...o })); };
  at('Thor', 260, 9, 'Consulta de rotina', rafael, { exame_clinico: 'Exame clínico sem alterações.', peso: 26.8 }); at('Thor', 20, 14, 'Consulta', camila, { queixa: 'Coceira e dor em orelha.', diagnostico: 'Otite externa.', conduta: 'Limpeza auricular e tratamento medicamentoso.', peso: 28.4, retorno_em: dia(em(10, 0)) });
  at('Thor', 9, 14, 'Retorno', camila, { evolucao: 'Boa evolução clínica, sem sinais de inflamação.', peso: 27.9 }); at('Luna', 0, 9, 'Consulta', camila, { queixa: 'Check-up anual.', exame_clinico: 'Sem alterações.', peso: 26.1 }); at('Bob', 40, 11, 'Consulta', rafael, { queixa: 'Tosse seca.', diagnostico: 'Traqueobronquite leve.', conduta: 'Repouso e antitussígeno.', peso: 12.8 });
  [['Thor', 26.8, 260], ['Thor', 27.9, 90], ['Thor', 28.4, 20], ['Luna', 25.0, 120], ['Luna', 26.1, 0], ['Mel', 6.2, 30]].forEach(([n, kg, dias]) => { const d = new Date(hoje0); d.setDate(d.getDate() - dias); T.pesos.push(base({ pet_id: pn(n).id, data: dia(d), peso: kg })); });
  const vac = (n, nome, ap, prox, lote) => T.vacinas.push(base({ pet_id: pn(n).id, nome, aplicada_em: dia(em(ap, 0)), proxima_dose: prox == null ? null : dia(em(prox, 0)), lote, profissional_id: camila.id, profissional_nome: camila.nome, obs: null }));
  vac('Thor', 'V10 (múltipla)', -350, 15, 'V10-8841'); vac('Thor', 'Antirrábica', -350, 15, 'AR-2290'); vac('Luna', 'V10 (múltipla)', -330, 35, 'V10-8841'); vac('Mel', 'Antirrábica', -360, 5, 'AR-2290'); vac('Bob', 'V10 (múltipla)', -340, 25, 'V10-8841'); vac('Billy', 'Gripe canina', -355, 10, 'GC-1177'); vac('Cacau', 'V10 (múltipla)', -362, 3, 'V10-8841'); vac('Mia', 'V4 felina', -300, 65, 'V4-3310');
  vac('Tina', 'Antirrábica', -350, 20, 'AR-2290'); vac('Zeus', 'V10 (múltipla)', -200, 165, 'V10-8841'); vac('Loki', 'Antirrábica', -359, 6, 'AR-2290'); vac('Nina', 'V10 (múltipla)', -90, 275, 'V10-8841');
  T.receitas.push(base({ pet_id: pn('Thor').id, atendimento_id: null, data: dia(em(-20, 0)), profissional_id: camila.id, profissional_nome: camila.nome, crmv: camila.crmv, itens: [{ medicamento: 'Cetamina', concentracao: '50 mg/mL', quantidade: '1 frasco', posologia: 'Conforme protocolo clínico.', controlado: true }], controlado: true, uso_continuo: false, numero_notificacao: null, validade_ate: dia(em(10, 0)), orientacoes: null }));
  T.receitas.push(base({ pet_id: pn('Thor').id, atendimento_id: null, data: dia(em(-20, 0)), profissional_id: camila.id, profissional_nome: camila.nome, crmv: camila.crmv, itens: [{ medicamento: 'Otomax (gotas otológicas)', concentracao: '', quantidade: '1 frasco', posologia: '5 gotas em cada ouvido, 2 vezes ao dia, por 10 dias.', controlado: false }], controlado: false, uso_continuo: false, numero_notificacao: null, validade_ate: null, orientacoes: 'Limpar o ouvido antes de aplicar.' }));
  // pacotes e assinaturas
  T.pacotes = [['Pacote 4 banhos (cães até 15 kg)', 4, 159.9, false], ['Pacote 4 banhos (cães de 15 a 30 kg)', 4, 199.9, false], ['Pacote mensal (1 banho por mês)', 1, 59.9, true]].map(([nome, creditos, preco, recorrente]) => base({ nome, creditos, preco, recorrente, descricao: null, ativo: true }));
  T.assinaturas_pet = []; T.cobrancas = [];
  const as = (n, pk, usados, prox, status = 'ativa') => { const p = pn(n), k = T.pacotes[pk]; const a = base({ pet_id: p.id, tutor_id: p.tutor_id, pacote_id: k.id, nome: k.nome, creditos_total: k.creditos, creditos_usados: usados, valor: k.preco, recorrente: k.recorrente, proxima_cobranca: prox, status }); T.assinaturas_pet.push(a); if (prox) T.cobrancas.push(base({ assinatura_id: a.id, vencimento: prox, valor: k.preco, status: 'pendente', pago_em: null, forma: 'pix' })); };
  as('Luna', 2, 0, dia(em(4, 0))); as('Thor', 1, 2, dia(em(7, 0))); as('Nina', 0, 2, dia(em(12, 0)));
  // histórico de vendas (6 meses): receita por área, comissão e estoque coerentes
  T.vendas = []; T.venda_itens = []; T.comissoes = []; T.estoque_mov = []; T.despesas = []; T.caixas = []; T.lembretes = [];
  const servicoItem = (x, p, prf) => { const q = preco2(x, p); return { tipo: 'servico', servico_id: x.id, descricao: `${x.nome} (${p.porte}/${p.pelagem})`, area: x.area, qtd: 1, preco: q.preco, profissional_id: prf.id }; };
  for (let dd = 185; dd >= 0; dd--) {
    const d = new Date(hoje0); d.setDate(d.getDate() - dd); if (d.getDay() === 0) continue; const n = dd === 0 ? 5 : 7 + Math.floor(rnd() * 8);
    for (let k = 0; k < n; k++) {
      const p = pick(T.pets), tipo = rnd(); const itens = [];
      if (tipo < 0.34) itens.push({ tipo: 'servico', servico_id: consulta.id, descricao: 'Consulta', area: 'clinica', qtd: 1, preco: 160, profissional_id: pick([camila, rafael]).id }, ...(rnd() < 0.4 ? [{ tipo: 'produto', produto_id: prod('Vermífugo').id, qtd: 1 }] : []));
      else if (tipo < 0.68) itens.push(servicoItem(pick([banho, bt, tosaH]), p, pick([joao, anap])), ...(rnd() < 0.3 ? [{ tipo: 'produto', produto_id: prod('Shampoo').id, qtd: 1 }] : []));
      else itens.push({ tipo: 'produto', produto_id: pick([prod('Ração Premium'), prod('Ração Gatos'), prod('Coleira'), prod('Petisco'), prod('Brinquedo'), prod('Areia')]).id, qtd: 1 + Math.floor(rnd() * 2), profissional_id: paula.id });
      const quando = new Date(d); quando.setHours(Math.min(agora.getHours(), 8 + Math.floor(rnd() * 9)), Math.floor(rnd() * 60), 0, 0); if (dd === 0 && quando > agora) quando.setTime(agora.getTime() - 60000 * (k + 1));
      lancarVenda(db, { tutor: p.tutor_id, pet: p.id, forma: pick(['pix', 'pix', 'credito', 'debito', 'dinheiro']), itens: itens.map((i) => ({ ...i, preco: i.preco ?? Number(prod2(i.produto_id).preco) })), quando });
    }
  }
  function prod2(id) { return T.produtos.find((x) => x.id === id); }
  T.produtos.forEach((p) => { p.estoque = ({ 'Ração Premium Adultos 10 kg': 3, 'Shampoo PetCare 500 mL': 5, 'Coleira Antipulgas': 12, 'Vermífugo Canino (2 comp.)': 20 })[p.nome] ?? 9 + Math.floor(rnd() * 20); });
  // lotes de validade: cada produto em dois lotes; o que vence antes sai primeiro (FIFO por validade)
  T.lotes = []; T.produtos.forEach((p, ip) => { const tot = Math.max(0, Number(p.estoque)); if (!tot) return; const a1 = Math.ceil(tot / 2), a2 = tot - a1; const v1 = p.validade || dia(em(60 + ip * 9, 0));
    T.lotes.push(base({ produto_id: p.id, lote: 'L' + (100 + ip) + 'A', validade: v1, entrada: dia(em(-30, 0)), saldo: a1 })); if (a2 > 0) T.lotes.push(base({ produto_id: p.id, lote: 'L' + (100 + ip) + 'B', validade: dia(em(300 + ip * 5, 0)), entrada: dia(em(-10, 0)), saldo: a2 })); });
  for (let m = 0; m <= 6; m++) { const d = new Date(agora.getFullYear(), agora.getMonth() - m, 5); [['geral', 'Aluguel', 4200], ['geral', 'Energia e água', 890], ['geral', 'Contador e sistemas', 650], ['clinica', 'Material de consumo', 1900 + Math.floor(rnd() * 400)], ['clinica', 'Salários da clínica', 7600], ['banho', 'Salários do banho e tosa', 5600], ['banho', 'Produtos de banho', 820 + Math.floor(rnd() * 200)], ['loja', 'Salário do balcão', 2100]].forEach(([ar, ds, v]) => T.despesas.push(base({ area: ar, descricao: ds, categoria: null, valor: v, data: dia(d) }))); }
  // margem de exemplo: em cada mês o resultado final fica entre 15% e 30% da receita. As despesas do mês são acertadas sobre a receita e o custo daquele mês (o mês atual conta só até hoje).
  const mesDe = (s) => { const x = new Date(s); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); };
  const MARGEM_EXEMPLO = [0.22, 0.27, 0.18, 0.24, 0.29, 0.2, 0.25]; // índice 0 = mês atual, 6 = seis meses atrás
  const vendaPaga = {}; T.vendas.forEach((v) => { vendaPaga[v.id] = v.status === 'paga'; });
  const porMes = {}; const mesAcum = (k) => (porMes[k] ||= { r: 0, c: 0 });
  T.vendas.filter((v) => v.status === 'paga').forEach((v) => { mesAcum(mesDe(v.data)).r += Number(v.total); });
  T.venda_itens.filter((i) => vendaPaga[i.venda_id]).forEach((i) => { const v = T.vendas.find((x) => x.id === i.venda_id); mesAcum(mesDe(v.data)).c += i.qtd * i.custo_unit; });
  T.comissoes.forEach((c) => { mesAcum(mesDe(c.data)).c += Number(c.valor); });
  MARGEM_EXEMPLO.forEach((alvoPct, m) => {
    const k = mesDe(new Date(agora.getFullYear(), agora.getMonth() - m, 5)); const a = porMes[k] || { r: 0, c: 0 };
    const linhas = T.despesas.filter((d) => d.data.slice(0, 7) === k); const atual = linhas.reduce((s, d) => s + Number(d.valor), 0);
    const devia = a.r - a.c - alvoPct * a.r;
    if (atual > 0 && devia > 0) linhas.forEach((d) => { d.valor = Math.round(Number(d.valor) * (devia / atual) * 100) / 100; });
  });
  T.caixas.push(base({ aberto_em: iso(em(0, 8, 0)), valor_abertura: 200, fechado_em: null, valor_fechamento: null, obs: null }));
  T.config = [{ espaco: ESP, nome: 'Clínica Vet Amora (exemplo)', chave_pix: 'exemplo@exemplo.invalid', cidade: 'EXEMPLO', telefone: '16999990000', endereco: 'Rua das Acácias, 120', responsavel: 'Dra. Camila Mendes', crmv: 'CRMV-SP 12345', mensagens: {}, taxas: { credito: '3.5', debito: '1.9', pix: '0' }, comissao_padrao: 0, ultima_exportacao: null, criado: iso(new Date()) }];
  // contas a pagar: vencidas, para hoje, nos próximos 7 dias, depois, e uma que se repete todo mês
  [['Conta de energia (atrasada)', 'geral', 486.9, -4], ['Fornecedor de ração', 'loja', 2140, -1], ['Manutenção do ar-condicionado', 'clinica', 380, 0], ['Internet e telefone', 'geral', 189.9, 3], ['Aluguel do próximo mês', 'geral', 4200, 20]]
    .forEach(([descricao, area, valor, dd]) => T.despesas.push(base({ descricao, area, valor, data: dia(em(dd, 0)), vencimento: dia(em(dd, 0)), paga: false })));
  const assinatura = base({ descricao: 'Assinatura do sistema de gestão', area: 'geral', valor: 149.9, data: dia(em(6, 0)), vencimento: dia(em(6, 0)), paga: false, repetir: true }); T.despesas.push(assinatura);
  [['Luna', 'confirmacao'], ['Thor', 'vacina'], ['Mel', 'lembrete']].forEach(([n, tipo], i) => T.lembretes.push(base({ tutor_id: pn(n).tutor_id, pet_id: pn(n).id, agenda_id: null, tipo, texto: 'Mensagem de exemplo', criado: iso(em(-i, 9, 10)) })));
  // equipe do espaço: o dono tem a função fixa; as outras pessoas guardam a função em permissoes.quiron_funcao
  T.nexo_membros = [{ usuario: 'demo', email: 'demo@exemplo.invalid', papel: 'dono', permissoes: null }, { usuario: 'demo-camila', email: 'camila.mendes@exemplo.invalid', papel: 'membro', permissoes: { quiron_funcao: 'veterinario' } },
    { usuario: 'demo-joao', email: 'joao.silva@exemplo.invalid', papel: 'membro', permissoes: { quiron_funcao: 'banho' } }, { usuario: 'demo-paula', email: 'paula.ribeiro@exemplo.invalid', papel: 'membro', permissoes: { quiron_funcao: 'balcao' } }];
  seedNotas(db);
  Object.values(T).forEach((arr) => arr.forEach((r) => { if (!r.espaco) r.espaco = ESP; }));
  mais(T, 'estoque_mov');
}
export const DEMO_TUTOR_LINK = (db) => db.T.tutores[0].token;
