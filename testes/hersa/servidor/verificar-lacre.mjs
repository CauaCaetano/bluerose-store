#!/usr/bin/env node
// Conferência INDEPENDENTE de um lacre da Hersa (não importa nada do código do servidor nem do app).
// Uso:  node verificar-lacre.mjs registro.json [lacre-chave.json]
//   registro.json: um item de "lacres" devolvido por hersa-portal (ou a linha de hersa_lacres)
// Confere: (1) sha256 do retrato canônico = hash; (2) cadeia = sha256(anterior + hash + recebido);
//          (3) assinatura Ed25519 da mensagem v3 com a chave pública publicada.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// regra de canonização (arquitetura 2.3): chaves ordenadas, sem espaços, undefined omitido em objeto e null em lista
function canonico(v) {
  if (Array.isArray(v)) return '[' + v.map(canonico).join(',') + ']';
  if (v && typeof v === 'object') {
    const ks = Object.keys(v).filter((k) => v[k] !== undefined).sort();
    return '{' + ks.map((k) => JSON.stringify(k) + ':' + canonico(v[k])).join(',') + '}';
  }
  return v === undefined ? 'null' : JSON.stringify(v);
}
const sha = (t) => createHash('sha256').update(t, 'utf8').digest('hex');

export function mensagemV3(l) {
  return canonico({
    v: 3, espaco: l.espaco, tipo: l.tipo, ref: l.ref, versao: l.versao, hash: l.hash,
    anexos: sha(canonico(l.anexos || [])), anterior: l.anterior ?? null,
    recebido: l.recebido, cadeia: l.cadeia, chave_id: l.chave_id,
  });
}

export function chavePublica(publicaB64url) {
  return createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: publicaB64url }, format: 'jwk' });
}

export function conferir(l, chaves) {
  const lista = Array.isArray(chaves.chaves) ? chaves.chaves : [chaves];
  const c = lista.find((k) => k.chave_id === l.chave_id);
  const r = {
    hash: l.retrato ? sha(canonico(l.retrato)) === l.hash : null,
    cadeia: sha((l.anterior || '') + l.hash + l.recebido) === l.cadeia,
    chaveConhecida: !!c,
    assinatura: false,
  };
  if (c) r.assinatura = verify(null, Buffer.from(mensagemV3(l), 'utf8'), chavePublica(c.publica), Buffer.from(l.assinatura, 'base64url'));
  r.ok = r.hash !== false && r.cadeia && r.assinatura;
  return r;
}

// prova devolvida por hersa-lacre {acao:'chave'}
export function conferirProva(prova, chaves) {
  const lista = Array.isArray(chaves.chaves) ? chaves.chaves : [chaves];
  return lista.some((c) => verify(null, Buffer.from(prova.mensagem, 'utf8'), chavePublica(c.publica), Buffer.from(prova.assinatura, 'base64url')));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const aqui = dirname(fileURLToPath(import.meta.url));
  const reg = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const chaves = JSON.parse(readFileSync(process.argv[3] || resolve(aqui, '../../../demos/sistemas/hersa/lacre-chave.json'), 'utf8'));
  const r = conferir(reg, chaves);
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.ok ? 0 : 1);
}
