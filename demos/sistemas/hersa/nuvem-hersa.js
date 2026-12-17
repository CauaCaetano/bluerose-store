// =============================================================
// Hersa · envio para a nuvem do que não cabe no estado
// -------------------------------------------------------------
// Processa a fila do armazem.js na ordem trajeto/anexo → lacre → link:
//   trajeto/anexo  Storage nexo-anexos/{espaco}/hersa/...   (arquivo comprimido)
//   lacre          Edge Function hersa-lacre (corpo da seção 2.3 da arquitetura)
//   link           nexo_links (tipos hersarelatorio, hersapedido, hersavizinho: o banco exige ^[a-z]{2,20}$, sem "_")
//   resposta-aplicada  nexo_link_respostas.aplicado = true
// Roda ao voltar o sinal, ao voltar para a aba e a cada 60 s. Recuo até 10 min.
// Plano vencido ou acesso só para ver: nada sai da fila; a faixa avisa e espera.
// Define window.hersaFila (contrato com lacre.js e com a casca).
// =============================================================
import { criarArmazem, sha256Bytes, sha256Texto, comprimir, descomprimir, resumoLinha, caminhoRelativo } from './armazem.js';

export const BALDE = 'nexo-anexos';
export const LIMITE_ARQUIVO = 5 * 1024 * 1024;   // limite do bucket
export const LIMITE_LACRE = 200 * 1024;          // limite da hersa-lacre
export const LIMITE_LINK = 200 * 1024;
export const INTERVALO = 60e3;
const TIPOS_LINK = ['hersarelatorio', 'hersapedido', 'hersavizinho'];
// nome antigo com "_" (hersa_pedido) ainda pode estar na fila de algum aparelho: vira o nome que o banco aceita
export const tipoLink = (t) => String(t || '').replace(/_/g, '');
const ROTULO = { trajeto: ['voo', 'voos'], anexo: ['arquivo', 'arquivos'], lacre: ['lacre', 'lacres'], link: ['link', 'links'] };

