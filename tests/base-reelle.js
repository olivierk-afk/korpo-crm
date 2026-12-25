// La même base que « base.js », mais sur un PostgreSQL temporaire dans le navigateur, avec les vrais fichiers SQL.
// Les fichiers sont copiés dans tests/_sql (1 à 6, jamais publiés). Rien ne touche la vraie base ; aucun courriel ne part.
import { traiter } from '../supabase/functions/crm-client/coeur.js';
import { baseEssai } from './base-essai.js';
const { PGlite } = await import('https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.2.17/dist/index.js');
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create schema storage;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt', true), ''), '{}')::jsonb $$;
  create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$; create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  create function public.korpo_is_admin() returns boolean language sql stable as $$ select false $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner_id text default auth.uid()::text); alter table storage.objects enable row level security;
  create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n, '/'))[1:array_length(string_to_array(n, '/'), 1) - 1] $$;
  grant usage on schema auth, storage, public to anon, authenticated, service_role; grant all on storage.objects to authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;`);
for (const n of [1, 2, 3, 4, 5, 6]) await db.exec(await (await fetch(`_sql/${n}.sql`)).text());
const colonnes = {};
for (const x of (await db.query("select table_name t, column_name c from information_schema.columns where table_schema = 'public' and table_name like 'crm\\_%'")).rows) (colonnes[x.t.slice(4)] ??= new Set()).add(x.c);

// Une seule connexion : chacun son tour, avec son rôle
let file = Promise.resolve();
export const journal = [];
const comme = (qui, q, p = []) => { const t = file.then(async () => {
  const jwt = JSON.stringify(qui === 'serveur' ? { role: 'service_role' } : { role: 'authenticated', email: qui, sub: '00000000-0000-0000-0000-000000000001' });
  await db.exec(`select set_config('request.jwt', '${jwt}', false); set role ${qui === 'serveur' ? 'service_role' : 'authenticated'};`);
  try { return (await db.query(q, p)).rows; } catch (e) { const x = Object.assign(new Error(e.message), { code: e.code }); journal.push(`${qui} | ${e.code} ${e.message} | ${q.slice(0, 160)} | ${JSON.stringify(p).slice(0, 300)}`); throw x; } finally { await db.exec("reset role; select set_config('request.jwt', '', false);"); }
}); file = t.catch(() => {}); return t; };
const refus = (code, m) => Object.assign(new Error(m), { code }), table = (t) => { if (!colonnes[t]) throw refus('PGRST205', `table inconnue : ${t}`); return `public.crm_${t}`; };
// PostgREST refuse une colonne inconnue ; « undefined » disparaît dans le JSON
const cols = (t, x) => { const l = Object.keys(JSON.parse(JSON.stringify(x))), i = l.find((c) => !colonnes[t]?.has(c)); if (i) { journal.push(`colonne inconnue : ${t}.${i}`); throw refus('PGRST204', `colonne inconnue : ${t}.${i}`); } return l.map((c) => `"${c}"`); };
const inserer = async (qui, t, x, conflit = '') => { const T = table(t), c = cols(t, x).join(); return (await comme(qui, `insert into ${T} as z (${c}) select ${c} from jsonb_populate_record(null::${T}, $1::jsonb) ${conflit} returning to_jsonb(z) l`, [JSON.stringify(x)])).map((y) => y.l)[0]; };
const ou = (f, p) => Object.entries(f).map(([c, v]) => { if (v === null) return `z."${c}" is null`; p.push(Array.isArray(v) ? v.map(String) : String(v)); return Array.isArray(v) ? `z."${c}"::text = any($${p.length})` : `z."${c}" = $${p.length}`; }).join(' and ') || 'true';
const maj = async (qui, t, x, f) => { const T = table(t), c = cols(t, x), p = [JSON.stringify(x)]; return (await comme(qui, `update ${T} z set (${c.join()}) = (select ${c.map((y) => `r.${y}`).join()} from jsonb_populate_record(null::${T}, $1::jsonb) r) where ${ou(f, p)} returning to_jsonb(z) l`, p)).map((y) => y.l); };
const lire = async (qui, t, f = {}, plus = '') => { const p = []; return (await comme(qui, `select to_jsonb(z) l from ${table(t)} z where ${ou(f, p)} ${plus}`, p)).map((y) => y.l); };
const effacer = async (qui, t, f) => { const p = []; return comme(qui, `delete from ${table(t)} z where ${ou(f, p)} returning 1`, p); };
const CLES = { reglages: 'compagnie_id', preferences: 'compagnie_id, courriel', etapes: 'compagnie_id, etape' };
const upsert = (qui, t, x, cle = CLES[t]) => inserer(qui, t, x, `on conflict (${cle}) do update set ${cols(t, x).map((c) => `${c} = excluded.${c}`).join()}`);

// Une entreprise remplie avec les données de la démonstration, aux identifiants de la vraie base
const uuid = () => crypto.randomUUID(), LIENS = { equipe_id: 'equipes', employe_id: 'employes', lead_id: 'leads', soumission_id: 'soumissions', chantier_id: 'chantiers', facture_id: 'factures', st_id: 'equipes' };
const ORDRE = ['equipes', 'employes', 'taux', 'leads', 'articles', 'soumissions', 'chantiers', 'affectations', 'budgets', 'extras', 'depenses', 'heures', 'factures', 'paiements', 'suivis'];
export async function baseReelle(genre) {
  const modele = baseEssai(genre), T = modele.etat.tables, c = uuid(), n = c.slice(0, 8), adresse = (m) => m && m.replace('@exemple.test', `.${n}@exemple.test`), ids = {}, fautes = [];
  const de = (t, i) => (i == null ? null : ((ids[t] ??= {})[i] ??= uuid()));
  const moi = adresse(genre === 'equipe' ? 'samuel@exemple.test' : 'a@exemple.test'), { id: _i, ...fiche } = modele.etat.compagnie, sup = (t, x) => inserer('serveur', t, x);
  await sup('compagnies', { ...fiche, id: c, nom: `Essai ${n}` });
  for (const m of T.membres) await sup('membres', { compagnie_id: c, courriel: adresse(m.courriel), nom: m.nom, role: m.role, objectif: m.objectif || 0 });
  await sup('reglages', { ...modele.etat.reglages, compagnie_id: c });
  for (const t of ORDRE) for (const x of T[t]) {
    const l = { ...x, id: de(t, x.id), compagnie_id: c };
    for (const [k, v] of Object.entries(LIENS)) if (k in l) l[k] = de(v, l[k]);
    if (t === 'suivis') l.cible = de({ soumission: 'soumissions', extra: 'extras', facture: 'factures' }[x.genre], x.cible);
    if (t === 'equipes') delete l.gens; // raccourci de la démonstration
    if (l.courriel) l.courriel = adresse(l.courriel);
    if (t === 'depenses') l.par = adresse(l.par);
    try { await sup(t, l); } catch (e) { if (fautes.length < 6) fautes.push(`${t} : ${e.message}`); }
  }
  journal.length = 0;
  const etat = { connecte: true, courriels: [], fichiers: new Map(), fautes, moi, compagnie: c, tables: Object.fromEntries(ORDRE.map((t) => [t, T[t].map((x) => ({ ...x, id: ids[t]?.[x.id] }))])) };
  const sdb = { un: async (t, f) => { try { return (await lire('serveur', t, f, 'limit 1'))[0] || null; } catch (e) { if (e.code === '22P02') return null; throw e; } }, tous: (t, f) => lire('serveur', t, f, `order by ${t === 'reglages' ? 'compagnie_id' : 'id'}`), maj: async (t, i, x, si = {}) => (await maj('serveur', t, x, { id: i, ...si }))[0] || null, inserer: (t, x) => inserer('serveur', t, x), retirer: (t, f) => effacer('serveur', t, f), compter: async (cle, depuis) => (await comme('serveur', 'select count(*)::int n from public.crm_essais where cle = $1 and le >= $2', [cle, depuis]))[0].n };
  const base = {
    session: async () => (etat.connecte ? { user: { email: moi } } : null), connecter: async () => { etat.connecte = true; }, deconnecter: async () => { etat.connecte = false; }, motDePasseOublie: async () => {}, changerMotDePasse: async () => {}, surRecuperation: () => {},
    compagnies: async () => { const l = (await comme(moi, 'select public.crm_mes_compagnies() i')).map((x) => x.i); return lire(moi, 'compagnies', { id: l }, 'order by cree_le'); },
    profil: async (id, courriel) => { const [m] = await lire(moi, 'membres', { compagnie_id: id, courriel }); return { nom: m?.nom || courriel, courriel, role: m?.role || 'membre' }; },
    garderCompagnie: async (id, x) => { const l = await maj(moi, 'compagnies', x, { id }); if (l.length !== 1) throw refus('PGRST116', 'aucune ligne'); return l[0]; },
    lire: async (t, id, f = {}) => { const p = [id]; let q = `select to_jsonb(z) l from ${table(t)} z where z.compagnie_id = $1`; if (f.champ) { p.push(f.depuis); q += ` and z."${f.champ}" >= $2`; } if (f.egal) { p.push(f.egal[1]); q += ` and z."${f.egal[0]}" = $${p.length}`; } return (await comme(moi, `${q} order by z.id`, p)).map((x) => x.l); },
    garder: async (t, { id, ...x }) => { const l = id ? (await maj(moi, t, x, { id })) : [await inserer(moi, t, x)]; if (l.length !== 1) { journal.push(`rien modifié : ${t}`); throw refus('PGRST116', 'aucune ligne'); } return l[0]; },
    inserer: async (t, x) => { try { return await inserer(moi, t, x); } catch (e) { if (e.code === '23505' && /_pkey/.test(e.message)) return null; throw e; } },
    insererTous: async (t, l) => { const T = table(t), c = cols(t, l[0]).join(); await comme(moi, `insert into ${T} as z (${c}) select ${c} from jsonb_populate_recordset(null::${T}, $1::jsonb) on conflict (id) do nothing`, [JSON.stringify(l)]); }, retirerTous: async (t, ids) => { await effacer(moi, t, { id: ids }); },
    garderTous: (t, l, x) => maj(moi, t, x, { id: l }), retirer: async (t, id) => { if (!(await effacer(moi, t, { id })).length) { journal.push(`rien supprimé : ${t}`); throw new Error('Rien n’a été supprimé'); } },
    modifierSi: async (t, id, x, lu) => (await maj(moi, t, x, { id, maj_le: lu })).length === 1,
    etapes: (id) => lire(moi, 'etapes', { compagnie_id: id }), garderEtape: async (x) => { await upsert(moi, 'etapes', x); }, retirerEtape: async (id, etape) => { await effacer(moi, 'etapes', { compagnie_id: id, etape }); },
    reglages: async (id) => (await lire(moi, 'reglages', { compagnie_id: id }))[0] || (await comme(moi, 'select public.crm_reglages_equipe($1) r', [id]))[0]?.r, garderReglages: async (r) => { await upsert(moi, 'reglages', r); },
    preferences: async (id, courriel) => (await lire(moi, 'preferences', { compagnie_id: id, courriel }))[0] || null, garderPreferences: (p) => upsert(moi, 'preferences', p),
    enregistrerArticle: (a) => upsert(moi, 'articles', a, 'compagnie_id, nom'),
    televerser: async (chemin, blob) => { await comme(moi, "insert into storage.objects (bucket_id, name) values ('crm-photos', $1)", [chemin]); etat.fichiers.set(chemin, blob); }, lienFichier: async (chemin) => (etat.fichiers.has(chemin) ? URL.createObjectURL(etat.fichiers.get(chemin)) : ''), retirerFichier: async (chemin) => { etat.fichiers.delete(chemin); },
    // Sans Stripe, Meta, QuickBooks ni ligne : exactement comme le vrai serveur aujourd'hui
    appelClient: async (corps) => { const r = await traiter(JSON.parse(JSON.stringify(corps)), { db: sdb, courriel: async (m) => { etat.courriels.push(m); return true; }, membre: etat.connecte ? moi : null, site: new URL('..', location.href).href.replace(/\/$/, ''), cron: false, ip: '0.0.0.0', agent: 'essai', config: {}, secrets: {}, creerCompte: async () => 'cree', televerser: async () => {} }); return JSON.parse(JSON.stringify(r.corps)); },
    chercherAdresse: async (q) => [{ nom: `${q} (essai)`, lat: 45.52, lng: -73.45 }], meteo: async () => null
  };
  return { base, etat };
}
