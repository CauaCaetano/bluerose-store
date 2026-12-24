// Lembrete do fim do dia: às 18h, com o Anshar fechado, o aparelho avisa o que tem amanhã e se faltou lançar o dia. Só conta de verdade, e só depois que a pessoa toca em ligar.
import { S } from './ponte.js';
const CHAVE = 'BNt5U-JxyNGPf-jnqTEMxmprdJaewGCHF6Q7doM8BTd7tF6jA-6zER_htGRQr7Qv3zbnRfEZnEeuxhFsbOF00KA'; // pública (a privada fica no servidor)
const bytes = (b) => { const s = b.replace(/-/g, '+').replace(/_/g, '/'), r = atob(s + '='.repeat((4 - (s.length % 4)) % 4)); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
export const daParaLembrar = () => !S.demo && !!S.sb && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
export const iphoneSemIcone = () => !S.demo && /iPhone|iPad/.test(navigator.userAgent) && !('PushManager' in window);
const guarda = () => `anshar-lembrete:${S.ctx?.eu}`;
export const ligado = () => { try { return localStorage.getItem(guarda()) === '1' && Notification.permission === 'granted'; } catch { return false; } };
const registro = () => Promise.race([navigator.serviceWorker.ready, new Promise((ok, no) => setTimeout(() => no(new Error('Recarregue a página e tente de novo.')), 6000))]);
export async function ligar() {
  const p = await Notification.requestPermission(); if (p !== 'granted') throw new Error('O navegador bloqueou o aviso. Libere as notificações deste site e toque de novo.');
  const r = await registro(); let s = await r.pushManager.getSubscription(); const k = bytes(CHAVE), a = s?.options?.applicationServerKey && new Uint8Array(s.options.applicationServerKey);
  if (s && !(a && a.length === k.length && a.every((x, i) => x === k[i]))) { await s.unsubscribe(); s = null; }
  s = s || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }); const j = s.toJSON();
  const { error } = await S.sb.rpc('nexo_push_inscrever', { p_app: 'anshar', p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }); if (error) throw new Error('Não deu para ligar o lembrete agora. Tente de novo.');
  localStorage.setItem(guarda(), '1');
}
export async function desligar() {
  const s = await (await registro()).pushManager.getSubscription(); if (s) { const { error } = await S.sb.rpc('nexo_push_sair', { p_endpoint: s.endpoint }); if (error) throw new Error('Não deu para desligar agora. Tente de novo.'); await s.unsubscribe(); } localStorage.removeItem(guarda());
}
const marcas = () => Object.keys(localStorage).filter((k) => k.startsWith('anshar-lembrete:'));
// Ao sair da conta (ou quando outra pessoa entra neste aparelho), o aviso da conta anterior para. A marca só some quando o aparelho foi mesmo cortado; senão tenta de novo na próxima entrada.
// Saindo por outra tela, o servidor já não envia: ele só avisa quem ainda tem a sessão em que ligou o lembrete.
export async function cortar() {
  if (S.demo || !marcas().length) return false;
  const corta = async () => { const r = await navigator.serviceWorker.getRegistration(), s = await r?.pushManager?.getSubscription(); if (!s) return true;
    const [local] = await Promise.allSettled([s.unsubscribe(), S.sb.rpc('nexo_push_sair', { p_endpoint: s.endpoint })]); return local.value === true; };
  const foi = await Promise.race([corta().catch(() => false), new Promise((ok) => setTimeout(ok, 4000, false))]); if (foi) marcas().forEach((k) => localStorage.removeItem(k)); return foi;
}
// Na entrada: corta o de outra pessoa; se é a mesma, renova a inscrição (a sessão pode ser nova).
export async function acertar() {
  if (S.demo || !S.ctx?.eu) return; if (marcas().some((k) => k !== guarda()) && !(await cortar())) return; if (ligado()) await ligar();
}
