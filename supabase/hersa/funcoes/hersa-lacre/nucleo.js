// Lógica da Edge Function hersa-lacre, sem dependência de Supabase (testada em Node: testes/hersa/servidor/).
//
// Pedido (POST, Authorization: Bearer <JWT do usuário>, corpo JSON até 200 KB):
//   { espaco, tipo: 'aplicacao'|'mapa_mes'|'correcao'|'dossie', ref, retrato: {...}, hashAparelho,
//     anexos: [{caminho, sha256}], lacradoAparelho?: ISO, motivo?: texto (obrigatório se já existe versão),
//     versao?: ignorada (o servidor decide a próxima), trajetos?: [{vooId, hash}] aceito e ignorado (o que vale é o retrato) }
// Ordem: valida -> login -> hash do retrato -> PERMISSÃO (403) -> anexos no Storage -> grava. Anexo só em <espaco>/hersa/.
// Resposta 200: { id, versao, hash, anterior, cadeia, assinatura, chave_id, recebido, repetido? }
//   repetido: true = já havia lacre com o mesmo (espaco, tipo, ref, hash); devolve o registro existente (idempotente)
// Erro: { erro: 'codigo', mensagem, ...extras } com status 400/401/403/409/413/422/500.
//
// Regras do registro (conferidas também pelo gatilho do banco):
//   hash      = sha256(canon(retrato))
//   cadeia    = sha256((anterior ?? '') + hash + recebido)          recebido = ISO UTC com milissegundos
//   assinatura = Ed25519 (base64url, sem "=") sobre mensagemAssinada(lacre), em UTF-8
import { canon, sha256 } from './canon.js';

export const TIPOS = ['aplicacao', 'mapa_mes', 'correcao', 'dossie'];
export const LIMITE_CORPO = 200_000;
export const LIMITE_ANEXO = 5 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const CAMINHO = /^[0-9a-f-]{36}\/hersa\/[A-Za-z0-9._/ -]+$/;

export { canon, sha256 };

