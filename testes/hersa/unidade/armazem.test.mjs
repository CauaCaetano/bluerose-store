// Testes do armazém offline e da fila de envio da Hersa (P4).
// Rodar: node --test testes/hersa/unidade/armazem.test.mjs
// Sem dependências: o IndexedDB e o cliente Supabase são falsos, definidos aqui.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarArmazem, esperaPara, ESPERA_MAX, caminhoRelativo } from '../../../demos/sistemas/hersa/armazem.js';
import { criarNuvem, classificarErro, textoFaixa, tokenNovo } from '../../../demos/sistemas/hersa/nuvem-hersa.js';

// ------------------------------------------------------------ IndexedDB falso
// Guarda os dados fora da "conexão": abrir de novo = reabrir o navegador.
function criarIdbFalso() {
  const bancos = new Map(); // nome → {versao, lojas: Map(nome → {chave, dados: Map})}
  const evento = (fn) => setImmediate(fn);
  function transacao(banco, nomes, modo) {
    let pendentes = 0, fim = false;
    const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
    const conferir = () => evento(() => { if (!fim && pendentes === 0) { fim = true; tx.oncomplete && tx.oncomplete(); } });
    const pedido = (fazer) => {
      if (fim) throw new Error('TransactionInactiveError');
      pendentes++;
      const r = { onsuccess: null, onerror: null, result: undefined, error: null };
      evento(() => {
        try { r.result = fazer(); r.onsuccess && r.onsuccess(); } catch (e) { r.error = e; r.onerror && r.onerror(); tx.error = e; tx.onerror && tx.onerror(); }
        pendentes--; conferir();
      });
      return r;
    };
    tx.objectStore = (n) => {
      if (!nomes.includes(n)) throw new Error(`loja fora da transação: ${n}`);
      const loja = banco.lojas.get(n);
      const escrita = () => { if (modo !== 'readwrite') throw new Error('ReadOnlyError'); };
      return {
        put: (v) => { escrita(); return pedido(() => { const c = structuredClone(v); loja.dados.set(c[loja.chave], c); return c[loja.chave]; }); },
        get: (k) => pedido(() => structuredClone(loja.dados.get(k))),
        delete: (k) => { escrita(); return pedido(() => { loja.dados.delete(k); }); },
        getAll: () => pedido(() => [...loja.dados.values()].map((v) => structuredClone(v))),
      };
    };
    conferir();
    return tx;
  }
  return {
    bancos,
    open(nome, versao) {
      const r = { onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null, result: null };
      evento(() => {
        let b = bancos.get(nome);
        const novo = !b || b.versao < versao;
        if (!b) { b = { versao: 0, lojas: new Map() }; bancos.set(nome, b); }
        const conexao = {
          objectStoreNames: { contains: (n) => b.lojas.has(n) },
          createObjectStore: (n, { keyPath }) => { b.lojas.set(n, { chave: keyPath, dados: new Map() }); },
          transaction: (nomes, modo = 'readonly') => transacao(b, [].concat(nomes), modo),
          close() {}, onversionchange: null,
        };
        r.result = conexao;
        if (novo) { b.versao = versao; r.onupgradeneeded && r.onupgradeneeded(); }
        r.onsuccess && r.onsuccess();
      });
      return r;
    },
  };
}

