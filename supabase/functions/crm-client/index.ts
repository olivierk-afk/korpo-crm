// Supabase Edge Function : crm-client. Les règles sont dans coeur.js, essayées dans tests/essai.html.
// Déployée avec verify_jwt = false : le client de l'entreprise n'a pas de compte, son lien suffit.
// « envoyer » exige la session d'un membre de l'entreprise ; « relances », le secret de l'horloge.
// Stripe, Meta et la ligne téléphonique de l'entreprise appellent ?canal=… : chaque avis est vérifié dans canaux.js et lignes.js.
// Secrets facultatifs ; sans eux, le service reste éteint :
//   STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRETS (séparés par une virgule). Les prix sont dans forfaits.js
//   STRIPE_ESSAI_COMPAGNIES : avec une clé de test, les seules entreprises qui voient Stripe (identifiants séparés par une virgule)
//   META_APP_ID, META_APP_SECRET, META_VERIFY_TOKEN
//   CRM_CHIFFRE (longue phrase au hasard, à ne plus changer) : suffit pour brancher les lignes téléphoniques et les comptes Zum Rails des entreprises
//   ZUM_ESSAI=oui pour le bac à sable de Zum Rails
//   INTUIT_CLIENT_ID, INTUIT_CLIENT_SECRET, avec CRM_CHIFFRE · INTUIT_ESSAI=oui pour leur bac à sable
// Les inscriptions sont ouvertes ; CRM_INSCRIPTIONS=non les ferme. CRM_CONDITIONS_URL remplace la page des conditions.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { traiter } from "./coeur.js";
import { coffre } from "./quickbooks.js";
import { entreprisesEssai } from "./commun.js";