const limparNome = (s) => String(s || 'arquivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'arquivo';
const limparId = (s) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
const MIME_EXT = { kml: 'application/vnd.google-earth.kml+xml', kmz: 'application/vnd.google-earth.kmz', csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', zip: 'application/zip', json: 'application/json', geojson: 'application/geo+json', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const paraBytes = async (x) => (x instanceof Uint8Array ? x : x instanceof ArrayBuffer ? new Uint8Array(x) : new Uint8Array(await x.arrayBuffer()));

/** Token opaco de 32 caracteres base64url (192 bits), aceito por nexo_portal_ler. */
export function tokenNovo() {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Classifica o erro do supabase-js: rede | servidor | permissao | config | recusado. */
export function classificarErro(e) {
  if (!e) return 'rede';
  const st = Number(e.status || e.statusCode || (e.context && e.context.status) || 0);
  const msg = String(e.message || e.error || e.msg || e);
  if (st === 401 || st === 403 || e.code === '42501' || /row-level security|permission denied|not authorized|sem_permissao|plano|so_leitura|só para ver/i.test(msg)) return 'permissao';
  if (st === 415 || /mime type|not supported/i.test(msg)) return 'config';
  if (st === 400 || st === 409 || st === 413 || st === 422) return 'recusado';
  if (st >= 500) return 'servidor';
  return 'rede';
}

const lista = (porTipo) => {
  const partes = Object.keys(ROTULO).filter((t) => porTipo[t]).map((t) => `${porTipo[t]} ${ROTULO[t][porTipo[t] === 1 ? 0 : 1]}`);
  return partes.length <= 1 ? partes.join('') : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`;
};
/** Texto da faixa. null = faixa escondida. */
export function textoFaixa(c, online) {
  const l = lista(c.porTipo || {});
  if (!l) return null;
  if (c.permissao) return { nivel: 'permissao', texto: `${l} guardados neste aparelho. Não sobem porque o plano da empresa não está ativo ou o seu acesso é só para ver. Quando regularizar, sobem sozinhos.` };
  if (c.recusados) return { nivel: 'erro', texto: `O servidor recusou ${c.recusados === 1 ? '1 item' : `${c.recusados} itens`}${c.erro ? ` (${c.erro})` : ''}. ${l} continuam guardados neste aparelho.`, botao: 'Tentar de novo' };
  if (!online) return { nivel: 'offline', texto: `Sem sinal. ${l} esperando para subir.` };
  if (c.config) return { nivel: 'erro', texto: `${l} esperando: o servidor ainda não aceita este tipo de arquivo. Ficam guardados neste aparelho.` };
  return { nivel: 'enviando', texto: `Enviando ${l}.`, botao: c.erro ? 'Tentar agora' : null };
}

/**
 * @param {object} o
 * @param {ReturnType<typeof criarArmazem>} o.armazem
 * @param {() => Promise<any>} o.cliente   cliente supabase (window.veltriaCliente)
 * @param {() => ({espaco:string}|null)} o.conta  null = demonstração (nada sobe)
 * @param {() => boolean} [o.online]
 * @param {() => boolean} [o.soLeitura]
 * @param {boolean} [o.autoEnvio]  false = só envia quando chamarem processar() (testes)
 */
export function criarNuvem({ armazem, cliente, conta, online = () => true, soLeitura = () => false, raiz = '', autoEnvio = true }) {
  const ouvintes = new Map(); // tipo de recibo → função do app
  let rodando = null, ultimoStatus = null;
  const mudou = new Set();
  const notificar = async () => {
    const c = await armazem.contar();
    ultimoStatus = { ...c, online: online(), faixa: textoFaixa(c, online()) };
    mudou.forEach((f) => { try { f(ultimoStatus); } catch { /* ignora */ } });
    if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('hersa:fila', { detail: ultimoStatus }));
    return ultimoStatus;
  };
  armazem.aoMudar(() => { notificar().catch(() => {}); });

  const pasta = (rel) => { const c = conta(); return `${c.espaco}/${caminhoRelativo(rel)}`; };

  // ------------------------------------------------ trajetos
  /**
   * Guarda o trajeto no aparelho (IndexedDB, comprimido) e põe na fila.
   * Devolve o que vai para o voo no estado: {hash, pontos, bbox, caminho, sha256, armazenado}.
   * hash = SHA-256 de JSON.stringify(linha) (= canon(linha) para lista de números).
   * sha256 = SHA-256 do arquivo como fica no Storage (é o que vai em anexos[] do lacre).
   */
  async function guardarTrajeto(vooId, linha) {
    const id = limparId(vooId);
    if (!id) throw new Error('Voo sem id.');
    if (!Array.isArray(linha)) throw new Error('Trajeto precisa ser uma lista de pontos [lat, lon].');
    const txt = JSON.stringify(linha), cru = new TextEncoder().encode(txt);
    const hash = await sha256Texto(txt);
    const gz = await comprimir(cru);
    const bytes = gz || cru;
    const sha256 = await sha256Bytes(bytes);
    // nome com o hash: trajeto editado vira arquivo novo e o antigo continua valendo para o lacre antigo
    const caminho = `hersa/trajetos/${id}.${hash.slice(0, 16)}.json${gz ? '.gz' : ''}`;
    const { pontos, bbox } = resumoLinha(linha);
    const grande = bytes.byteLength > LIMITE_ARQUIVO;
    await armazem.guardar('trajetos', { vooId: id, bytes, gzip: !!gz, hash, pontos, bbox, caminho, sha256, enviado: false, grande, tamanho: bytes.byteLength, guardadoEm: Date.now() });
    if (conta() && !grande) { await armazem.enfileirar({ tipo: 'trajeto', chave: caminho, dados: { vooId: id } }); pedirPersistencia(); agendar(); }
    return { hash, pontos, bbox, caminho, sha256, armazenado: true, grande };
  }
  /** Linha do trajeto guardada neste aparelho, ou null. */
  async function lerTrajeto(vooId) {
    const t = await armazem.ler('trajetos', limparId(vooId));
    if (!t) return null;
    const b = t.gzip ? await descomprimir(t.bytes) : t.bytes;
    return JSON.parse(new TextDecoder().decode(b));
  }
  /** Lê do aparelho; se não tiver, baixa do Storage (`caminho` vem de voo.trajeto.caminho) e guarda. */
  async function buscarTrajeto(vooId, caminho) {
    const local = await lerTrajeto(vooId);
    if (local) return local;
    if (!caminho || !conta()) return null;
    const sb = await cliente();
    const { data, error } = await sb.storage.from(BALDE).download(pasta(caminho));
    if (error) throw error;
    const bytes = await paraBytes(data);
    const gzip = /\.gz$/.test(caminho);
    const linha = JSON.parse(new TextDecoder().decode(gzip ? await descomprimir(bytes) : bytes));
    const txt = JSON.stringify(linha);
    await armazem.guardar('trajetos', { vooId: limparId(vooId), bytes, gzip, hash: await sha256Texto(txt), ...resumoLinha(linha), caminho: caminhoRelativo(caminho), sha256: await sha256Bytes(bytes), enviado: true, guardadoEm: Date.now() });
    return linha;
  }

  /**
   * Por que esta aplicação ainda não chegou ao servidor? Devolve frases em português (lista vazia = nada de errado, só espera o sinal).
   * Cobre: lacre acima de 200 KB (parado), trajeto acima de 5 MB (nunca sobe), item recusado pelo servidor e plano/acesso sem permissão.
   * ref = id da aplicação (ref do lacre); vooIds = ids dos voos dela.
   */
  async function motivosAplicacao(ref, vooIds) {
    const out = [], fila = await armazem.pendentes().catch(() => []);
    const mb = (b) => `${(b / 1048576).toFixed(1).replace('.', ',')} MB`;
    for (const id of vooIds || []) {
      const t = await armazem.ler('trajetos', limparId(id)).catch(() => null);
      if (t && !t.enviado && (t.grande || (t.bytes && t.bytes.byteLength > LIMITE_ARQUIVO))) out.push(`O trajeto de um voo tem ${mb(t.tamanho || t.bytes.byteLength)}, mais que o limite de 5 MB do servidor, e não sobe para a nuvem. Ele fica guardado neste aparelho.`);
    }
    const meus = fila.filter((x) => x.tipo === 'lacre' && x.dados && String(x.dados.ref) === String(ref));
    for (const x of meus) {
      if (/200 KB/.test(x.erro || '')) out.push('O registro lacrado passou de 200 KB e o servidor não aceita. Ele continua lacrado e válido neste aparelho, mas não sobe.');
      else if (x.parado) out.push(`O servidor recusou o lacre${x.erro ? ` (${x.erro})` : ''}. Toque em "Tentar de novo" na faixa do topo, ou fale com o suporte.`);
      else if (x.erroTipo === 'permissao') out.push('O plano da empresa não está ativo ou o seu acesso é só para ver. O lacre sobe quando regularizar.');
      else if (x.erroTipo === 'servidor' && x.erro) out.push(`O servidor deu erro ao receber (${x.erro}). O sistema tenta de novo sozinho.`);
    }
    const arqs = fila.filter((x) => (x.tipo === 'trajeto' || x.tipo === 'anexo') && x.parado);
    if (meus.length && arqs.length) out.push(`${arqs.length === 1 ? 'Um arquivo anexo' : `${arqs.length} arquivos anexos`} foi recusado${arqs.length === 1 ? '' : 's'} pelo servidor e o lacre espera por ${arqs.length === 1 ? 'ele' : 'eles'}.`);
    return [...new Set(out)];
  }

  // ------------------------------------------------ anexos e arquivos brutos
  /**
   * Anexo (receita escaneada, ART, apólice, foto, logo). blob até 5 MB.
   * Devolve {id, caminho, sha256, tamanho, mime} para guardar no estado.
   */
  async function guardarAnexo({ id, nome, blob, mime }) {
    const bytes = await paraBytes(blob);
    if (bytes.byteLength > LIMITE_ARQUIVO) throw new Error('Arquivo maior que 5 MB. Diminua a foto ou o PDF e tente de novo.');
    const sha256 = await sha256Bytes(bytes);
    const aid = limparId(id) || sha256.slice(0, 16);
    const tipo = mime || (blob && blob.type) || MIME_EXT[String(nome || '').split('.').pop().toLowerCase()] || 'application/octet-stream';
    const caminho = `hersa/anexos/${aid}-${limparNome(nome)}`;
    await armazem.guardar('anexos', { id: aid, bytes, mime: tipo, nome: String(nome || ''), caminho, sha256, enviado: false, guardadoEm: Date.now() });
    if (conta()) { await armazem.enfileirar({ tipo: 'anexo', chave: caminho, dados: { id: aid } }); pedirPersistencia(); agendar(); }
    return { id: aid, caminho, sha256, tamanho: bytes.byteLength, mime: tipo };
  }
  /** Arquivo do controle do drone (prova de origem). Acima de 5 MB não guarda e avisa. */
  async function guardarBruto(blob, ext) {
    const bytes = await paraBytes(blob);
    const sha256 = await sha256Bytes(bytes);
    const e = limparId(String(ext || 'bin').toLowerCase()) || 'bin';
    if (bytes.byteLength > LIMITE_ARQUIVO) return { guardado: false, sha256, motivo: 'Arquivo do controle maior que 5 MB: fica só o voo processado e o código do arquivo.' };
    const id = `bruto-${sha256}`, caminho = `hersa/voos-brutos/${sha256}.${e}`;
    await armazem.guardar('anexos', { id, bytes, mime: MIME_EXT[e] || 'application/octet-stream', nome: `${sha256}.${e}`, caminho, sha256, enviado: false, guardadoEm: Date.now() });
    if (conta()) { await armazem.enfileirar({ tipo: 'anexo', chave: caminho, dados: { id } }); pedirPersistencia(); agendar(); }
    return { guardado: true, id, caminho, sha256 };
  }
  async function lerAnexo(id) {
    const a = await armazem.ler('anexos', id);
    return a ? new Blob([a.bytes], { type: a.mime }) : null;
  }

  /** Todos os anexos guardados neste aparelho, para o "Exportar tudo": [{ caminho, nome, mime, bytes }]. */
  async function listarAnexos() {
    const todos = await armazem.listar('anexos');
    return todos.filter((a) => a && a.bytes).map((a) => ({ caminho: a.caminho || a.nome || a.id, nome: a.nome || '', mime: a.mime || '', bytes: a.bytes instanceof Uint8Array ? a.bytes : new Uint8Array(a.bytes) }));
  }

  // ------------------------------------------------ fila genérica (contrato com P1)
  /**
   * window.hersaFila.enfileirar({tipo:'lacre', id?, dados:{tipo:'aplicacao', ref, versao?, retrato, hashAparelho, anexos?:[{caminho, sha256}], trajetos?:[{vooId, hash}], lacradoAparelho, motivo?}})
   * `id` (ou `chave`) evita duplicar: reenfileirar o mesmo lacre só atualiza o item pendente.
   * trajetos/arquivoHash dos voos viram anexos {caminho, sha256} com os arquivos guardados neste aparelho.
   * Também aceita o lacre "achatado": {tipo:'lacre', lacreTipo:'aplicacao', ref, retrato, hashAparelho, ...}.
   * Demonstração (sem conta): não guarda nada e devolve {demo:true}.
   */
  async function enfileirar(item) {
    if (!item || !item.tipo) throw new Error('Item sem tipo.');
    if (!conta()) return { demo: true, id: null };
    if (item.tipo === 'lacre') return enfileirarLacre(item.dados || (({ tipo, lacreTipo, id, ...resto }) => ({ ...resto, tipo: lacreTipo || 'aplicacao' }))(item), item.id || item.chave);
    const r = await armazem.enfileirar(item);
    agendar();
    return r;
  }
  async function enfileirarLacre(d, chave) {
    const dados = {
      tipo: d.tipo || 'aplicacao', ref: String(d.ref || ''), retrato: d.retrato, hashAparelho: d.hashAparelho || d.hash,
      anexos: (d.anexos || []).map((a) => ({ caminho: caminhoRelativo(a.caminho), sha256: a.sha256 })),
      lacradoAparelho: d.lacradoAparelho || d.em || new Date().toISOString(), motivo: d.motivo || null,
      ...(d.versao != null ? { versao: d.versao } : {}),
    };
    // lacre.js manda trajetos [{vooId, hash}] e o retrato com arquivoHash dos voos: aqui viram anexos {caminho, sha256}
    // (só os que estão neste aparelho e com o mesmo conteúdo; o lacre espera esses arquivos subirem)
    const tem = new Set(dados.anexos.map((a) => a.caminho));
    const junta = (x) => { if (x && !tem.has(caminhoRelativo(x.caminho))) { tem.add(caminhoRelativo(x.caminho)); dados.anexos.push({ caminho: caminhoRelativo(x.caminho), sha256: x.sha256 }); } };
    for (const t of d.trajetos || []) {
      const local = await armazem.ler('trajetos', limparId(t.vooId)).catch(() => null);
      if (local && (!t.hash || local.hash === t.hash)) junta(local);
    }
    const voos = (d.retrato && d.retrato.proprios && d.retrato.proprios.voos) || [];
    for (const v of voos) if (v && /^[0-9a-f]{64}$/.test(String(v.arquivoHash || ''))) junta(await armazem.ler('anexos', `bruto-${v.arquivoHash}`).catch(() => null));
    let parado = false, erro = null;
    if (!dados.ref || !/^[0-9a-f]{64}$/.test(String(dados.hashAparelho || ''))) { parado = true; erro = 'lacre sem referência ou sem código (hash) válido'; }
    else if (new TextEncoder().encode(JSON.stringify(dados)).byteLength > LIMITE_LACRE) { parado = true; erro = 'retrato do lacre maior que 200 KB'; }
    const r = await armazem.enfileirar({ tipo: 'lacre', chave: chave || `${dados.tipo}:${dados.ref}:${dados.hashAparelho}`, dados, depende: dados.anexos.map((a) => a.caminho), parado, erro });
    pedirPersistencia(); agendar();
    return r;
  }

  // ------------------------------------------------ links do portal
  /** Publica (ou atualiza) o link. Sem sinal, sobe depois. Devolve {token, url}. */
  async function publicarLink({ tipo, ref = '', dados = {}, token, expira, reativar = false }) {
    tipo = tipoLink(tipo);
    if (!TIPOS_LINK.includes(tipo)) throw new Error(`Tipo de link desconhecido: ${tipo}`);
    const t = token || tokenNovo();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(t)) throw new Error('Token de link inválido.');
    const corpo = { ...dados, ...(expira ? { expira } : {}) };
    if (new TextEncoder().encode(JSON.stringify(corpo)).byteLength > LIMITE_LINK) throw new Error('Dados do link maiores que 200 KB.');
    await enfileirar({ tipo: 'link', chave: t, dados: { token: t, tipo, ref: String(ref), dados: corpo, ativo: true, ...(reativar === true ? { reativar: true } : {}) } });
    return { token: t, url: `${raiz || raizSite()}c/#${t}` };
  }
  const revogarLink = (token) => enfileirar({ tipo: 'link', chave: token, dados: { token, ativo: false } });

  // ------------------------------------------------ respostas do portal (pedido, aceite, contestação)
  const temOuvinteResposta = () => ['pedido', 'aceite', 'contestacao', 'resposta'].some((t) => ouvintes.has(t));
  /** Lê nexo_link_respostas não aplicadas e entrega ao app (ao('pedido'|'aceite'|'contestacao'|'resposta')). */
  async function trazerPedidos() {
    const c = conta();
    if (!c || !online() || !temOuvinteResposta()) return 0;
    const sb = await cliente();
    const { data, error } = await sb.from('nexo_link_respostas').select('id,token,acao,dados,criado').eq('espaco', c.espaco).eq('aplicado', false).order('id').limit(50);
    if (error || !data) return 0;
    const fila = await armazem.listar('fila'), recibos = await armazem.listar('recibos');
    const ja = new Set([...fila.filter((x) => x.tipo === 'resposta-aplicada').map((x) => x.chave), ...recibos.map((r) => r.id)]);
    let novos = 0;
    for (const r of data) {
      const id = `resposta:${r.id}`;
      if (ja.has(id)) continue;
      await armazem.guardar('recibos', { id, tipo: r.acao, resposta: r });
      novos++;
    }
    if (novos) await entregar();
    return novos;
  }

  // ------------------------------------------------ recibos → app
  let entregando = null;
  function entregar() {
    if (entregando) return entregando;
    entregando = (async () => {
      for (const r of await armazem.listar('recibos')) {
        const ehResposta = r.id.startsWith('resposta:');
        const f = ehResposta ? (ouvintes.get(r.tipo) || ouvintes.get('resposta')) : ouvintes.get(r.tipo);
        if (!f) continue;
        try {
          await f(ehResposta ? r.resposta : r);
          await armazem.apagar('recibos', r.id);
          if (ehResposta) await armazem.enfileirar({ tipo: 'resposta-aplicada', chave: r.id, dados: { id: r.resposta.id } });
        } catch (e) { console.warn('[hersa] o app não guardou o recibo', r.id, e); }
      }
    })().finally(() => { entregando = null; });
    return entregando;
  }
  /** Registra quem guarda o resultado no estado. tipo: 'lacre' | 'pedido' | 'aceite' | 'contestacao' | 'resposta'. */
  function ao(tipo, f) { ouvintes.set(tipo, f); entregar().catch(() => {}); return () => ouvintes.delete(tipo); }

  // ------------------------------------------------ envio de um item
  async function enviarArquivo(sb, loja, chaveLocal, caminhoRel) {
    const a = await armazem.ler(loja, chaveLocal);
    if (!a) return { ok: true, sumiu: true }; // apagado do aparelho: nada a subir
    if (a.caminho !== caminhoRel) return { ok: true, sumiu: true }; // substituído por versão nova (outra chave na fila)
    const mime = loja === 'trajetos' ? (a.gzip ? 'application/gzip' : 'application/json') : a.mime;
    const corpo = new Blob([a.bytes], { type: mime });
    const { error } = await sb.storage.from(BALDE).upload(pasta(caminhoRel), corpo, { contentType: mime, upsert: false, cacheControl: '31536000' });
    if (error) {
      // já existe (reenvio depois de cair a conexão no meio): confere se é o mesmo arquivo
      const dup = Number(error.statusCode || error.status) === 409 || /exist|duplicate/i.test(error.message || '');
      if (!dup) throw error;
      const { data, error: e2 } = await sb.storage.from(BALDE).download(pasta(caminhoRel));
      if (e2) throw e2;
      if (await sha256Bytes(await paraBytes(data)) !== a.sha256) { const x = new Error('já existe outro arquivo com este nome no servidor'); x.status = 409; throw x; }
    }
    await armazem.guardar(loja, { ...a, enviado: true });
    return { ok: true };
  }
  async function enviarItem(sb, x) {
    const c = conta();
    if (x.tipo === 'trajeto') return enviarArquivo(sb, 'trajetos', x.dados.vooId, x.chave);
    if (x.tipo === 'anexo') return enviarArquivo(sb, 'anexos', x.dados.id, x.chave);
    if (x.tipo === 'lacre') {
      const d = x.dados;
      const body = { espaco: c.espaco, tipo: d.tipo, ref: d.ref, retrato: d.retrato, hashAparelho: d.hashAparelho, ...(d.versao != null ? { versao: d.versao } : {}), anexos: d.anexos.map((a) => ({ caminho: pasta(a.caminho), sha256: a.sha256 })), lacradoAparelho: d.lacradoAparelho, ...(d.motivo ? { motivo: d.motivo } : {}) };
      const { data, error } = await sb.functions.invoke('hersa-lacre', { body });
      if (error) {
        // FunctionsHttpError: status e mensagem do servidor estão em error.context
        let msg = error.message, status = error.context && error.context.status;
        try { const j = await error.context.json(); msg = j.erro || j.error || j.message || msg; } catch { /* corpo não é JSON */ }
        const e = new Error(msg); e.status = status; throw e;
      }
      if (!data || data.erro) { const e = new Error((data && data.erro) || 'resposta vazia do servidor'); e.status = (data && data.status) || 400; throw e; }
      return { ok: true, recibo: { id: `lacre:${x.chave}`, tipo: 'lacre', lacreTipo: d.tipo, ref: d.ref, hash: d.hashAparelho, servidor: data } };
    }
    if (x.tipo === 'link') {
      const d = x.dados, agoraIso = new Date().toISOString();
      const q = d.ativo === false
        ? sb.from('nexo_links').update({ ativo: false, atualizado: agoraIso }).eq('token', d.token).eq('espaco', c.espaco)
        : sb.from('nexo_links').upsert({ token: d.token, espaco: c.espaco, tipo: tipoLink(d.tipo), ref: d.ref, dados: d.dados, ativo: true, atualizado: agoraIso }, { onConflict: 'token' });
      const { error, status } = await q;
      if (error) { error.status = error.status || status; throw error; }
      // link revogado: o upsert não reativa (gatilho no banco); só a ação explícita de republicar chama nexo_link_reativar
      if (d.ativo !== false && d.reativar === true) {
        const { data: rr, error: er, status: sr } = await sb.rpc('nexo_link_reativar', { p_token: d.token });
        if (er) { er.status = er.status || sr; throw er; }
        if (rr && rr.erro) { const e = new Error(rr.erro); e.status = 403; throw e; }
      }
      return { ok: true };
    }
    if (x.tipo === 'resposta-aplicada') {
      const { error, status } = await sb.from('nexo_link_respostas').update({ aplicado: true }).eq('id', x.dados.id).eq('espaco', c.espaco);
      if (error) { error.status = error.status || status; throw error; }
      return { ok: true };
    }
    throw new Error(`tipo desconhecido: ${x.tipo}`);
  }

  // ------------------------------------------------ laço
  async function rodada() {
    const c = conta();
    if (!c || !online()) return { enviados: 0, motivo: c ? 'sem sinal' : 'demonstração' };
    if (soLeitura()) {
      // nada a tentar: marca os itens para a faixa avisar
      for (const x of await armazem.pendentes()) if (x.erroTipo !== 'permissao' && !x.parado) await armazem.falhou(x.id, 'acesso só para ver', 'permissao');
      return { enviados: 0, motivo: 'só leitura' };
    }
    const sb = await cliente();
    let enviados = 0;
    for (let i = 0; i < 500; i++) {
      if (!online()) break;
      const x = await armazem.proximo();
      if (!x) break;
      try {
        const r = await enviarItem(sb, x);
        await armazem.concluir(x.id, r.recibo);
        enviados++;
        if (r.recibo) entregar().catch(() => {});
      } catch (e) {
        const tipo = classificarErro(e);
        await armazem.falhou(x.id, e, tipo);
        if (tipo === 'permissao') {
          // plano vencido: todos os outros também vão falhar; marca e espera
          for (const y of await armazem.pendentes()) if (y.id !== x.id && !y.parado && y.erroTipo !== 'permissao') await armazem.falhou(y.id, e, 'permissao');
          break;
        }
        if (tipo === 'rede') break; // caiu a conexão: espera o próximo gatilho
      }
    }
    await trazerPedidos().catch(() => 0);
    return { enviados };
  }
  /** Envia o que estiver pronto. Uma rodada por vez (e uma aba por vez, com Web Locks). */
  function processar({ forcar = false } = {}) {
    if (rodando) return rodando;
    rodando = (async () => {
      if (forcar) await armazem.retomar({ parados: true });
      const locks = typeof navigator !== 'undefined' && navigator.locks;
      if (locks && locks.request) return locks.request('hersa-fila', { ifAvailable: true }, (l) => (l ? rodada() : { enviados: 0, motivo: 'outra aba enviando' }));
      return rodada();
    })().finally(() => { rodando = null; notificar().catch(() => {}); });
    return rodando;
  }
  let timer = null;
  function agendar(ms = 400) { if (!autoEnvio) return; clearTimeout(timer); timer = setTimeout(() => { processar().catch(() => {}); }, ms); }

  /** Pede ao navegador para não apagar o IndexedDB quando faltar espaço. */
  let pediu = null;
  function pedirPersistencia() {
    if (pediu) return pediu;
    const s = typeof navigator !== 'undefined' && navigator.storage;
    pediu = !s || !s.persist ? Promise.resolve(false) : s.persisted().then((ja) => ja || s.persist()).catch(() => false);
    return pediu;
  }

  return {
    armazem, enfileirar, motivosAplicacao, guardarTrajeto, lerTrajeto, buscarTrajeto, guardarAnexo, guardarBruto, lerAnexo, listarAnexos,
    publicarLink, revogarLink, trazerPedidos, ao, processar, agendar, pedirPersistencia,
    status: () => notificar(),
    aoMudar: (f) => { mudou.add(f); return () => mudou.delete(f); },
    pendentes: () => armazem.pendentes(),
    tentarDeNovo: () => processar({ forcar: true }),
    /** online/offline do navegador: ao voltar o sinal, libera a espera e envia. */
    voltouSinal: async () => { await armazem.retomar(); return processar(); },
  };
}

function raizSite() {
  if (typeof location === 'undefined') return '/';
  const [antes] = location.pathname.split(/\/(?:demos|app)\//);
  return `${location.origin}${location.pathname.includes('/demos/') || location.pathname.includes('/app/') ? antes : ''}/`;
}

// ---------------------------------------------------------- faixa "esperando sinal"
/**
 * Monta a faixa fixa no topo e mantém atualizada. A casca chama uma vez:
 *   window.hersaFila.montarFaixa()            → no começo do <body>
 *   window.hersaFila.montarFaixa(elemento)   → dentro do elemento
 * Classes para o CSS da casca: .hersa-faixa-sinal, [data-nivel=offline|enviando|permissao|erro].
 */
export function montarFaixa(nuvem, alvo) {
  if (typeof document === 'undefined') return null;
  let el = document.querySelector('.hersa-faixa-sinal');
  if (!el) {
    el = document.createElement('div');
    el.className = 'hersa-faixa-sinal';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.hidden = true;
    const s = el.style;
    s.display = 'none'; // CSSOM (permitido pela CSP sem unsafe-inline); a casca pode sobrescrever pelo CSS
    s.position = 'sticky'; s.top = '0'; s.zIndex = '50'; s.padding = '10px 14px'; s.fontSize = '15px'; s.lineHeight = '1.35';
    s.gap = '10px'; s.alignItems = 'center'; s.justifyContent = 'space-between';
    const t = document.createElement('span'); t.className = 'hersa-faixa-texto';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'hersa-faixa-botao'; b.hidden = true;
    b.style.minHeight = '44px'; b.style.padding = '0 14px'; b.style.fontWeight = '600'; b.style.border = '0'; b.style.borderRadius = '8px'; b.style.cursor = 'pointer';
    b.addEventListener('click', () => { b.disabled = true; nuvem.tentarDeNovo().finally(() => { b.disabled = false; }); });
    el.append(t, b);
    (alvo || document.body).prepend(el);
  }
  const CORES = { offline: ['#3a3a3a', '#fff'], enviando: ['#e8f0ff', '#12305e'], permissao: ['#fff4d6', '#5a3d00'], erro: ['#ffe1e1', '#6b0d0d'] };
  const pintar = (st) => {
    const f = st && st.faixa;
    el.hidden = !f;
    el.style.display = f ? 'flex' : 'none'; // o display do CSSOM venceria o atributo hidden
    if (!f) return;
    el.dataset.nivel = f.nivel;
    const [fundo, cor] = CORES[f.nivel] || CORES.enviando;
    el.style.background = fundo; el.style.color = cor;
    el.querySelector('.hersa-faixa-texto').textContent = f.texto;
    const b = el.querySelector('.hersa-faixa-botao');
    b.hidden = !f.botao; b.textContent = f.botao || '';
  };
  nuvem.aoMudar(pintar);
  nuvem.status().then(pintar).catch(() => {});
  return el;
}

// ---------------------------------------------------------- navegador: window.hersaFila
if (typeof window !== 'undefined' && !window.hersaFila) {
  const armazem = criarArmazem();
  const nuvem = criarNuvem({
    armazem,
    cliente: () => (window.veltriaCliente ? window.veltriaCliente() : Promise.reject(new Error('sem cliente da nuvem'))),
    conta: () => (window.veltriaConta && window.veltriaConta.espaco ? window.veltriaConta : null),
    online: () => navigator.onLine !== false,
    soLeitura: () => !!(window.veltriaPermissoes && window.veltriaPermissoes.so_leitura),
  });
  window.hersaArmazem = armazem;
  window.hersaFila = { ...nuvem, montarFaixa: (alvo) => montarFaixa(nuvem, alvo) };
  window.addEventListener('online', () => { nuvem.voltouSinal().catch(() => {}); });
  window.addEventListener('offline', () => { nuvem.status().catch(() => {}); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') nuvem.voltouSinal().catch(() => {}); });
  setInterval(() => { nuvem.processar().catch(() => {}); }, INTERVALO);
  setTimeout(() => { nuvem.processar().catch(() => {}); }, 3000);
}