// ------------------------------------------------------------ Supabase falso
function criarSbFalso() {
  const s = { chamadas: [], arquivos: new Map(), links: new Map(), respostas: [], erroStorage: null, erroFuncao: null, caiu: false };
  const falhaRede = () => ({ error: Object.assign(new Error('Failed to fetch'), { name: 'StorageUnknownError' }) });
  s.storage = {
    from: (balde) => ({
      async upload(caminho, blob, op) {
        if (s.caiu) return falhaRede();
        s.chamadas.push({ tipo: 'upload', balde, caminho, mime: op.contentType });
        if (s.erroStorage) return { error: s.erroStorage };
        if (s.arquivos.has(caminho)) return { error: Object.assign(new Error('The resource already exists'), { statusCode: '409' }) };
        s.arquivos.set(caminho, new Uint8Array(await blob.arrayBuffer()));
        return { data: { path: caminho }, error: null };
      },
      async download(caminho) {
        if (s.caiu) return falhaRede();
        const b = s.arquivos.get(caminho);
        return b ? { data: new Blob([b]), error: null } : { data: null, error: Object.assign(new Error('Object not found'), { statusCode: '404' }) };
      },
    }),
  };
  s.functions = {
    async invoke(nome, { body }) {
      if (s.caiu) return { data: null, error: Object.assign(new Error('Failed to send a request to the Edge Function'), { name: 'FunctionsFetchError' }) };
      s.chamadas.push({ tipo: 'funcao', nome, body });
      if (s.erroFuncao) return { data: null, error: s.erroFuncao };
      // o servidor confere que os anexos citados já estão no Storage
      for (const a of body.anexos) if (!s.arquivos.has(a.caminho)) return { data: null, error: Object.assign(new Error('anexo ausente'), { context: { status: 422, json: async () => ({ erro: `anexo ausente: ${a.caminho}` }) } }) };
      return { data: { id: 1, versao: 1, recebido: '2026-12-14T21:42:00Z', cadeia: 'c'.repeat(64), assinatura: 'sig', chave_id: 'k1' }, error: null };
    },
  };
  s.rpc = async (nome, args) => {
    if (s.caiu) return { data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 };
    s.chamadas.push({ tipo: 'rpc', nome, args });
    if (nome === 'nexo_link_reativar') { const l = s.links.get(args.p_token); if (!l) return { data: { erro: 'Link não encontrado ou sem permissão.' }, error: null }; l.ativo = true; return { data: { ok: true }, error: null }; }
    return { data: null, error: null };
  };
  s.from = (tabela) => {
    const q = { tabela, filtros: {}, op: 'select', valor: null };
    const b = {
      select() { return b; }, eq(k, v) { q.filtros[k] = v; return b; }, order() { return b; }, limit() { return b; },
      update(v) { q.op = 'update'; q.valor = v; return b; }, upsert(v) { q.op = 'upsert'; q.valor = v; return b; },
      then(ok, falha) {
        return Promise.resolve().then(() => {
          if (s.caiu) return { data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 };
          s.chamadas.push({ tipo: q.op, tabela, filtros: q.filtros, valor: q.valor });
          if (tabela === 'nexo_link_respostas' && q.op === 'select') return { data: s.respostas.filter((r) => !r.aplicado).map((r) => ({ ...r })), error: null };
          if (tabela === 'nexo_link_respostas' && q.op === 'update') { s.respostas.find((r) => r.id === q.filtros.id).aplicado = true; return { data: null, error: null, status: 204 }; }
          if (tabela === 'nexo_links' && q.op === 'upsert') { s.links.set(q.valor.token, q.valor); return { data: null, error: null, status: 201 }; }
          if (tabela === 'nexo_links' && q.op === 'update') { Object.assign(s.links.get(q.filtros.token) || {}, q.valor); return { data: null, error: null, status: 204 }; }
          return { data: [], error: null };
        }).then(ok, falha);
      },
    };
    return b;
  };
  return s;
}

