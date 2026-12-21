// nexo-push-aviso · aviso de vencimento do plano do Jano por Web Push (chega com o app fechado). 21/12/2026.
// Chamada só pelo pg_cron (job nexo_push_aviso_diario, 12:00 UTC = 9h de Brasília) com o cabeçalho x-nexo-push-cron.
// O segredo do cron e a chave VAPID privada ficam no Vault (lidos por public.nexo_push_segredos, só service_role).
// Quem avisar: public.nexo_push_pendentes (vence em 3 dias, vence hoje, venceu ontem; no máximo 1 aviso por dia).
// Payload criptografado (aes128gcm, RFC 8291) e assinado com VAPID (RFC 8292) pela lib jsr:@negrel/webpush.
// Não registra dado pessoal no log (nem endpoint, nem usuário): só contagens.
import { createClient } from "npm:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const APP = "agendaessencial";
const CONTATO = "https://bluerose-store.com"; // "sub" do VAPID (RFC 8292 aceita URL)
const TEXTO: Record<number, string> = {
  3: "Seu plano do Jano vence em 3 dias",
  0: "Seu plano do Jano vence hoje. Renove para não parar.",
  [-1]: "Seu plano do Jano venceu. Toque para pagar com Pix.",
};

// Só serviços de push conhecidos (evita SSRF: o endpoint vem do navegador). O banco valida o mesmo (nexo_push_endpoint_ok).
const HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "notify.windows.com", "web.push.apple.com"];
function endpointOk(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
    const h = u.hostname.toLowerCase();
    if (!h || h.endsWith(".")) return false;
    return HOSTS.some((d) => h === d || h.endsWith("." + d));
  } catch { return false; }
}

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

// comparação em tempo constante (sobre o hash, para não vazar o tamanho)
async function iguais(a: string, b: string): Promise<boolean> {
  const h = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0 && a.length > 0 && b.length > 0;
}

function chavesVapid(publica: string, privada: string): webpush.ExportedVapidKeys {
  const raw = Uint8Array.from(atob(publica.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (publica.length % 4)) % 4)), (c) => c.charCodeAt(0));
  const b64u = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const x = b64u(raw.slice(1, 33)), y = b64u(raw.slice(33, 65));
  return {
    publicKey: { kty: "EC", crv: "P-256", x, y, ext: true },
    privateKey: { kty: "EC", crv: "P-256", x, y, d: privada, ext: false },
  };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ erro: "método" }, 405);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const seg = await sb.rpc("nexo_push_segredos");
  const s = (seg.data ?? {}) as Record<string, string>;
  if (seg.error || !s.nexo_push_cron) { console.error("nexo-push-aviso: segredos indisponíveis"); return json({ erro: "config" }, 500); }
  if (!(await iguais(req.headers.get("x-nexo-push-cron") ?? "", s.nexo_push_cron))) return json({ erro: "não autorizado" }, 401);
  if (!s.nexo_push_vapid_privada || !s.nexo_push_vapid_publica) { console.error("nexo-push-aviso: chaves VAPID ausentes"); return json({ erro: "config" }, 500); }

  const pend = await sb.rpc("nexo_push_pendentes", { p_app: APP });
  if (pend.error) { console.error("nexo-push-aviso: falha ao listar", pend.error.code); return json({ erro: "listar" }, 500); }
  const lista = (pend.data ?? []) as { id: number; endpoint: string; p256dh: string; auth: string; dias: number }[];
  if (!lista.length) return json({ ok: true, enviados: 0, removidos: 0, falhas: 0 });

  const vapidKeys = await webpush.importVapidKeys(chavesVapid(s.nexo_push_vapid_publica, s.nexo_push_vapid_privada));
  const as = await webpush.ApplicationServer.new({ contactInformation: CONTATO, vapidKeys });
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  let enviados = 0, falhas = 0;
  const avisados: number[] = [], sumidos: number[] = [];

  for (const i of lista) {
    const corpo = TEXTO[i.dias];
    if (!corpo) continue;
    if (!endpointOk(i.endpoint)) { sumidos.push(i.id); continue; } // fora da lista: apaga e não envia
    try {
      await as.subscribe({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } })
        .pushTextMessage(JSON.stringify({ titulo: "Jano", corpo, url: "app.html#assinatura" }), { ttl: 20 * 3600, urgency: webpush.Urgency.High, topic: "plano" });
      enviados++; avisados.push(i.id);
    } catch (e) {
      const st = e instanceof webpush.PushMessageError ? e.response.status : 0;
      if (st === 404 || st === 410) sumidos.push(i.id); else falhas++;
      if (e instanceof webpush.PushMessageError) await e.response.body?.cancel().catch(() => {});
    }
  }
  if (avisados.length) await sb.from("nexo_push_inscricoes").update({ ultimo_aviso: hoje }).in("id", avisados);
  if (sumidos.length) await sb.from("nexo_push_inscricoes").delete().in("id", sumidos);
  console.log(`nexo-push-aviso: ${lista.length} pendentes, ${enviados} enviados, ${sumidos.length} removidos, ${falhas} falhas`);
  return json({ ok: true, enviados, removidos: sumidos.length, falhas });
});
