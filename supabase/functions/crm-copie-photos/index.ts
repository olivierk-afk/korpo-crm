// Copie de secours des photos, chaque nuit, chez Backblaze à Toronto. Appelée par l'horloge de la base.
// Une photo retirée du CRM est « cachée » dans la copie ; le réglage du seau la garde encore 30 jours.
import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";

const env = (n: string) => (Deno.env.get(n) || "").trim();
const dire = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });
const chemin = (cle: string) => cle.split("/").map(encodeURIComponent).join("/");
// Un nom avec « .. » écrirait dans le dossier d'une autre entreprise
const sur = (cle: string) => cle.split("/").every((s) => s !== "" && s !== "." && s !== "..");
const texte = (x: string) => x.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

Deno.serve(async (req: Request) => {
  const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const secret = req.headers.get("x-cron-secret") || "";
  const { data: permis } = secret ? await sb.rpc("korpo_verifier_secret_cron", { p: secret }) : { data: false };
  if (permis !== true) return dire({ ok: false }, 403);
  const region = env("B2_REGION") || "ca-east-006", seau = env("B2_SEAU") || "korpo-crm-photos-copie";
  if (!env("B2_KEY_ID") || !env("B2_APP_KEY")) return dire({ ok: false, erreur: "clé Backblaze absente" }, 503);
  const b2 = new AwsClient({ accessKeyId: env("B2_KEY_ID"), secretAccessKey: env("B2_APP_KEY"), service: "s3", region });
  const base = `https://s3.${region}.backblazeb2.com/${seau}`;
  try {
    const sources: string[] = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await sb.rpc("crm_photos_liste").range(de, de + 999);
      if (error) throw new Error(error.message);
      sources.push(...data.map((x: { nom: string }) => x.nom));
      if (data.length < 1000) break;
    }
    const copies: string[] = [];
    for (let suite = ""; ;) {
      const r = await b2.fetch(`${base}?list-type=2${suite ? `&continuation-token=${encodeURIComponent(suite)}` : ""}`);
      const xml = await r.text();
      if (!r.ok) throw new Error(`liste ${r.status} ${/<Code>([^<]*)</.exec(xml)?.[1] || ""} (identifiant de ${env("B2_KEY_ID").length} caractères, clé de ${env("B2_APP_KEY").length})`);
      copies.push(...[...xml.matchAll(/<Key>([^<]*)<\/Key>/g)].map((m) => texte(m[1])));
      suite = texte(/<NextContinuationToken>([^<]*)</.exec(xml)?.[1] || "");
      if (!suite) break;
    }
    const deja = new Set(copies), encore = new Set(sources);
    const nouvelles = sources.filter((n) => !deja.has(n)), retirees = copies.filter((n) => !encore.has(n));
    let copiees = 0, echecs = 0, cachees = 0;
    // Au hasard : une entreprise aux nombreuses photos (ou en échec) ne prend pas toujours les 200 places
    for (const n of nouvelles.filter(sur).map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).slice(0, 200).map((x) => x[1])) {
      const { data, error } = await sb.storage.from("crm-photos").download(n);
      if (error) { echecs++; continue; }
      const r = await b2.fetch(`${base}/${chemin(n)}`, { method: "PUT", body: await data.arrayBuffer(), headers: { "Content-Type": data.type || "application/octet-stream" } });
      r.ok ? copiees++ : echecs++;
      await r.body?.cancel();
    }
    // Si presque tout a disparu d'un coup, c'est un accident : on ne cache rien
    const suspect = retirees.length > 20 && retirees.length > copies.length / 2;
    if (!suspect) for (const n of retirees.filter(sur)) {
      const r = await b2.fetch(`${base}/${chemin(n)}`, { method: "DELETE" });
      r.ok ? cachees++ : echecs++;
      await r.body?.cancel();
    }
    const bilan = { ok: !echecs && !suspect, photos: sources.length, copiees, cachees, echecs, restantes: Math.max(0, nouvelles.length - 200), suspect };
    console.log(JSON.stringify(bilan));
    return dire(bilan);
  } catch (e) {
    console.error(String(e));
    return dire({ ok: false, erreur: String(e) }, 500);
  }
});
