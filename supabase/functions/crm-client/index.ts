// Supabase Edge Function : crm-client. Les règles sont dans coeur.js, essayées dans tests/essai.html.
// Déployée avec verify_jwt = false : le client de l'entreprise n'a pas de compte, son lien suffit.
// « envoyer » exige la session d'un membre de l'entreprise ; « relances », le secret de l'horloge.
// Stripe, Meta et la ligne téléphonique de l'entreprise appellent ?canal=… : chaque avis est vérifié dans canaux.js et lignes.js.
// Secrets facultatifs ; sans eux, le service reste éteint :
//   STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRETS (séparés par une virgule). Les prix sont dans forfaits.js
//   STRIPE_ESSAI_COMPAGNIES : avec une clé de test, les seules entreprises qui voient Stripe (identifiants séparés par une virgule)
//   META_APP_ID, META_APP_SECRET, META_VERIFY_TOKEN, META_MESSAGES (« oui » après l’approbation de Meta : Messenger et Instagram)
//   CRM_CHIFFRE (longue phrase au hasard, à ne plus changer) : suffit pour brancher les lignes téléphoniques des entreprises
//   CRM_DEPOTS_DOMAINE (sous-domaine qui reçoit les avis de virement, par exemple depots.korposolutions.com), CRM_RESEND_SECRET (whsec_…),
//   CRM_RESEND_LECTURE : clé Resend qui peut lire les courriels reçus, si RESEND_API_KEY ne le peut pas
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, avec CRM_CHIFFRE : envoyer avec le Gmail de chacun
//   GOOGLE_ESSAI_COMPAGNIES : avant l'accord de Google, les seules entreprises qui voient Gmail
//   MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET, avec CRM_CHIFFRE : Outlook et Hotmail de chacun
//   INTUIT_CLIENT_ID, INTUIT_CLIENT_SECRET, avec CRM_CHIFFRE · INTUIT_ESSAI=oui pour leur bac à sable
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY : alertes sur le téléphone, les mêmes clés que le portail
//   CRM_VERIFICATION=oui : rien n'atteint un client tant que l'entreprise n'a pas prouvé sa licence RBQ (verification.js)
// Les inscriptions sont ouvertes ; CRM_INSCRIPTIONS=non les ferme. CRM_CONDITIONS_URL remplace la page des conditions.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";
import { traiter } from "./coeur.js";
import { coffre } from "./quickbooks.js";
import { entreprisesEssai } from "./commun.js";
import { joindreImages } from "./courriel.js";
import { adressePublique, ipPublique } from "./marque.js";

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
  const page = joindreImages(m.html);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `"${nom} (via Korpo)" <${ADRESSE}>`, to: [m.to], ...(m.repondreA ? { reply_to: m.repondreA } : {}), subject: m.subject, html: page.html, attachments: [...(m.attachments || []).map((a: any) => ({ filename: a.filename, content: base64(a.contenu) })), ...page.images.map((i: any) => ({ filename: i.nom, content: i.base64, content_type: i.type, content_id: i.cid }))] }),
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
// Les avis de virement Interac transférés par les entreprises : Resend les reçoit et vérifie leur origine
const lireCourriel = async (id: string) => {
  const res = await fetch(`https://api.resend.com/emails/receiving/${id}?html_format=cid`, { headers: { Authorization: `Bearer ${env("CRM_RESEND_LECTURE") || env("RESEND_API_KEY")}` }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Resend, lecture ${res.status}`);
  return res.json();
};
// Les fichiers joints à un courriel reçu, avec une adresse de téléchargement temporaire
const piecesRecues = async (id: string) => {
  const res = await fetch(`https://api.resend.com/emails/receiving/${id}/attachments?limit=100`, { headers: { Authorization: `Bearer ${env("CRM_RESEND_LECTURE") || env("RESEND_API_KEY")}` }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Resend, pièces ${res.status}`);
  return (await res.json()).data || [];
};
// Le registre public des licences de la RBQ (Données Québec, mis à jour chaque jour) : une licence à la fois
const RBQ = "32f6ec46-85fd-45e9-945b-965d9235840a";
const registre = async (licence: string) => {
  const q = new URLSearchParams({ resource_id: RBQ, limit: "20", filters: JSON.stringify({ "Numero de licence": licence }) });
  const res = await fetch(`https://www.donneesquebec.ca/recherche/api/3/action/datastore_search?${q}`, { signal: AbortSignal.timeout(20000) });
  const r = await res.json();
  if (!res.ok || !r?.success) throw new Error(`Registre RBQ ${res.status}`);
  const l = r.result.records;
  return l.length ? { statut: l[0]["Statut de la licence"], courriel: l[0]["Courriel"], nom: l[0]["Nom de l'intervenant"], autres: l.map((x: any) => x["Autre nom"]).filter(Boolean) } : null;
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

// Google : obtenir ou retirer un accès, et envoyer un courriel. Rien d'autre n'est demandé.
async function lireGoogle(res: Response) {
  const r = await res.json().catch(() => ({}));
  if (res.ok) return r;
  const f = r?.error, code = typeof f === "string" ? f : String(f?.errors?.[0]?.reason || f?.status || "");
  throw Object.assign(new Error((typeof f === "object" && f?.message) || r?.error_description || `Google ${res.status}`), { statut: res.status, code });
}
// Microsoft : obtenir un accès, envoyer, et lire les nouveaux messages de la boîte de réception
const outlook = env("MICROSOFT_CLIENT_ID") && env("MICROSOFT_CLIENT_SECRET") && env("CRM_CHIFFRE") && (async (quoi: string, corps: any, acces = "") => {
  const delai = AbortSignal.timeout(20000), porte = { Authorization: `Bearer ${acces}` };
  if (quoi === "jeton") return lireGoogle(await fetch("https://login.microsoftonline.com/common/oauth2/v2.0/token", { method: "POST", signal: delai, body: new URLSearchParams({ ...corps, client_id: env("MICROSOFT_CLIENT_ID"), client_secret: env("MICROSOFT_CLIENT_SECRET") }) }));
  if (quoi === "envoyer") return lireGoogle(await fetch("https://graph.microsoft.com/v1.0/me/sendMail", { method: "POST", signal: delai, headers: { ...porte, "Content-Type": "text/plain" }, body: btoa(Array.from(new TextEncoder().encode(corps.mime), (o) => String.fromCharCode(o)).join("")) }));
  const q = new URLSearchParams({ $filter: `receivedDateTime ge ${new Date(corps.depuis).toISOString()}`, $orderby: "receivedDateTime", $top: "50", $select: "id,subject,from,ccRecipients,body,receivedDateTime,hasAttachments" });
  return lireGoogle(await fetch(`https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?${q}`, { signal: delai, headers: { ...porte, Prefer: 'outlook.body-content-type="text"' } }));
});
const gmail = env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET") && env("CRM_CHIFFRE") && (async (quoi: string, corps: any, acces = "") => {
  const commun = { method: "POST", signal: AbortSignal.timeout(20000) };
  if (quoi === "envoyer") return lireGoogle(await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { ...commun, headers: { Authorization: `Bearer ${acces}`, "Content-Type": "application/json" }, body: JSON.stringify(corps) }));
  const jeton = quoi === "jeton";
  return lireGoogle(await fetch(`https://oauth2.googleapis.com/${jeton ? "token" : "revoke"}`, { ...commun, body: new URLSearchParams({ ...corps, ...(jeton ? { client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET") } : {}) }) }));
});

// Une alerte sur un appareil : chiffrée pour lui seul. Gardée un jour s'il est éteint.
const pousser = env("VAPID_PUBLIC_KEY") && env("VAPID_PRIVATE_KEY") && (async (abonnement: any, message: any) => {
  try {
    await webpush.sendNotification(abonnement, JSON.stringify(message), { TTL: 86400, urgency: "high", timeout: 10000, vapidDetails: { subject: "mailto:info@korposolutions.com", publicKey: env("VAPID_PUBLIC_KEY"), privateKey: env("VAPID_PRIVATE_KEY") } });
  } catch (err: any) { throw Object.assign(new Error(`Web Push ${err?.statusCode || err?.message}`), { statut: err?.statusCode }); }
});

// Une page publique, pour y lire le logo et les couleurs d'une entreprise. Chaque adresse, redirections comprises, doit
// mener à Internet et non au réseau du serveur ; la lecture s'arrête à la taille permise.
async function lireWeb(adresse: string, sortes: RegExp, max: number) {
  const fin = AbortSignal.timeout(12000);
  let url: string | null = adresse;
  for (let saut = 0; saut < 5 && url; saut += 1) {
    const hote = new URL(url).hostname, ips: string[] = [];
    for (const type of ["A", "AAAA"]) {
      const r = await (await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hote)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal: fin })).json();
      ips.push(...(r.Answer || []).filter((x: any) => x.type === 1 || x.type === 28).map((x: any) => String(x.data)));
    }
    if (!ips.length || !ips.every(ipPublique)) return null;
    const res: Response = await fetch(url, { redirect: "manual", signal: fin, headers: { "User-Agent": "Mozilla/5.0 (compatible; KorpoCRM/1.0; lecture du logo)", "Accept-Language": "fr-CA,fr;q=0.9,en;q=0.5" } });
    if ([301, 302, 303, 307, 308].includes(res.status)) { await res.body?.cancel(); url = adressePublique(res.headers.get("location") || "", url); continue; }
    const type = res.headers.get("content-type") || "";
    if (!res.ok || !sortes.test(type) || !res.body) { await res.body?.cancel(); return null; }
    const morceaux: Uint8Array[] = []; let n = 0;
    for await (const m of res.body) { n += m.length; if (n > max) return null; morceaux.push(m); }
    const octets = new Uint8Array(n); let i = 0;
    for (const m of morceaux) { octets.set(m, i); i += m.length; }
    return { url, type, octets };
  }
  return null;
}

// Sans « Content-Length », on compte en lisant au lieu de tout avaler d'abord
async function lireCorps(req: Request, max: number) {
  if (!req.body) return "";
  const morceaux: Uint8Array[] = []; let n = 0;
  for await (const m of req.body) { n += m.length; if (n > max) return ""; morceaux.push(m); }
  return await new Blob(morceaux).text();
}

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
    maj: async (t: string, id: string, champs: any, si: any = {}) => ok(await filtrer(table(t).update(champs).eq(t === "reglages" ? "compagnie_id" : "id", id), si).select().maybeSingle()),
    inserer: async (t: string, ligne: any) => { if (t === "essais") { ok(await table(t).insert(ligne)); return ligne; } return ok(await table(t).insert(ligne).select().single()); },
    retirer: async (t: string, f: any) => { ok(await filtrer(table(t).delete(), f)); },
    prendre: async (cle: string, max: number, depuis: string) => ok(await sb.rpc("crm_essai_prendre", { p_cle: cle, p_max: max, p_depuis: depuis })) === true
  };

  let membre: string | null = null, membreId: string | null = null, sessionId: string | null = null;
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim(), horloge = req.headers.get("x-cron-secret") || "";
  if (jwt && jwt.split(".").length === 3) {
    const { data } = await sb.auth.getUser(jwt);
    membre = String(data?.user?.email || "").toLowerCase() || null;
    membreId = data?.user?.id || null;
    // La session en cours : un champ du jeton déjà vérifié par getUser, pas besoin d'un autre appel
    try { const p = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"); sessionId = String(JSON.parse(atob(p.padEnd(p.length + (4 - p.length % 4) % 4, "="))).session_id || "") || null; } catch (_e) { /* jeton sans ce champ */ }
  }

  // Le même secret d'horloge que le portail, gardé dans le Vault de la base
  const cron = horloge ? ok(await sb.rpc("korpo_verifier_secret_cron", { p: horloge })) === true : false;

  const url = new URL(req.url), canal = url.searchParams.get("canal");
  // Cinq photos réduites au plus dans une demande ; un avis de service est toujours petit
  const max = canal ? 500000 : 7500000;
  let corps: any = null, brut = "";
  if (Number(req.headers.get("content-length") || 0) <= max) { try { brut = await lireCorps(req, max); if (brut && !canal) corps = JSON.parse(brut); } catch (_e) { /* corps illisible */ } }
  const r = await traiter(corps, {
    db, courriel, membre, membreId, sessionId, site: SITE, cron, adresse: `${env("SUPABASE_URL")}/functions/v1/crm-client`,
    appareils: {
      verifier: async (userId: string, sid: string) => ok(await sb.rpc("crm_verifier_appareil", { p_user: userId, p_session: sid })) === true,
      liberer: async (userId: string) => { await sb.rpc("crm_liberer_appareils", { p_user: userId }); },
      // Un client à part : sinon la suite de la demande se ferait avec les droits de la personne. La clé du serveur passe sans case anti-robot.
      verifierMotDePasse: async (email: string, mdp: string) => { const { data, error } = await createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false } }).auth.signInWithPassword({ email, password: mdp }); return error ? null : data.user.id; },
    },
    // Retire une double vérification perdue (téléphone perdu) : une nouvelle s'enrôle tout de suite après
    mfa: {
      retirer: async (userId: string) => {
        const { data } = await sb.auth.admin.mfa.listFactors({ userId });
        for (const f of (data?.factors || []).filter((f: any) => f.factor_type === "totp")) await sb.auth.admin.mfa.deleteFactor({ id: f.id, userId });
      },
    },
    canal: canal ? { canal, methode: req.method, query: url.searchParams, entetes: (n: string) => req.headers.get(n), brut } : null,
    televerser: async (chemin: string, octets: Uint8Array) => { const { error } = await sb.storage.from("crm-photos").upload(chemin, octets, { contentType: "image/jpeg" }); if (error) throw error; },
    placePhotos: async (id: string) => ok(await sb.rpc("crm_photos_place", { p_compagnie: id })),
    stripe, telephonie, meta, intuit, gmail, outlook, pousser, registre, lireWeb, lireCourriel, piecesRecues, coffre: env("CRM_CHIFFRE") ? coffre(env("CRM_CHIFFRE")) : null,
    // Finir après avoir répondu : Stripe n'attend pas que QuickBooks ait fini
    plusTard: (travail: () => Promise<unknown>) => { (globalThis as any).EdgeRuntime.waitUntil(travail()); },
    creerCompte: async (email: string, password: string) => { const { error } = await sb.auth.admin.createUser({ email, password, email_confirm: true }); if (error?.code === "email_exists") return "existe"; if (error) throw error; return "cree"; },
    config: { expediteur: ADRESSE.toLowerCase(), outlook_app: env("MICROSOFT_CLIENT_ID"), stripe_essai: entreprisesEssai(env("STRIPE_SECRET_KEY"), env("STRIPE_ESSAI_COMPAGNIES")), inscriptions: env("CRM_INSCRIPTIONS") !== "non", meta_messages: env("META_MESSAGES") === "oui", verification: env("CRM_VERIFICATION") === "oui", depots_domaine: env("CRM_DEPOTS_DOMAINE").toLowerCase().replace(/\s/g, "").replace(/,/g, "."), conditions: env("CRM_CONDITIONS_URL") || `${SITE}/conditions.html`, meta_app: env("META_APP_ID"), meta_version: META, intuit_app: env("INTUIT_CLIENT_ID"), gmail_app: env("GOOGLE_CLIENT_ID"), vapid: env("VAPID_PUBLIC_KEY"), gmail_essai: env("GOOGLE_ESSAI_COMPAGNIES") ? env("GOOGLE_ESSAI_COMPAGNIES").split(",").map((x) => x.trim()).filter(Boolean) : null },
    secrets: { stripe: env("STRIPE_WEBHOOK_SECRETS").split(",").map((x) => x.trim()).filter(Boolean), meta: env("META_APP_SECRET"), meta_verif: env("META_VERIFY_TOKEN"), resend: env("CRM_RESEND_SECRET") },
    ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim(), agent: req.headers.get("user-agent") || "",
  });
  if (r.brut) return new Response(r.brut.texte, { status: r.brut.statut, headers: { "Content-Type": r.brut.type } });
  return new Response(JSON.stringify(r.corps), { status: r.statut, headers: { ...cors, "Content-Type": "application/json" } });
});
