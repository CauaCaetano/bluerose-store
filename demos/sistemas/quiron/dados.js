// Quíron · dados: conexão (real ou demonstração), cache em memória e gravação. Só a chave publicável vai ao navegador;
// quem protege cada linha é o banco (RLS por espaço, via nexo_membros).
import { toast } from './util.js?v=2';

export const S = { funcao: 'dono', sb: null, demo: false, espaco: null, espacoNome: '', plano: 'completo', usuario: null, cfg: {}, D: {} };
export const TABELAS = ['tutores', 'pets', 'profissionais', 'servicos', 'tabela_banho', 'pacotes', 'assinaturas_pet', 'cobrancas', 'agenda', 'vacinas', 'produtos', 'vendas', 'comissoes', 'lembretes', 'caixas'];
export const tem = (area) => (area === 'clinica' ? ['clinica', 'completo'] : area === 'banho' ? ['banho', 'completo'] : [S.plano]).includes(S.plano);
export const FUNCOES = { dono: 'Dono', veterinario: 'Veterinário', banho: 'Banho e tosa', balcao: 'Balcão' };
// o servidor confere de verdade (RLS); aqui só se escondem telas que a pessoa não pode abrir
export const pode = (rec) => (rec === 'prontuario' ? ['dono', 'veterinario'].includes(S.funcao) : rec === 'dre' ? S.funcao === 'dono' : rec === 'equipe' ? S.funcao === 'dono' : true);
export const NOME_PLANO = { banho: 'Banho e Loja', clinica: 'Clínica', completo: 'Completo' };
export const PRECO_PLANO = { banho: 119, clinica: 219, completo: 349 };

export function erroAmigavel(e) {
  const m = String(e?.message || e || '');
  if (/row-level security|permission denied/i.test(m)) return 'O seu plano não inclui esta função (ou você não tem acesso a esta empresa).';
  if (/foreign key/i.test(m)) return 'Há cadastros ligados a este item. Arquive em vez de apagar.';
  if (/duplicate key/i.test(m)) return 'Esse registro já existe.';
  if (/violates check constraint/i.test(m)) return 'Algum campo está fora do limite permitido. Confira os valores.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem internet agora. Confira a conexão e tente de novo.';
  return m || 'Não foi possível concluir.';
}
const ok = (r) => { if (r.error) throw new Error(erroAmigavel(r.error)); return r.data; };

async function todas(t, ajustar) {
  const out = []; // o banco devolve até 1000 linhas por pedido: busca em páginas
  for (let a = 0; ; a += 1000) {
    let q = S.sb.from('quiron_' + t).select('*').eq('espaco', S.espaco);
    if (ajustar) q = ajustar(q);
    const r = ok(await q.range(a, a + 999));
    out.push(...r); if (r.length < 1000) break;
  }
  return out;
}
export const buscar = todas;