function serverKey(): string {
  try {
    const named = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}")["korpo_2026_12"];
    if (typeof named === "string" && named) return named;
  } catch (_e) { /* clé par défaut */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
const ADRESSE = Deno.env.get("CRM_FROM_EMAIL") || "soumissions@korposolutions.com";
const SITE = "https://crm.korposolutions.com";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const base64 = (t: string) => btoa(Array.from(new TextEncoder().encode(t), (b) => String.fromCharCode(b)).join(""));

async function courriel(m: any): Promise<boolean> {
  const nom = String(m.de || "CRM").replace(/[^\p{L}\p{N} .&'’-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `"${nom} (via Korpo)" <${ADRESSE}>`, to: [m.to], ...(m.repondreA ? { reply_to: m.repondreA } : {}), subject: m.subject, html: m.html, attachments: (m.attachments || []).map((a: any) => ({ filename: a.filename, content: base64(a.contenu) })) }),
  });
  if (!res.ok) console.error("Resend", res.status, await res.text());
  return res.ok;
}

const env = (n: string) => Deno.env.get(n) || "";
// { a: { b: [1] } } devient a[b][0]=1, la forme que Stripe attend
function champs(v: any, nom = "", p = new URLSearchParams()): URLSearchParams {
  if (v === undefined || v === null) return p;
  if (typeof v === "object") for (const [k, x] of Object.entries(v)) champs(x, nom ? `${nom}[${k}]` : k, p); else p.append(nom, String(v));
  return p;
}
async function lireJson(nom: string, res: Response) {
  const r = await res.json().catch(() => ({}));
  if (!res.ok) { console.error(nom, res.status, r?.error?.code || r?.code, r?.error?.message || r?.message); throw new Error(`${nom} ${res.status}`); }
  return r;
}
// Version fixe : Stripe ne change pas la forme de ses réponses sans qu'on l'ait essayé
const STRIPE_VERSION = "2026-12-16.endive";
const stripe = env("STRIPE_SECRET_KEY") && ((methode: string, chemin: string, corps?: any, plus: any = {}) => fetch(`https://api.stripe.com/v1/${chemin}`, {
  method: methode, headers: { Authorization: `Bearer ${env("STRIPE_SECRET_KEY")}`, "Stripe-Version": STRIPE_VERSION, "Content-Type": "application/x-www-form-urlencoded", ...(plus.compte ? { "Stripe-Account": plus.compte } : {}), ...(plus.cle ? { "Idempotency-Key": plus.cle } : {}) },
  body: corps ? champs(corps) : undefined, signal: AbortSignal.timeout(20000),
}).then((r) => lireJson("Stripe", r)));
// La ligne de chaque entreprise, avec ses propres clés : rien n'appartient à Korpo
async function lireLigne(nom: string, res: Response) {
  const r = await res.json().catch(() => ({}));
  if (res.ok) return r;
  console.error(nom, res.status, r?.code, r?.message);
  throw Object.assign(new Error(`${nom} ${res.status}`), { statut: res.status });
}
const telephonie = {
  twilio: async (methode: string, chemin: string, p: any, s: any) => {
    const u = `https://api.twilio.com/2010-04-01/Accounts/${s.sid}/${chemin}`, q = new URLSearchParams(p || {});
    return lireLigne("Twilio", await fetch(methode === "GET" ? `${u}?${q}` : u, { method: methode, headers: { Authorization: `Basic ${btoa(`${s.sid}:${s.jeton}`)}` }, body: methode === "GET" ? undefined : q, signal: AbortSignal.timeout(15000) }));
  },
  justcall: async (methode: string, chemin: string, p: any, s: any) => {
    const u = `https://api.justcall.io/v2.1/${chemin}`;
    return lireLigne("JustCall", await fetch(methode === "GET" && p ? `${u}?${new URLSearchParams(p)}` : u, { method: methode, headers: { Authorization: `${s.cle}:${s.jeton}`, Accept: "application/json", "Content-Type": "application/json" }, body: methode === "GET" || !p ? undefined : JSON.stringify(p), signal: AbortSignal.timeout(15000) }));
  },
  // Zapier ou Make : l'adresse a été vérifiée dans lignes.js ; aucune redirection n'est suivie
  crochet: async (u: string, p: any) => {
    const res = await fetch(u, { method: "POST", redirect: "error", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p), signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw Object.assign(new Error(`Crochet ${res.status}`), { statut: res.status });
  },
};
// Zum Rails : demandes de fonds Interac, avec le compte de l'entreprise
const interac = async (methode: string, chemin: string, corps?: any, plus: any = {}) => {
  const res = await fetch(`https://api-${env("ZUM_ESSAI") === "oui" ? "sandbox" : "app"}.zumrails.com/api/${chemin}`, { method: methode, headers: { Accept: "application/json", ...(corps ? { "Content-Type": "application/json" } : {}), ...(plus.jeton ? { Authorization: `Bearer ${plus.jeton}` } : {}), ...(plus.cle ? { "idempotency-key": plus.cle } : {}) }, body: corps ? JSON.stringify(corps) : undefined, signal: AbortSignal.timeout(20000) });
  const r = await res.json().catch(() => ({})), statut = res.ok && r?.isError ? Number(r.statusCode) || 400 : res.status;
  if (res.ok && !r?.isError) return r?.result;
  throw Object.assign(new Error(`Zum Rails ${statut} ${String(r?.message || "").slice(0, 200)}`), { statut });
};
const META = "v27.0";
const meta = env("META_APP_ID") && env("META_APP_SECRET") && ((methode: string, chemin: string, p: any) => {
  const { access_token, ...reste } = p, entetes: Record<string, string> = access_token ? { Authorization: `Bearer ${access_token}` } : {}, q = champs(reste);
  return fetch(`https://graph.facebook.com/${META}/${chemin}${methode === "POST" ? "" : `?${q}`}`, { method: methode, headers: entetes, body: methode === "POST" ? q : undefined, signal: AbortSignal.timeout(15000) }).then((r) => lireJson("Meta", r));
});

// QuickBooks : une réponse 200 peut contenir un refus. Sans « statut », le moteur sait qu'on n'a pas eu de réponse.
async function lireIntuit(res: Response) {
  const r = await res.json().catch(() => ({})), f = r?.Fault || r?.fault, x = (f?.Error || f?.error)?.[0];
  if (res.ok && !f) return r;
  const code = String(x?.code || r?.error || ""), err: any = new Error(x?.Detail || x?.detail || x?.Message || x?.message || code || `Intuit ${res.status}`);
  console.error("Intuit", res.status, code, x?.Message || "", res.headers.get("intuit_tid"));
  throw Object.assign(err, { statut: res.status, code });
}
const intuit = env("INTUIT_CLIENT_ID") && env("INTUIT_CLIENT_SECRET") && env("CRM_CHIFFRE") && (async (methode: string, chemin: string, corps?: any, plus: any = {}) => {
  const commun = { method: methode, signal: AbortSignal.timeout(20000) };
  if (chemin.startsWith("oauth/")) {
    const jeton = chemin === "oauth/jeton", headers = { Authorization: `Basic ${btoa(`${env("INTUIT_CLIENT_ID")}:${env("INTUIT_CLIENT_SECRET")}`)}`, Accept: "application/json", "Content-Type": jeton ? "application/x-www-form-urlencoded" : "application/json" };
    return lireIntuit(await fetch(jeton ? "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer" : "https://developer.api.intuit.com/v2/oauth2/tokens/revoke", { ...commun, headers, body: jeton ? new URLSearchParams(corps) : JSON.stringify(corps) }));
  }
  const u = new URL(`https://${env("INTUIT_ESSAI") === "oui" ? "sandbox-" : ""}quickbooks.api.intuit.com/v3/${chemin}`);
  u.searchParams.set("minorversion", "75");
  if (plus.requestid) u.searchParams.set("requestid", plus.requestid);
  return lireIntuit(await fetch(u, { ...commun, headers: { Authorization: `Bearer ${plus.acces}`, Accept: "application/json", ...(corps ? { "Content-Type": "application/json" } : {}) }, body: corps ? JSON.stringify(corps) : undefined }));
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false } });
  // 22P02 : un identifiant mal formé ne correspond à rien
  const ok = (r: any) => { if (r.error) { if (r.error.code === "22P02") return null; throw r.error; } return r.data; };
  const table = (t: string) => sb.from(`crm_${t}`);
  const filtrer = (q: any, f: Record<string, unknown>) => Object.entries(f).reduce((x, [k, v]) => (Array.isArray(v) ? x.in(k, v) : v === null ? x.is(k, null) : x.eq(k, v)), q);
  const db = {
    un: async (t: string, f: any) => ok(await filtrer(table(t).select("*"), f).limit(1).maybeSingle()),
    // La base rend au plus 1000 lignes à la fois
    tous: async (t: string, f: any) => {
      const tout: any[] = [];
      for (let de = 0; ; de += 1000) { const l = ok(await filtrer(table(t).select("*"), f).order(t === "reglages" ? "compagnie_id" : "id").range(de, de + 999)) || []; tout.push(...l); if (l.length < 1000) return tout; }
    },
    maj: async (t: string, id: string, champs: any, si: any = {}) => ok(await filtrer(table(t).update(champs).eq("id", id), si).select().maybeSingle()),
    inserer: async (t: string, ligne: any) => { if (t === "essais") { ok(await table(t).insert(ligne)); return ligne; } return ok(await table(t).insert(ligne).select().single()); },
    retirer: async (t: string, f: any) => { ok(await filtrer(table(t).delete(), f)); },
    compter: async (cle: string, depuis: string) => { const { count, error } = await table("essais").select("cle", { count: "exact", head: true }).eq("cle", cle).gte("le", depuis); if (error) throw error; return count || 0; },
  };

  let membre: string | null = null;
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim(), horloge = req.headers.get("x-cron-secret") || "";
  if (jwt && jwt.split(".").length === 3) { const { data } = await sb.auth.getUser(jwt); membre = String(data?.user?.email || "").toLowerCase() || null; }

  // Le même secret d'horloge que le portail, gardé dans le Vault de la base
  const cron = horloge ? ok(await sb.rpc("korpo_verifier_secret_cron", { p: horloge })) === true : false;

  const url = new URL(req.url), canal = url.searchParams.get("canal");
  // Cinq photos réduites au plus dans une demande ; un avis de service est toujours petit
  const max = canal ? 500000 : 7500000;
  let corps: any = null, brut = "";
  if (Number(req.headers.get("content-length") || 0) <= max) { try { brut = await req.text(); if (brut.length > max) brut = ""; else if (!canal) corps = JSON.parse(brut); } catch (_e) { /* corps illisible */ } }
  const r = await traiter(corps, {
    db, courriel, membre, site: SITE, cron, adresse: `${env("SUPABASE_URL")}/functions/v1/crm-client`,
    canal: canal ? { canal, methode: req.method, query: url.searchParams, entetes: (n: string) => req.headers.get(n), brut } : null,
    televerser: async (chemin: string, octets: Uint8Array) => { const { error } = await sb.storage.from("crm-photos").upload(chemin, octets, { contentType: "image/jpeg" }); if (error) throw error; },
    stripe, telephonie, meta, intuit, interac, coffre: env("CRM_CHIFFRE") ? coffre(env("CRM_CHIFFRE")) : null,
    // Finir après avoir répondu : Stripe n'attend pas que QuickBooks ait fini
    plusTard: (travail: () => Promise<unknown>) => { (globalThis as any).EdgeRuntime.waitUntil(travail()); },
    creerCompte: async (email: string, password: string) => { const { error } = await sb.auth.admin.createUser({ email, password, email_confirm: true }); if (error?.code === "email_exists") return "existe"; if (error) throw error; return "cree"; },
    config: { stripe_essai: entreprisesEssai(env("STRIPE_SECRET_KEY"), env("STRIPE_ESSAI_COMPAGNIES")), inscriptions: env("CRM_INSCRIPTIONS") !== "non", conditions: env("CRM_CONDITIONS_URL") || `${SITE}/conditions.html`, meta_app: env("META_APP_ID"), meta_version: META, intuit_app: env("INTUIT_CLIENT_ID") },
    secrets: { stripe: env("STRIPE_WEBHOOK_SECRETS").split(",").map((x) => x.trim()).filter(Boolean), meta: env("META_APP_SECRET"), meta_verif: env("META_VERIFY_TOKEN") },
    ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim(), agent: req.headers.get("user-agent") || "",
  });
  if (r.brut) return new Response(r.brut.texte, { status: r.brut.statut, headers: { "Content-Type": r.brut.type } });
  return new Response(JSON.stringify(r.corps), { status: r.statut, headers: { ...cors, "Content-Type": "application/json" } });
});