const ESPACO = '11111111-2222-3333-4444-555555555555';
const linhaDe = (n, desloc = 0) => Array.from({ length: n }, (_, i) => [-15.6 + i * 1e-5 + desloc, -56.1 + (i % 50) * 1e-5]);
function montar({ idb = criarIdbFalso(), sb = criarSbFalso(), online = true, soLeitura = false } = {}) {
  const estado = { online, soLeitura };
  const armazem = criarArmazem({ idb });
  const nuvem = criarNuvem({ armazem, cliente: async () => sb, conta: () => ({ espaco: ESPACO }), online: () => estado.online, soLeitura: () => estado.soLeitura, raiz: 'https://x/', autoEnvio: false });
  return { idb, sb, armazem, nuvem, estado };
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------ armazém
test('fila: trajeto e anexo saem antes do lacre, lacre antes do link, mesmo enfileirados ao contrário', async () => {
  const a = criarArmazem({ idb: criarIdbFalso() });
  await a.enfileirar({ tipo: 'link', chave: 'tok', dados: {} });
  await a.enfileirar({ tipo: 'lacre', chave: 'l1', dados: {}, depende: ['hersa/trajetos/v1.json.gz'] });
  await a.enfileirar({ tipo: 'trajeto', chave: 'hersa/trajetos/v1.json.gz', dados: {} });
  await a.enfileirar({ tipo: 'anexo', chave: 'hersa/anexos/r1-receita.pdf', dados: {} });
  const ordem = [];
  for (let x = await a.proximo(); x; x = await a.proximo()) { ordem.push(x.tipo); await a.concluir(x.id); }
  assert.deepEqual(ordem, ['trajeto', 'anexo', 'lacre', 'link']);
});

test('fila: lacre espera o anexo que cita, mesmo que o anexo esteja em recuo', async () => {
  let t = 1_000_000;
  const a = criarArmazem({ idb: criarIdbFalso(), agora: () => t });
  const tr = await a.enfileirar({ tipo: 'trajeto', chave: 'hersa/trajetos/v1.json.gz', dados: {} });
  await a.enfileirar({ tipo: 'lacre', chave: 'l1', dados: {}, depende: [`${ESPACO}/hersa/trajetos/v1.json.gz`] });
  await a.falhou(tr.id, 'sem sinal', 'rede');
  assert.equal(await a.proximo(), null, 'lacre não pode passar na frente do trajeto que ele cita');
  t += 60e3;
  assert.equal((await a.proximo()).tipo, 'trajeto');
});

test('fila: mesma chave não duplica (reenfileirar o lacre é seguro)', async () => {
  const a = criarArmazem({ idb: criarIdbFalso() });
  await a.enfileirar({ tipo: 'lacre', chave: 'aplicacao:ap1:abc', dados: { v: 1 } });
  await a.enfileirar({ tipo: 'lacre', chave: 'aplicacao:ap1:abc', dados: { v: 2 } });
  const p = await a.pendentes();
  assert.equal(p.length, 1);
  assert.equal(p[0].dados.v, 2);
});

test('fila: falha mantém o item, recuo cresce até 10 min; recusado para até retomar', async () => {
  let t = 0;
  const a = criarArmazem({ idb: criarIdbFalso(), agora: () => t, sorteio: () => 0.5 });
  const x = await a.enfileirar({ tipo: 'anexo', chave: 'c', dados: {} });
  const esperas = [];
  for (let i = 0; i < 10; i++) { const y = await a.falhou(x.id, 'Failed to fetch', 'rede'); esperas.push(y.esperaAte - t); }
  for (let i = 1; i < esperas.length; i++) assert.ok(esperas[i] >= esperas[i - 1]);
  assert.equal(esperas[0], 5000);
  assert.equal(esperas.at(-1), ESPERA_MAX);
  assert.equal((await a.pendentes()).length, 1);
  await a.falhou(x.id, 'hash diferente', 'recusado');
  t = 1e12;
  assert.equal(await a.proximo(), null, 'recusado não volta sozinho');
  await a.retomar({ parados: true });
  assert.equal((await a.proximo()).id, x.id);
  assert.equal(esperaPara(1, 'permissao'), 10 * 60e3);
});

test('fechar o navegador no meio não perde item (reabrir o banco)', async () => {
  const idb = criarIdbFalso();
  const a1 = criarArmazem({ idb });
  for (let i = 0; i < 5; i++) await a1.enfileirar({ tipo: 'trajeto', chave: `t${i}`, dados: { i } });
  const x = await a1.proximo(); // começou a enviar e o navegador fechou antes de concluir
  await a1.fechar();
  const a2 = criarArmazem({ idb });
  const p = await a2.pendentes();
  assert.equal(p.length, 5);
  assert.equal(p[0].id, x.id);
});

test('caminhoRelativo tira a pasta do espaço', () => {
  assert.equal(caminhoRelativo(`${ESPACO}/hersa/trajetos/a.json.gz`), 'hersa/trajetos/a.json.gz');
  assert.equal(caminhoRelativo('hersa/x'), 'hersa/x');
});

// ------------------------------------------------------------ nuvem
test('20 voos sem sinal ficam na fila e sobem sozinhos ao religar, arquivos antes do lacre', async () => {
  const m = montar({ online: false });
  const anexos = [];
  for (let i = 0; i < 20; i++) anexos.push(await m.nuvem.guardarTrajeto(`voo${i}`, linhaDe(700, i)));
  const hash = 'a'.repeat(64);
  await m.nuvem.enfileirar({ tipo: 'lacre', dados: { tipo: 'aplicacao', ref: 'ap1', retrato: { x: 1 }, hashAparelho: hash, anexos: anexos.map((x) => ({ caminho: x.caminho, sha256: x.sha256 })), lacradoAparelho: '2026-12-14T20:00:00Z' } });
  await m.nuvem.processar();
  assert.equal(m.sb.chamadas.length, 0, 'sem sinal nada sai');
  assert.equal((await m.armazem.pendentes()).length, 21);
  assert.match((await m.nuvem.status()).faixa.texto, /^Sem sinal\. 20 voos e 1 lacre esperando para subir\.$/);

  const recibos = [];
  m.nuvem.ao('lacre', async (r) => { recibos.push(r); });
  m.estado.online = true;
  await m.nuvem.voltouSinal();
  const tipos = m.sb.chamadas.map((c) => c.tipo);
  assert.equal(tipos.length, 21);
  assert.deepEqual(tipos.slice(0, 20), Array(20).fill('upload'));
  assert.equal(tipos[20], 'funcao');
  const corpo = m.sb.chamadas[20].body;
  assert.equal(corpo.espaco, ESPACO);
  assert.equal(corpo.hashAparelho, hash);
  assert.ok(corpo.anexos.every((a) => a.caminho.startsWith(`${ESPACO}/hersa/trajetos/`)));
  assert.ok(m.sb.chamadas.slice(0, 20).every((c) => c.balde === 'nexo-anexos' && c.mime === 'application/gzip'));
  assert.equal((await m.armazem.pendentes()).length, 0);
  await espera(20);
  assert.equal(recibos.length, 1);
  assert.equal(recibos[0].servidor.chave_id, 'k1');
  assert.equal((await m.nuvem.status()).faixa, null, 'faixa some quando zera');
});

test('plano vencido (403) mantém a fila e mostra aviso', async () => {
  const sb = criarSbFalso();
  sb.erroStorage = Object.assign(new Error('new row violates row-level security policy'), { statusCode: '403' });
  const m = montar({ sb });
  for (let i = 0; i < 3; i++) await m.nuvem.guardarTrajeto(`v${i}`, linhaDe(10, i));
  await m.nuvem.processar();
  const p = await m.armazem.pendentes();
  assert.equal(p.length, 3);
  assert.ok(p.every((x) => x.erroTipo === 'permissao'));
  const st = await m.nuvem.status();
  assert.equal(st.faixa.nivel, 'permissao');
  assert.match(st.faixa.texto, /plano da empresa não está ativo/);
  // regularizou: sobe tudo
  sb.erroStorage = null;
  await m.nuvem.processar({ forcar: true });
  assert.equal((await m.armazem.pendentes()).length, 0);
});

test('acesso só para ver: não tenta enviar, avisa e guarda', async () => {
  const m = montar({ soLeitura: true });
  await m.nuvem.guardarTrajeto('v1', linhaDe(5));
  await m.nuvem.processar();
  assert.equal(m.sb.chamadas.length, 0);
  assert.equal((await m.nuvem.status()).faixa.nivel, 'permissao');
});

test('conexão cai no meio: o que subiu sai da fila, o resto espera; reenvio de arquivo já existente não duplica', async () => {
  const m = montar();
  for (let i = 0; i < 4; i++) await m.nuvem.guardarTrajeto(`v${i}`, linhaDe(10, i));
  const sb = m.sb, upload = sb.storage.from;
  let n = 0;
  sb.storage.from = (b) => { const f = upload(b); const orig = f.upload; f.upload = async (...a) => { if (++n === 3) sb.caiu = true; return orig(...a); }; return f; };
  await m.nuvem.processar();
  assert.equal((await m.armazem.pendentes()).length, 2);
  sb.caiu = false; sb.storage.from = upload;
  // simula: o 3º chegou ao servidor mas a resposta se perdeu
  const p = await m.armazem.pendentes();
  const t3 = await m.armazem.ler('trajetos', p[0].dados.vooId);
  sb.arquivos.set(`${ESPACO}/${t3.caminho}`, t3.bytes);
  await m.nuvem.voltouSinal();
  assert.equal((await m.armazem.pendentes()).length, 0);
  assert.equal(sb.arquivos.size, 4);
});

test('trajeto de 10.000 pontos fica no IndexedDB, nunca no localStorage, e volta igual', async () => {
  const gravados = [];
  globalThis.localStorage = { setItem: (k, v) => gravados.push([k, v.length]), getItem: () => null, removeItem() {} };
  try {
    const m = montar({ online: false });
    const linha = linhaDe(10_000);
    const r = await m.nuvem.guardarTrajeto('grande', linha);
    assert.equal(r.pontos, 10_000);
    assert.equal(r.bbox.length, 4);
    assert.match(r.hash, /^[0-9a-f]{64}$/);
    assert.ok(JSON.stringify(r).length < 400, 'o que vai para o estado é pequeno');
    assert.equal(gravados.length, 0);
    const salvo = await m.armazem.ler('trajetos', 'grande');
    assert.ok(salvo.gzip && salvo.bytes.byteLength < JSON.stringify(linha).length / 2, 'guardado comprimido');
    assert.deepEqual(await m.nuvem.lerTrajeto('grande'), linha);
  } finally { delete globalThis.localStorage; }
});

test('trajeto baixado sob demanda em outro aparelho', async () => {
  const sb = criarSbFalso();
  const a = montar({ sb });
  const linha = linhaDe(300);
  const meta = await a.nuvem.guardarTrajeto('v9', linha);
  await a.nuvem.processar();
  const b = montar({ sb }); // outro aparelho, banco vazio
  assert.equal(await b.nuvem.lerTrajeto('v9'), null);
  assert.deepEqual(await b.nuvem.buscarTrajeto('v9', meta.caminho), linha);
  assert.deepEqual(await b.nuvem.lerTrajeto('v9'), linha);
});

test('lacre recusado pelo servidor (hash diferente) fica parado, não some', async () => {
  const sb = criarSbFalso();
  sb.erroFuncao = Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: { status: 400, json: async () => ({ erro: 'hash diferente do retrato' }) } });
  const m = montar({ sb });
  await m.nuvem.enfileirar({ tipo: 'lacre', dados: { tipo: 'aplicacao', ref: 'ap2', retrato: {}, hashAparelho: 'b'.repeat(64), anexos: [] } });
  await m.nuvem.processar();
  const p = await m.armazem.pendentes();
  assert.equal(p.length, 1);
  assert.equal(p[0].parado, true);
  assert.equal(p[0].erro, 'hash diferente do retrato');
  assert.equal((await m.nuvem.status()).faixa.nivel, 'erro');
});

