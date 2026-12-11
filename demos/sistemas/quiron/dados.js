// Quíron · dados: conexão (real ou demonstração), cache em memória e gravação. Só a chave publicável vai ao navegador;
// quem protege cada linha é o banco (RLS por espaço, via nexo_membros).
import { toast } from './util.js?v=13';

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
  if (/row-level security|permission denied/i.test(m)) return 'Não foi possível gravar. Confira se a mensalidade está em dia, se o plano inclui esta função e se o seu perfil permite. O PDV e a exportação continuam funcionando.';
  if (/foreign key/i.test(m)) return 'Há cadastros ligados a este item. Arquive em vez de apagar.';
  if (/duplicate key/i.test(m)) return 'Esse registro já existe.';
  if (/violates check constraint/i.test(m)) return 'Algum campo está fora do limite permitido. Confira os valores.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem internet agora. Confira a conexão e tente de novo.';
  return m || 'Não foi possível concluir.';
}
const ok = (r) => { if (r.error) throw new Error(erroAmigavel(r.error)); return r.data; };

// tabelas que a função não pode ler nem chegam à tela: a lista vem vazia, sem erro (o servidor confere de novo com RLS)
const SO_PRONTUARIO = ['atendimentos', 'receitas', 'pesos', 'vacinas', 'protocolos', 'exames', 'arquivos', 'internacoes', 'internacao_itens'];
async function todas(t, ajustar) {
  if ((SO_PRONTUARIO.includes(t) && !pode('prontuario')) || (t === 'despesas' && !pode('dre'))) return [];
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
// equipe do espaço (nexo_membros): quem tem acesso e a função de cada um no Quíron. Só o dono lê a lista.
export async function membrosEspaco() { if (S.funcao !== 'dono') return []; return ok(await S.sb.from('nexo_membros').select('usuario,email,papel,permissoes').eq('espaco', S.espaco).order('email')); }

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
  const lotes = await todas('lotes', (q) => q.order('validade')); // lotes de validade: o banco mantém o saldo; o app só lê
  S.D = { tutores, pets, profissionais, servicos, tabela_banho, pacotes, assinaturas_pet, cobrancas, agenda, vacinas, produtos, vendas, comissoes, lembretes, caixas, protocolos, espera, exames, arquivos, internacoes, internacao_itens, termos, lotes };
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
// chamada que devolve o erro original (para separar falta de rede de recusa do banco)
export async function rpcBruto(nome, args) { try { return await S.sb.rpc(nome, args); } catch (e) { return { data: null, error: { message: String(e?.message || e) } }; } }
export const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
export async function salvarConfig(patch) {
  // a configuração da clínica é do dono; exportar (que só marca a data) vale para todas as funções
  if (!pode('equipe') && Object.keys(patch).some((k) => k !== 'ultima_exportacao')) throw new Error('permission denied: quiron_config');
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

// ---------------------------------------------------------------- protocolo de vacinas (SUGESTÃO: o veterinário confere antes de usar)
// A clínica pode editar o protocolo em Configurações. Sem edição, vale esta lista padrão.
export const PROTOCOLO_PADRAO = [
  { especie: 'cao', vacina: 'V10 (múltipla)', primeira_dose_dias: 45, doses_iniciais: 3, intervalo_dias: 21, reforco_dias: 365, obs: 'Série de filhote e reforço anual.' },
  { especie: 'cao', vacina: 'Antirrábica', primeira_dose_dias: 120, doses_iniciais: 1, intervalo_dias: 21, reforco_dias: 365, obs: 'Uma dose a partir dos 4 meses e reforço anual.' },
  { especie: 'cao', vacina: 'Gripe canina', primeira_dose_dias: 60, doses_iniciais: 2, intervalo_dias: 21, reforco_dias: 365, obs: 'Duas doses e reforço anual.' },
  { especie: 'cao', vacina: 'Giárdia', primeira_dose_dias: 60, doses_iniciais: 2, intervalo_dias: 21, reforco_dias: 365, obs: 'Opcional, a critério do veterinário.' },
  { especie: 'cao', vacina: 'Leishmaniose', primeira_dose_dias: 120, doses_iniciais: 3, intervalo_dias: 21, reforco_dias: 365, obs: 'Depende da região e de teste prévio.' },
  { especie: 'gato', vacina: 'V4 felina', primeira_dose_dias: 60, doses_iniciais: 3, intervalo_dias: 21, reforco_dias: 365, obs: 'Série de filhote e reforço anual.' },
  { especie: 'gato', vacina: 'Antirrábica', primeira_dose_dias: 120, doses_iniciais: 1, intervalo_dias: 21, reforco_dias: 365, obs: 'Uma dose a partir dos 4 meses e reforço anual.' },
  { especie: 'gato', vacina: 'Leucemia felina (FeLV)', primeira_dose_dias: 90, doses_iniciais: 2, intervalo_dias: 28, reforco_dias: 365, obs: 'Só depois de teste negativo.' },
];
export const protocoloPersonalizado = () => S.D.protocolos.some((x) => x.ativo);
export const protocolosDe = (especie) => { const meus = S.D.protocolos.filter((x) => x.ativo && x.especie === especie); return meus.length ? meus : protocoloPersonalizado() ? [] : PROTOCOLO_PADRAO.filter((x) => x.especie === especie); };
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const protocoloDaVacina = (especie, nome) => { const n = semAcento(nome); return protocolosDe(especie).find((x) => semAcento(x.vacina) === n) || protocolosDe(especie).find((x) => n.includes(semAcento(x.vacina).split(' ')[0])); };
const somaDias = (iso0, d) => { const x = new Date(iso0 + 'T12:00:00'); x.setDate(x.getDate() + d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export function sugerirDose(p, nome, aplicadaEm, ignorarId) {
  const pr = p && protocoloDaVacina(p.especie, nome); if (!pr || !aplicadaEm) return null;
  const mesma = S.D.vacinas.filter((v) => v.pet_id === p.id && v.id !== ignorarId && semAcento(v.nome) === semAcento(nome)); const antes = mesma.filter((v) => v.aplicada_em < aplicadaEm); const n = antes.length + 1;
  const primeira = [...antes.map((v) => v.aplicada_em), aplicadaEm].sort()[0]; const idadeDias = p.nascimento ? Math.round((new Date(primeira + 'T12:00:00') - new Date(p.nascimento + 'T12:00:00')) / 864e5) : 999;
  const serie = n < pr.doses_iniciais && idadeDias < 365;
  return serie ? { data: somaDias(aplicadaEm, pr.intervalo_dias), texto: `${n}ª dose da série inicial; a próxima fica ${pr.intervalo_dias} dias depois.` } : { data: somaDias(aplicadaEm, pr.reforco_dias), texto: `Reforço a cada ${pr.reforco_dias === 365 ? 'ano' : pr.reforco_dias + ' dias'}.` };
}

// ---------------------------------------------------------------- venda sem internet
// Guarda só ids, quantidades, preços, forma, ref (uuid) e hora. Nada de nome, telefone ou prontuário.
// Só erro de rede entra na fila; recusa do banco nunca entra (aparece na hora, como sempre).
export const ehErroDeRede = (e) => !e?.code && /failed to fetch|networkerror|load failed|network|fetch failed/i.test(String(e?.message || ''));
const chaveFila = () => `quiron-vendas-pendentes:${S.espaco}`;
export const filaVendas = () => { try { const f = JSON.parse(localStorage.getItem(chaveFila()) || '[]'); return Array.isArray(f) ? f : []; } catch (e) { return []; } };
const gravaFila = (f) => localStorage.setItem(chaveFila(), JSON.stringify(f));
export function guardarVenda(v) { gravaFila([...filaVendas(), { ...v, estado: 'espera', motivo: null }]); }
export function mudaVenda(ref, patch) { gravaFila(filaVendas().map((x) => (x.ref === ref ? { ...x, ...patch } : x))); }
export function descartarVenda(ref) { gravaFila(filaVendas().filter((x) => x.ref !== ref)); }
// os nomes dos itens vêm do cadastro carregado, na hora do envio (não ficam guardados)
export function montarVenda(v) {
  return { p_espaco: S.espaco, p_tutor: v.tutor || null, p_pet: v.pet || null, p_forma: v.forma, p_desconto: v.desconto || 0, p_agenda: v.agenda || null, p_status: 'paga', p_ref: v.ref, p_quando: v.quando,
    p_itens: v.itens.map((i) => { const x = i.produto_id ? S.D.produtos.find((y) => y.id === i.produto_id) : S.D.servicos.find((y) => y.id === i.servico_id); return { tipo: i.tipo, produto_id: i.produto_id || null, servico_id: i.servico_id || null, descricao: x?.nome || 'Item', area: x?.area || 'loja', qtd: i.qtd, preco: i.preco, profissional_id: i.profissional_id || null }; }) };
}
let enviandoFila = false;
// envia uma por vez, na ordem em que foram feitas. Sai da fila só depois da confirmação do banco.
// Rede caiu de novo: para e espera. Banco recusou: a venda fica na fila com o motivo.
export async function enviarFila() {
  const r = { enviadas: 0, recusadas: 0 };
  if (enviandoFila || !S.sb || navigator.onLine === false) return r;
  enviandoFila = true;
  try {
    for (const v of filaVendas().filter((x) => x.estado === 'espera')) {
      const res = await S.sb.rpc('quiron_vender', montarVenda(v));
      if (!res.error) { descartarVenda(v.ref); r.enviadas++; continue; }
      if (ehErroDeRede(res.error)) break;
      mudaVenda(v.ref, { estado: 'recusada', motivo: erroAmigavel(res.error) }); r.recusadas++;
    }
  } catch (e) { /* sem rede no meio do envio: a fila fica como está */ }
  finally { enviandoFila = false; }
  return r;
}

// ---------------------------------------------------------------- repetir todo mês (despesas)
// O banco não tem coluna para a série: a lista de ids fica em quiron_config.mensagens.despesas_repetir.
export const seriesDespesas = () => (Array.isArray(S.cfg.mensagens?.despesas_repetir) ? S.cfg.mensagens.despesas_repetir : []);
export const salvarSeries = (lista) => salvarConfig({ mensagens: { ...(S.cfg.mensagens || {}), despesas_repetir: lista } });
