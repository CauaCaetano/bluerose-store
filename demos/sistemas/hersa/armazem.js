// =============================================================
// Hersa · armazém do aparelho (IndexedDB) e fila de envio
// -------------------------------------------------------------
// O estado da empresa continua no localStorage (conta-nuvem.js).
// Aqui fica o que é grande ou precisa sobreviver sem sinal:
//   trajetos  {vooId, bytes (gzip ou json), gzip, hash, pontos, bbox, caminho, sha256, enviado}
//   anexos    {id, bytes, mime, nome, caminho, sha256, enviado}
//   previsao  {fazendaId, baixadaEm, horas[]}
//   agrofit   {versao, itens}
//   fila      {id, tipo, chave, dados, prioridade, ordem, tentativas, esperaAte, erro, erroTipo, parado, depende[]}
//   recibos   {id, tipo, ...}  resultados que o app ainda não guardou no estado
// Ordem da fila: prioridade (trajeto/anexo antes de lacre, lacre antes de link)
// e depois a ordem de chegada. Um lacre nunca sai antes dos arquivos que ele cita.
// Item só sai da fila depois de enviado: fechar o navegador no meio não perde nada.
// Sem dependência de window: roda no navegador e no Node (com um IndexedDB de teste).
// =============================================================

export const VERSAO_BANCO = 1;
export const LOJAS = { trajetos: 'vooId', anexos: 'id', previsao: 'fazendaId', agrofit: 'versao', fila: 'id', recibos: 'id', meta: 'chave' };
export const PRIORIDADE = { trajeto: 1, anexo: 1, lacre: 2, link: 3, 'resposta-aplicada': 3 };
export const ESPERA_MIN = 5000;          // 1ª nova tentativa em 5 s
export const ESPERA_MAX = 10 * 60e3;     // teto do recuo: 10 min
export const ESPERA_PERMISSAO = 10 * 60e3; // plano vencido / só leitura: tenta de novo a cada 10 min (ou ao voltar para a aba)