test('lacre sem hash válido ou maior que 200 KB entra parado, com o motivo', async () => {
  const m = montar({ online: false });
  await m.nuvem.enfileirar({ tipo: 'lacre', dados: { ref: 'x', retrato: {}, hashAparelho: 'curto' } });
  await m.nuvem.enfileirar({ tipo: 'lacre', dados: { ref: 'y', retrato: { s: 'x'.repeat(210_000) }, hashAparelho: 'c'.repeat(64) } });
  const p = await m.armazem.pendentes();
  assert.equal(p.length, 2);
  assert.ok(p.every((x) => x.parado && x.erro));
});

test('demonstração (sem conta): não guarda nada na fila', async () => {
  const armazem = criarArmazem({ idb: criarIdbFalso() });
  const nuvem = criarNuvem({ armazem, cliente: async () => criarSbFalso(), conta: () => null, autoEnvio: false });
  assert.deepEqual(await nuvem.enfileirar({ tipo: 'lacre', dados: {} }), { demo: true, id: null });
  await nuvem.guardarTrajeto('v1', linhaDe(5));
  assert.equal((await armazem.pendentes()).length, 0);
  assert.ok(await nuvem.lerTrajeto('v1'), 'trajeto fica no aparelho mesmo na demonstração');
});

test('pedidos do link: entregues uma vez e marcados como aplicados', async () => {
  const m = montar();
  m.sb.respostas.push({ id: 7, token: 't'.repeat(32), acao: 'pedido', dados: { nome: '<img src=x onerror=alert(1)>' }, criado: '2026-12-14T10:00:00Z', aplicado: false });
  const recebidos = [];
  m.nuvem.ao('pedido', async (r) => { recebidos.push(r); });
  await m.nuvem.trazerPedidos();
  await m.nuvem.trazerPedidos(); // antes de marcar aplicado: não entrega de novo
  assert.equal(recebidos.length, 1);
  assert.equal(recebidos[0].id, 7);
  await m.nuvem.processar();
  assert.equal(m.sb.respostas[0].aplicado, true);
  await m.nuvem.trazerPedidos();
  assert.equal(recebidos.length, 1);
});

