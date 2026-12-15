// Hersa · serialização canônica e SHA-256 do lacre.
// ESTE ARQUIVO É COPIADO SEM MUDANÇA para a Edge Function hersa-lacre (Deno) e usado pelo portal do produtor.
// Qualquer mudança em canon() muda todos os hashes: lacres já gravados deixam de conferir. Não mexa sem versão nova.
// Sem DOM e sem import: roda igual no navegador, no Node 20+ e no Deno.

// JSON com as chaves em ordem alfabética, sem espaços. Chave com valor undefined some; undefined em lista vira null.
// Números e textos saem como no JSON.stringify (NaN e Infinity viram null). É a mesma regra do lacre v2.
export function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return v === undefined ? 'null' : JSON.stringify(v);
}

export const temCripto = () => !!(globalThis.crypto && globalThis.crypto.subtle && typeof globalThis.crypto.subtle.digest === 'function');

export class SemCripto extends Error {
  constructor() {
    super('Este navegador não deixou calcular o lacre: ele só funciona com o app aberto pelo endereço seguro (https). Abra o Hersa pelo link oficial e tente de novo.');
    this.name = 'SemCripto';
  }
}

const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');

// SHA-256 de um texto (UTF-8) ou de bytes (ArrayBuffer / Uint8Array), em hexadecimal minúsculo
export async function sha256(entrada) {
  if (!temCripto()) throw new SemCripto();
  const bytes = typeof entrada === 'string' ? new TextEncoder().encode(entrada) : entrada;
  return hex(await globalThis.crypto.subtle.digest('SHA-256', bytes));
}

// hash de um objeto: SHA-256 de canon(obj)
export const hashDe = (obj) => sha256(canon(obj));