const req = (r) => new Promise((ok, falha) => { r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
const fimTx = (tx) => new Promise((ok, falha) => { tx.oncomplete = () => ok(); tx.onerror = () => falha(tx.error); tx.onabort = () => falha(tx.error || new Error('transação abortada')); });

/** Espera antes da próxima tentativa (recuo exponencial com variação de ±20%). */
export function esperaPara(tentativas, erroTipo, sorteio = Math.random) {
  if (erroTipo === 'permissao' || erroTipo === 'config') return ESPERA_PERMISSAO;
  const base = Math.min(ESPERA_MAX, ESPERA_MIN * 2 ** Math.max(0, tentativas - 1));
  return Math.round(Math.min(ESPERA_MAX, base * (0.8 + 0.4 * sorteio())));
}

/** Caminho sem a pasta do espaço (uuid/), para comparar dependências. */
export const caminhoRelativo = (c) => String(c || '').replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\//i, '');

export function criarArmazem({ idb = globalThis.indexedDB, nome = 'hersa', agora = () => Date.now(), sorteio = Math.random } = {}) {
  let aberto = null, contador = 0;
  const ouvintes = new Set();
  const avisar = () => ouvintes.forEach((f) => { try { f(); } catch { /* ouvinte com erro não para a fila */ } });

  function abrir() {
    if (aberto) return aberto;
    if (!idb) return Promise.reject(new Error('Este navegador não tem IndexedDB: os voos sem sinal não podem ser guardados.'));
    aberto = new Promise((ok, falha) => {
      const r = idb.open(nome, VERSAO_BANCO);
      r.onupgradeneeded = () => {
        const db = r.result;
        for (const [loja, chave] of Object.entries(LOJAS)) if (!db.objectStoreNames.contains(loja)) db.createObjectStore(loja, { keyPath: chave });
      };
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => { db.close(); aberto = null; };
        ok(db);
      };
      r.onerror = () => { aberto = null; falha(r.error); };
      r.onblocked = () => { /* outra aba com versão antiga: espera ela fechar */ };
    });
    return aberto;
  }
  async function tx(lojas, modo, fn) {
    const db = await abrir();
    const t = db.transaction(lojas, modo);
    const fim = fimTx(t);
    const res = await fn(t);
    await fim;
    return res;
  }

  // ---------------------------------------------------------- genérico
  const guardar = (loja, valor) => tx([loja], 'readwrite', (t) => req(t.objectStore(loja).put(valor))).then(() => valor);
  const ler = (loja, chave) => tx([loja], 'readonly', (t) => req(t.objectStore(loja).get(chave)));
  const listar = (loja) => tx([loja], 'readonly', (t) => req(t.objectStore(loja).getAll()));
  const apagar = (loja, chave) => tx([loja], 'readwrite', (t) => req(t.objectStore(loja).delete(chave)));

  // ---------------------------------------------------------- fila
  /**
   * Põe um item na fila. Com `chave`, um item pendente do mesmo tipo e mesma chave
   * é atualizado (não duplica): reenfileirar o mesmo lacre ou link é seguro.
   * @param {{tipo:string, chave?:string, dados?:any, depende?:string[], parado?:boolean, erro?:string}} item
   */
  async function enfileirar(item) {
    if (!item || !PRIORIDADE[item.tipo]) throw new Error(`Tipo de item desconhecido na fila: ${item && item.tipo}`);
    const novo = await tx(['fila'], 'readwrite', async (t) => {
      const loja = t.objectStore('fila');
      const todos = await req(loja.getAll());
      const igual = item.chave ? todos.find((x) => x.tipo === item.tipo && x.chave === item.chave) : null;
      const v = igual
        ? { ...igual, dados: item.dados, depende: (item.depende || []).map(caminhoRelativo), tentativas: 0, esperaAte: 0, erro: item.erro || null, erroTipo: item.parado ? 'recusado' : null, parado: !!item.parado }
        : {
          id: `f-${agora().toString(36)}-${Math.floor(sorteio() * 1e9).toString(36)}`,
          tipo: item.tipo, chave: item.chave || null, dados: item.dados ?? null,
          prioridade: PRIORIDADE[item.tipo], ordem: agora() * 1000 + (contador++ % 1000), criado: agora(),
          tentativas: 0, esperaAte: 0, erro: item.erro || null, erroTipo: item.parado ? 'recusado' : null, parado: !!item.parado,
          depende: (item.depende || []).map(caminhoRelativo),
        };
      await req(loja.put(v));
      return v;
    });
    avisar();
    return novo;
  }

  const ordenar = (a, b) => a.prioridade - b.prioridade || a.ordem - b.ordem || (a.id < b.id ? -1 : 1);
  /** Itens cujo arquivo ainda não subiu (bloqueiam o lacre que os cita). */
  const arquivosPendentes = (todos) => new Set(todos.filter((x) => x.tipo === 'trajeto' || x.tipo === 'anexo').map((x) => caminhoRelativo(x.chave)));

  /** Próximo item pronto para envio, ou null. */
  async function proximo() {
    const todos = await listar('fila');
    const pend = arquivosPendentes(todos), t = agora();
    return todos
      .filter((x) => !x.parado && (x.esperaAte || 0) <= t)
      .filter((x) => !(x.depende || []).some((c) => pend.has(c)))
      .sort(ordenar)[0] || null;
  }
  /** Toda a fila, na ordem de envio. */
  const pendentes = async () => (await listar('fila')).sort(ordenar);

  /** Tira o item da fila; com `recibo`, grava o resultado na mesma transação (não se perde entre uma coisa e outra). */
  async function concluir(id, recibo) {
    await tx(recibo ? ['fila', 'recibos'] : ['fila'], 'readwrite', async (t) => {
      if (recibo) await req(t.objectStore('recibos').put(recibo));
      await req(t.objectStore('fila').delete(id));
    });
    avisar();
  }
  /**
   * Registra a falha. O item continua na fila sempre.
   * erroTipo: 'rede' | 'servidor' | 'permissao' | 'config' | 'recusado' (recusado = para de tentar sozinho até `retomar`).
   */
  async function falhou(id, erro, erroTipo = 'rede') {
    const v = await tx(['fila'], 'readwrite', async (t) => {
      const loja = t.objectStore('fila');
      const x = await req(loja.get(id));
      if (!x) return null;
      x.tentativas = (x.tentativas || 0) + 1;
      x.erro = String((erro && erro.message) || erro || 'erro').slice(0, 300);
      x.erroTipo = erroTipo;
      x.parado = erroTipo === 'recusado';
      x.esperaAte = agora() + esperaPara(x.tentativas, erroTipo, sorteio);
      await req(loja.put(x));
      return x;
    });
    avisar();
    return v;
  }
  /** Libera a espera (voltou o sinal, ou o usuário tocou em "tentar agora"). Com `parados`, retoma também os recusados. */
  async function retomar({ parados = false, id = null } = {}) {
    await tx(['fila'], 'readwrite', async (t) => {
      const loja = t.objectStore('fila');
      for (const x of await req(loja.getAll())) {
        if (id && x.id !== id) continue;
        if (x.parado && !parados && !id) continue;
        if (!x.esperaAte && !x.parado) continue;
        x.esperaAte = 0; x.parado = false;
        await req(loja.put(x));
      }
    });
    avisar();
  }

  /** Contagem por tipo e o pior erro, para a faixa "esperando sinal". */
  async function contar() {
    const todos = await listar('fila');
    const porTipo = {}; let permissao = 0, recusados = 0, config = 0;
    for (const x of todos) {
      porTipo[x.tipo] = (porTipo[x.tipo] || 0) + 1;
      if (x.erroTipo === 'permissao') permissao++;
      if (x.erroTipo === 'config') config++;
      if (x.parado) recusados++;
    }
    const ultimoErro = todos.filter((x) => x.erro).sort((a, b) => b.esperaAte - a.esperaAte)[0];
    return { total: todos.length, porTipo, permissao, config, recusados, erro: ultimoErro ? ultimoErro.erro : null };
  }

  return {
    abrir, guardar, ler, listar, apagar,
    enfileirar, proximo, pendentes, concluir, falhou, retomar, contar,
    aoMudar: (f) => { ouvintes.add(f); return () => ouvintes.delete(f); },
    fechar: async () => { if (aberto) { const db = await aberto; db.close(); aberto = null; } },
  };
}

// ---------------------------------------------------------- utilidades de arquivo
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
export async function sha256Bytes(bytes) {
  if (!globalThis.crypto || !globalThis.crypto.subtle) throw new Error('Este endereço não é seguro (precisa https): o aparelho não consegue calcular o código do arquivo.');
  return hex(await crypto.subtle.digest('SHA-256', bytes));
}
export const sha256Texto = (txt) => sha256Bytes(new TextEncoder().encode(txt));

/** gzip com CompressionStream; sem suporte (Safari antigo), devolve null e o arquivo sobe sem compressão. */
export async function comprimir(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export async function descomprimir(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** Resumo do trajeto: [[lat, lon], ...] → {pontos, bbox:[minLat, minLon, maxLat, maxLon]}. */
export function resumoLinha(linha) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of linha) { const [la, lo] = p; if (la < a) a = la; if (lo < b) b = lo; if (la > c) c = la; if (lo > d) d = lo; }
  return { pontos: linha.length, bbox: linha.length ? [a, b, c, d] : null };
}