test('pedido chega antes do app registrar o ouvinte: fica guardado e é entregue depois', async () => {
  const m = montar();
  m.sb.respostas.push({ id: 8, token: 'u'.repeat(32), acao: 'aceite', dados: {}, criado: '2026-12-14T10:00:00Z', aplicado: false });
  m.nuvem.ao('pedido', async () => {}); // há ouvinte de resposta, mas não de aceite
  await m.nuvem.trazerPedidos();
  const recebidos = [];
  m.nuvem.ao('aceite', async (r) => { recebidos.push(r); });
  await espera(20);
  assert.equal(recebidos.length, 1);
});

test('links do portal: token de 32 caracteres, publica e revoga pela fila', async () => {
  const m = montar({ online: false });
  const { token, url } = await m.nuvem.publicarLink({ tipo: 'hersarelatorio', ref: 'ap1', dados: { a: 1 }, expira: '2027-06-12' });
  assert.match(token, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(url, `https://x/c/#${token}`);
  await m.nuvem.revogarLink(token); // mesma chave: substitui o pendente
  m.estado.online = true;
  await m.nuvem.processar();
  const chamadas = m.sb.chamadas.filter((c) => c.tabela === 'nexo_links');
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].tipo, 'update');
  await assert.rejects(m.nuvem.publicarLink({ tipo: 'outro' }));
  // nome antigo com "_" vira o que o banco aceita (^[a-z]{2,20}$)
  const velho = await m.nuvem.publicarLink({ tipo: 'hersa_pedido', ref: 'pedido' });
  await m.nuvem.processar();
  const up = m.sb.chamadas.filter((c) => c.tabela === 'nexo_links' && c.tipo === 'upsert').pop();
  assert.ok(velho.token);
  assert.equal(up.valor.tipo, 'hersapedido');
  assert.notEqual(tokenNovo(), tokenNovo());
});