// ---------------------------------------------------------------- base64url
export function b64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function deB64url(t) {
  const s = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
export async function sha256Bytes(bytes) {
  const b = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------- mensagem, cadeia e assinatura
export function cadeiaDe(anterior, hash, recebido) {
  return sha256((anterior || '') + hash + recebido);
}
// texto exato que a chave assina; quem confere monta o mesmo texto com os campos do registro
export async function mensagemAssinada(l) {
  return canon({
    v: 3, espaco: l.espaco, tipo: l.tipo, ref: l.ref, versao: l.versao, hash: l.hash,
    anexos: await sha256(canon(l.anexos || [])), anterior: l.anterior ?? null,
    recebido: l.recebido, cadeia: l.cadeia, chave_id: l.chave_id,
  });
}
export async function gerarChave(agora = new Date()) {
  const par = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const privada = b64url(await crypto.subtle.exportKey('pkcs8', par.privateKey));
  const publica = b64url(await crypto.subtle.exportKey('raw', par.publicKey));
  const chave_id = 'hersa-' + agora.toISOString().slice(0, 10).replace(/-/g, '');
  return { chave_id, privada, publica };
}
export async function importarChave(guardada) {
  const privada = await crypto.subtle.importKey('pkcs8', deB64url(guardada.privada), { name: 'Ed25519' }, false, ['sign']);
  return { chave_id: guardada.chave_id, publica: guardada.publica, privada };
}
export async function assinar(privada, texto) {
  return b64url(await crypto.subtle.sign({ name: 'Ed25519' }, privada, new TextEncoder().encode(texto)));
}
export async function verificar(publicaB64, texto, assinaturaB64) {
  try {
    const k = await crypto.subtle.importKey('raw', deB64url(publicaB64), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'Ed25519' }, k, deB64url(assinaturaB64), new TextEncoder().encode(texto));
  } catch { return false; }
}
// prova de que a chave privada do servidor corresponde à pública publicada (não serve como lacre: não é um objeto canônico)
export function mensagemProva(nonce, quando) {
  return 'hersa-lacre-prova|' + nonce + '|' + quando;
}

// ---------------------------------------------------------------- validação do pedido
const falha = (status, erro, mensagem, extra = {}) => ({ status, corpo: { erro, mensagem, ...extra } });

export function validarPedido(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return falha(400, 'pedido_invalido', 'Corpo do pedido inválido.');
  const espaco = String(c.espaco || '').toLowerCase();
  if (!UUID.test(espaco)) return falha(400, 'espaco_invalido', 'Empresa inválida.');
  if (!TIPOS.includes(c.tipo)) return falha(400, 'tipo_invalido', 'Tipo de lacre inválido.');
  if (typeof c.ref !== 'string' || c.ref.length < 1 || c.ref.length > 80 || /[\u0000-\u001f\u007f]/.test(c.ref)) return falha(400, 'ref_invalida', 'Referência inválida.');
  if (!c.retrato || typeof c.retrato !== 'object' || Array.isArray(c.retrato)) return falha(400, 'retrato_invalido', 'Retrato ausente.');
  const texto = canon(c.retrato);
  if (texto.includes('\\u0000')) return falha(400, 'retrato_invalido', 'Retrato com caractere nulo.');
  if (new TextEncoder().encode(texto).length > 190_000) return falha(413, 'retrato_grande', 'Retrato acima de 190 KB.');
  if (typeof c.hashAparelho !== 'string' || !HEX64.test(c.hashAparelho)) return falha(400, 'hash_invalido', 'hashAparelho deve ter 64 caracteres hexadecimais.');
  const anexos = c.anexos == null ? [] : c.anexos;
  if (!Array.isArray(anexos) || anexos.length > 50) return falha(400, 'anexos_invalidos', 'Anexos inválidos (máx. 50).');
  const vistos = new Set();
  const limpos = [];
  for (const a of anexos) {
    const cam = a && a.caminho, h = a && a.sha256;
    if (typeof cam !== 'string' || cam.length > 300 || !CAMINHO.test(cam) || cam.includes('..') || cam.includes('//') || !cam.startsWith(espaco + '/hersa/'))
      return falha(400, 'anexo_invalido', 'Caminho de anexo fora da pasta da empresa.', { caminho: cam ?? null });
    if (typeof h !== 'string' || !HEX64.test(h)) return falha(400, 'anexo_invalido', 'sha256 do anexo inválido.', { caminho: cam });
    if (vistos.has(cam)) return falha(400, 'anexo_repetido', 'Anexo repetido.', { caminho: cam });
    vistos.add(cam); limpos.push({ caminho: cam, sha256: h });
  }
  let lacradoAparelho = null;
  if (c.lacradoAparelho != null) {
    const d = new Date(c.lacradoAparelho);
    if (typeof c.lacradoAparelho !== 'string' || isNaN(d)) return falha(400, 'data_invalida', 'lacradoAparelho inválido.');
    lacradoAparelho = d.toISOString();
  }
  let motivo = null;
  if (c.motivo != null) {
    if (typeof c.motivo !== 'string' || c.motivo.length > 500) return falha(400, 'motivo_invalido', 'Motivo inválido (máx. 500).');
    motivo = c.motivo.trim() || null;
  }
  return { ok: true, dados: { espaco, tipo: c.tipo, ref: c.ref, retrato: c.retrato, hashAparelho: c.hashAparelho, anexos: limpos, lacradoAparelho, motivo } };
}

// ---------------------------------------------------------------- fluxo completo
// ctx: { usuario, agora(): number, chave: {chave_id, privada}, arquivo(caminho) -> Uint8Array|null,
//        db: { estado({espaco, usuario, tipo, ref}) -> {ok, versao, anterior}|{erro},
//              gravar(registro) -> {ok, id}|{conflito}|{erro} } }
export async function lacrar(corpo, ctx) {
  const v = validarPedido(corpo);
  if (!v.ok) return v;
  const p = v.dados;
  if (!ctx.usuario) return falha(401, 'sem_login', 'Entre na conta para lacrar.');

  const hash = await sha256(canon(p.retrato));
  if (hash !== p.hashAparelho) return falha(422, 'hash_diferente', 'O hash enviado não confere com o retrato recebido.', { hashServidor: hash });

  // permissão ANTES de tocar no Storage: quem não escreve nesta empresa não descobre nada sobre arquivos dela
  const pre = await ctx.db.estado({ espaco: p.espaco, usuario: ctx.usuario, tipo: p.tipo, ref: p.ref, hash });
  if (!pre || pre.erro) {
    if (pre && pre.erro === 'sem_permissao') return falha(403, 'sem_permissao', 'Sem permissão para lacrar nesta empresa (membro com escrita e plano em dia).');
    return falha(500, 'erro_banco', 'Falha ao ler a cadeia.');
  }
  // reenvio do mesmo conteúdo (fila offline): devolve o registro que já existe, sem nova versão
  if (pre.existente) return { status: 200, corpo: { ...pre.existente, repetido: true } };
  if (pre.versao > 1 && !p.motivo) return falha(422, 'motivo_obrigatorio', 'Já existe lacre deste registro: a nova versão precisa de motivo.', { versao: pre.versao });

  for (const a of p.anexos) {
    const bytes = await ctx.arquivo(a.caminho);
    if (!bytes) return falha(422, 'anexo_ausente', 'Anexo citado no lacre não está no servidor. Envie o arquivo antes.', { caminho: a.caminho });
    if (bytes.byteLength > LIMITE_ANEXO) return falha(422, 'anexo_grande', 'Anexo acima de 5 MB.', { caminho: a.caminho });
    if ((await sha256Bytes(bytes)) !== a.sha256) return falha(422, 'anexo_diferente', 'O arquivo no servidor não confere com o sha256 informado.', { caminho: a.caminho });
  }

  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const est = tentativa === 0 ? pre : await ctx.db.estado({ espaco: p.espaco, usuario: ctx.usuario, tipo: p.tipo, ref: p.ref, hash });
    if (!est || est.erro) {
      if (est && est.erro === 'sem_permissao') return falha(403, 'sem_permissao', 'Sem permissão para lacrar nesta empresa (membro com escrita e plano em dia).');
      return falha(500, 'erro_banco', 'Falha ao ler a cadeia.');
    }
    if (est.existente) return { status: 200, corpo: { ...est.existente, repetido: true } };
    if (est.versao > 1 && !p.motivo) return falha(422, 'motivo_obrigatorio', 'Já existe lacre deste registro: a nova versão precisa de motivo.', { versao: est.versao });
    const recebido = new Date(ctx.agora()).toISOString();
    const anterior = est.anterior || null;
    const cadeia = await cadeiaDe(anterior, hash, recebido);
    const reg = { espaco: p.espaco, tipo: p.tipo, ref: p.ref, versao: est.versao, hash, anexos: p.anexos, anterior, recebido, cadeia, chave_id: ctx.chave.chave_id };
    const assinatura = await assinar(ctx.chave.privada, await mensagemAssinada(reg));
    const r = await ctx.db.gravar({ ...reg, usuario: ctx.usuario, retrato: p.retrato, assinatura, lacradoAparelho: p.lacradoAparelho, motivo: p.motivo });
    if (r && r.ok) return { status: 200, corpo: { id: r.id, versao: reg.versao, hash, anterior, cadeia, assinatura, chave_id: reg.chave_id, recebido } };
    if (r && r.conflito) continue;
    if (r && r.erro === 'sem_permissao') return falha(403, 'sem_permissao', 'Sem permissão para lacrar nesta empresa.');
    return falha(500, 'erro_banco', 'Falha ao gravar o lacre.', { detalhe: r && r.erro ? String(r.erro).slice(0, 200) : null });
  }
  return falha(409, 'conflito', 'Muitos lacres ao mesmo tempo nesta empresa. Tente de novo.');
}

// confere um registro devolvido pelo servidor (usado pelo portal e pelos testes)
export async function conferirRegistro(l, publica) {
  const hash = l.retrato ? await sha256(canon(l.retrato)) : l.hash;
  const cadeia = await cadeiaDe(l.anterior, l.hash, l.recebido);
  const assinaturaOk = await verificar(publica, await mensagemAssinada(l), l.assinatura);
  return { hashOk: hash === l.hash, cadeiaOk: cadeia === l.cadeia, assinaturaOk };
}