export async function carregar() {
  const d0 = new Date(); d0.setDate(d0.getDate() - 70); const d1 = new Date(); d1.setDate(d1.getDate() - 400);
  const ini = new Date(d0.getFullYear(), d0.getMonth(), 1).toISOString();
  const cfg = await S.sb.from('quiron_config').select('*').eq('espaco', S.espaco).maybeSingle();
  S.cfg = ok(cfg) || {}; S.cfg.mensagens = S.cfg.mensagens || {};
  const [tutores, pets, profissionais, servicos, tabela_banho, pacotes, assinaturas_pet, cobrancas, agenda, vacinas, produtos, vendas, comissoes, lembretes, caixas, protocolos, espera, exames, arquivos, internacoes, internacao_itens, termos] = await Promise.all([
    todas('tutores', (q) => q.order('nome')), todas('pets', (q) => q.order('nome')), todas('profissionais', (q) => q.order('nome')), todas('servicos', (q) => q.order('nome')),
    todas('tabela_banho'), todas('pacotes', (q) => q.order('nome')), todas('assinaturas_pet', (q) => q.order('criado', { ascending: false })),
    todas('cobrancas', (q) => q.neq('status', 'cancelada').order('vencimento')), todas('agenda', (q) => q.gte('inicio', d1.toISOString()).order('inicio')),
    todas('vacinas', (q) => q.order('aplicada_em', { ascending: false })), todas('produtos', (q) => q.order('nome')),
    todas('vendas', (q) => q.gte('data', ini).order('data', { ascending: false })), todas('comissoes', (q) => q.gte('data', ini)),
    todas('lembretes', (q) => q.order('criado', { ascending: false }).limit(300)), todas('caixas', (q) => q.order('aberto_em', { ascending: false }).limit(5)),
    todas('protocolos'), todas('espera', (q) => q.neq('status', 'cancelado').order('criado')), todas('exames', (q) => q.order('pedido_em', { ascending: false })), todas('arquivos', (q) => q.order('criado', { ascending: false })),
    todas('internacoes', (q) => q.order('entrada_em', { ascending: false })), todas('internacao_itens', (q) => q.order('horario')), todas('termos', (q) => q.order('criado', { ascending: false })),
  ]);
  S.D = { tutores, pets, profissionais, servicos, tabela_banho, pacotes, assinaturas_pet, cobrancas, agenda, vacinas, produtos, vendas, comissoes, lembretes, caixas, protocolos, espera, exames, arquivos, internacoes, internacao_itens, termos };
}

// gravação: grava no banco e espelha no cache (as telas leem sempre do cache)
export async function inserir(t, linha, { cache = true } = {}) {
  const r = ok(await S.sb.from('quiron_' + t).insert({ ...linha, espaco: S.espaco }).select().single());
  if (cache && S.D[t]) S.D[t].push(r); return r;
}
export async function alterar(t, id, patch) {
  const r = ok(await S.sb.from('quiron_' + t).update(patch).eq('id', id).eq('espaco', S.espaco).select().single());
  const i = (S.D[t] || []).findIndex((x) => x.id === id); if (i >= 0) S.D[t][i] = r; return r;
}
export async function apagar(t, id) {
  ok(await S.sb.from('quiron_' + t).delete().eq('id', id).eq('espaco', S.espaco));
  if (S.D[t]) S.D[t] = S.D[t].filter((x) => x.id !== id);
}
export async function rpc(nome, args) { return ok(await S.sb.rpc(nome, args)); }
export async function salvarConfig(patch) {
  const r = ok(await S.sb.from('quiron_config').upsert({ espaco: S.espaco, ...patch }, { onConflict: 'espaco' }).select().single());
  S.cfg = { ...r, mensagens: r.mensagens || {} }; return S.cfg;
}
export function falha(e) { toast(erroAmigavel(e), 'erro'); }

// atalhos de leitura
export const porId = (t, id) => (S.D[t] || []).find((x) => x.id === id);
export const pet = (id) => porId('pets', id);
export const tutor = (id) => porId('tutores', id);
export const prof = (id) => porId('profissionais', id);
export const servico = (id) => porId('servicos', id);
export const nomeProf = (id) => prof(id)?.nome || '';
export const petsDoTutor = (id) => S.D.pets.filter((p) => p.tutor_id === id);
export const preco = (servicoId, p) => { // preço e duração do serviço de banho por porte e pelagem do pet
  const sv = servico(servicoId); if (!sv) return { preco: 0, duracao: 30 };
  if (sv.usa_tabela && p) {
    const l = S.D.tabela_banho.find((x) => x.servico_id === servicoId && x.porte === (p.porte || 'medio') && x.pelagem === (p.pelagem || 'curta'));
    if (l) return { preco: Number(l.preco), duracao: l.duracao_min };
  }
  return { preco: Number(sv.preco || 0), duracao: sv.duracao_min };
};
export const creditosDoPet = (petId) => S.D.assinaturas_pet.filter((a) => a.pet_id === petId && a.status === 'ativa' && a.creditos_usados < a.creditos_total);