test('link revogado: publicar de novo não reativa; só o republicar explícito chama nexo_link_reativar', async () => {
  const m = montar();
  const { token } = await m.nuvem.publicarLink({ tipo: 'hersarelatorio', ref: 'ap1', dados: { a: 1 } });
  await m.nuvem.processar();
  await m.nuvem.revogarLink(token); await m.nuvem.processar();
  assert.equal(m.sb.links.get(token).ativo, false);
  await m.nuvem.publicarLink({ tipo: 'hersarelatorio', ref: 'ap1', dados: { a: 2 }, token });
  await m.nuvem.processar();
  assert.equal(m.sb.chamadas.filter((c) => c.tipo === 'rpc').length, 0, 'publicação comum não chama a reativação');
  await m.nuvem.publicarLink({ tipo: 'hersarelatorio', ref: 'ap1', dados: { a: 3 }, token, reativar: true });
  await m.nuvem.processar();
  const rpcs = m.sb.chamadas.filter((c) => c.tipo === 'rpc');
  assert.equal(rpcs.length, 1); assert.equal(rpcs[0].nome, 'nexo_link_reativar'); assert.deepEqual(rpcs[0].args, { p_token: token });
  assert.equal(m.sb.links.get(token).ativo, true);
});

test('classificarErro e textoFaixa', () => {
  assert.equal(classificarErro({ message: 'Failed to fetch' }), 'rede');
  assert.equal(classificarErro({ statusCode: '403', message: 'x' }), 'permissao');
  assert.equal(classificarErro({ code: '42501', message: 'x' }), 'permissao');
  assert.equal(classificarErro({ statusCode: '415', message: 'mime type application/gzip is not supported' }), 'config');
  assert.equal(classificarErro({ status: 422 }), 'recusado');
  assert.equal(classificarErro({ status: 503 }), 'servidor');
  assert.equal(textoFaixa({ porTipo: {} }, true), null);
  assert.equal(textoFaixa({ porTipo: { trajeto: 3, lacre: 1 } }, false).texto, 'Sem sinal. 3 voos e 1 lacre esperando para subir.');
  assert.equal(textoFaixa({ porTipo: { trajeto: 1, anexo: 2, lacre: 2 } }, false).texto, 'Sem sinal. 1 voo, 2 arquivos e 2 lacres esperando para subir.');
  assert.equal(textoFaixa({ porTipo: { 'resposta-aplicada': 2 } }, false), null, 'item interno não aparece na faixa');
});

test('formato do lacre.js (P1): trajetos [{vooId, hash}] viram anexos e o lacre espera os arquivos', async () => {
  const m = montar({ online: false });
  const t1 = await m.nuvem.guardarTrajeto('vA', linhaDe(50));
  const t2 = await m.nuvem.guardarTrajeto('vB', linhaDe(50, 1));
  const hash = 'd'.repeat(64);
  const corpo = { espaco: null, tipo: 'aplicacao', ref: 'apX', versao: 1, retrato: { proprios: { voos: [{ id: 'vA', trajeto: t1.hash }, { id: 'vB', trajeto: t2.hash }] } }, hashAparelho: hash,
    anexos: [], trajetos: [{ vooId: 'vA', hash: t1.hash }, { vooId: 'vB', hash: 'outro-conteudo' }], lacradoAparelho: '2026-12-14T20:00:00Z', motivo: null };
  await m.nuvem.enfileirar({ tipo: 'lacre', id: 'lacre:apX:1', dados: corpo });
  await m.nuvem.enfileirar({ tipo: 'lacre', id: 'lacre:apX:1', dados: corpo }); // reenviarPendentes: não duplica
  const lacres = (await m.armazem.pendentes()).filter((x) => x.tipo === 'lacre');
  assert.equal(lacres.length, 1);
  assert.deepEqual(lacres[0].dados.anexos, [{ caminho: t1.caminho, sha256: t1.sha256 }], 'só o trajeto com o mesmo hash entra');
  const recibos = [];
  m.nuvem.ao('lacre', async (r) => { recibos.push(r); });
  m.estado.online = true;
  await m.nuvem.processar();
  const f = m.sb.chamadas.find((c) => c.tipo === 'funcao');
  assert.equal(f.body.versao, 1);
  assert.equal(f.body.trajetos, undefined, 'corpo só com os campos da seção 2.3');
  assert.ok(m.sb.chamadas.findIndex((c) => c.caminho === `${ESPACO}/${t1.caminho}`) < m.sb.chamadas.indexOf(f));
  await espera(20);
  assert.equal(recibos[0].ref, 'apX');
  assert.equal(recibos[0].hash, hash);
});
