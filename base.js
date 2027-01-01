// Accès aux données. La clé est la clé publique : l'isolation vient des règles de la base.
export const URL_BASE = 'https://omdpayumodhxqgnwltpx.supabase.co';
export const CLE = 'sb_publishable_9TEJ-OAs37EqNIJAdF5o9w_aavDGy8V';
// Case anti-robot (Cloudflare Turnstile) : cette clé est publique ; la clé secrète n'est que dans Supabase
const CLE_CAPTCHA = '0x4AAAAAAHMpHyZbcyr9eqIg';
const PAGE = 1000; // la base ne renvoie jamais plus de 1000 lignes à la fois

// Un vendeur passe par des fonctions de la base : ses lignes de soumission arrivent sans aucun coût
let vendeur = false;
const VENTES = ['soumissions', 'articles'];
export function baseSupabase() {
  const sb = window.supabase.createClient(URL_BASE, CLE, { auth: { storageKey: 'crm-korpo-ca' } });
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const table = (t) => sb.from(`crm_${t}`);
  const dossier = sb.storage.from('crm-photos');
  return {
    // ---------- Compte ----------
    session: async () => ok(await sb.auth.getSession()).session,
    connecter: async (email, password, captchaToken) => { ok(await sb.auth.signInWithPassword({ email, password, options: { captchaToken } })); },
    // Le jeton ne sert qu'une fois : recommencer() en demande un autre après chaque essai
    captcha: (ou) => {
      let jeton = '', id = null;
      const poser = () => { id = window.turnstile.render(ou, { sitekey: CLE_CAPTCHA, language: 'fr', size: 'flexible', appearance: 'interaction-only', callback: (t) => { jeton = t; }, 'expired-callback': () => { jeton = ''; }, 'error-callback': () => { jeton = ''; }, 'before-interactive-callback': () => ou.classList.add('visible'), 'after-interactive-callback': () => ou.classList.remove('visible') }); };
      if (window.turnstile) poser();
      else document.head.append(Object.assign(document.createElement('script'), { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', async: true, onload: poser }));
      return { jeton: () => jeton, recommencer: () => { jeton = ''; if (id !== null) window.turnstile.reset(id); } };
    },
    deconnecter: async () => { await sb.auth.signOut(); },
    motDePasseOublie: async (email, captchaToken) => { ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname, captchaToken })); },
    changerMotDePasse: async (password) => { ok(await sb.auth.updateUser({ password })); },
    surRecuperation: (quoi) => { sb.auth.onAuthStateChange((evenement) => { if (evenement === 'PASSWORD_RECOVERY') setTimeout(quoi, 0); }); },
    // ---------- Double vérification (propriétaires) : gérée par Supabase, rien ne transite par le serveur ----------
    aal: async () => ok(await sb.auth.mfa.getAuthenticatorAssuranceLevel()),
    mfaFactors: async () => ok(await sb.auth.mfa.listFactors()),
    mfaEnroler: async () => ok(await sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'Korpo CRM' })),
    mfaInscrire: async (factorId, code) => ok(await sb.auth.mfa.challengeAndVerify({ factorId, code })),
    mfaChallenge: async (factorId) => ok(await sb.auth.mfa.challenge({ factorId })),
    mfaVerifier: async (factorId, challengeId, code) => ok(await sb.auth.mfa.verify({ factorId, challengeId, code })),
    // La direction Korpo voit toutes les entreprises : on ne prend que celles dont le compte est membre.
    compagnies: async () => {
      const ids = ok(await sb.rpc('crm_mes_compagnies')) || [];
      return ids.length ? ok(await table('compagnies').select('*').in('id', ids).order('cree_le')) : [];
    },
    profil: async (id, courriel) => {
      const m = ok(await table('membres').select('*').eq('compagnie_id', id).eq('courriel', courriel.toLowerCase()).maybeSingle());
      vendeur = m?.role === 'vendeur';
      return { nom: m?.nom || courriel, courriel: courriel.toLowerCase(), role: m?.role || 'membre' };
    },
    garderCompagnie: async (id, champs) => ok(await table('compagnies').update(champs).eq('id', id).select().single()),

    // ---------- Tables ----------
    // filtre : { champ, depuis } ou { egal: [champ, valeur] }
    lire: async (t, compagnie, filtre = {}) => {
      if (vendeur && VENTES.includes(t)) return ok(await sb.rpc('crm_ventes_lire', { compagnie, quoi: t }));
      const tout = [];
      for (let de = 0; ; de += PAGE) {
        let q = table(t).select('*').eq('compagnie_id', compagnie).order('id').range(de, de + PAGE - 1);
        if (filtre.champ) q = q.gte(filtre.champ, filtre.depuis);
        if (filtre.egal) q = q.eq(...filtre.egal);
        const lus = ok(await q);
        tout.push(...lus);
        if (lus.length < PAGE) return tout;
      }
    },
    garder: async (t, { id, ...champs }) => (vendeur && t === 'soumissions' ? ok(await sb.rpc('crm_ventes_garder', { compagnie: champs.compagnie_id, soumission: null, champs, lu: null })) : ok(await (id ? table(t).update(champs).eq('id', id).select().single() : table(t).insert(champs).select().single()))),
    // Numéro choisi par l'appareil : renvoyée après une coupure, la même ligne n'est jamais doublée
    inserer: async (t, ligne) => { const { data, error } = await table(t).insert(ligne).select().single(); if (error?.code === '23505' && /_pkey/.test(error.message)) return null; if (error) throw error; return data; },
    // Une liste entière : ce qui est déjà arrivé avant une coupure est laissé tel quel
    insererTous: async (t, lignes) => { ok(await table(t).upsert(lignes, { onConflict: 'id', ignoreDuplicates: true })); },
    retirerTous: async (t, ids) => { ok(await table(t).delete().in('id', ids)); },
    garderTous: async (t, ids, champs) => ok(await table(t).update(champs).in('id', ids).select()),
    retirer: async (t, id) => { if (vendeur && t === 'soumissions') { if (!ok(await sb.rpc('crm_ventes_retirer', { soumission: id }))) throw new Error('Rien n’a été supprimé'); return; } if (!ok(await table(t).delete().eq('id', id).select('id')).length) throw new Error('Rien n’a été supprimé'); },
    // Vrai seulement si la ligne n'a pas changé depuis sa lecture
    modifierSi: async (t, id, champs, lu) => (vendeur && t === 'soumissions' ? ok(await sb.rpc('crm_ventes_garder', { compagnie: null, soumission: id, champs, lu })) : ok(await table(t).update(champs).eq('id', id).eq('maj_le', lu).select('id')).length === 1),

    etapes: async (id) => ok(await table('etapes').select('*').eq('compagnie_id', id)),
    garderEtape: async (x) => { ok(await table('etapes').upsert(x)); },
    retirerEtape: async (id, etape) => { ok(await table('etapes').delete().eq('compagnie_id', id).eq('etape', etape)); },
    // L'équipe de chantier n'a pas droit aux réglages : elle reçoit seulement les services et les congés
    reglages: async (id) => ok(await table('reglages').select('*').eq('compagnie_id', id).maybeSingle()) || ok(await sb.rpc('crm_reglages_equipe', { compagnie: id })),
    garderReglages: async (r) => { ok(await table('reglages').upsert(r)); },
    preferences: async (id, courriel) => ok(await table('preferences').select('*').eq('compagnie_id', id).eq('courriel', courriel).maybeSingle()),
    garderPreferences: async (p) => ok(await table('preferences').upsert(p).select().single()),
    enregistrerArticle: async (a) => ok(await table('articles').upsert(a, { onConflict: 'compagnie_id,nom' }).select().single()),

    // ---------- Photos : dossier privé, liens valables une heure ----------
    televerser: async (chemin, blob) => {
      const envoi = await dossier.upload(chemin, blob, { contentType: 'image/jpeg' });
      if (envoi.error && (await sb.rpc('crm_photos_place', { p_compagnie: chemin.split('/')[0] })).data === false) throw new Error('Votre espace photos est plein (15 Go). Retirez d’anciennes photos pour en ajouter.');
      ok(envoi);
    },
    lienFichier: async (chemin) => ok(await dossier.createSignedUrl(chemin, 3600)).signedUrl,
    retirerFichier: async (chemin) => { ok(await dossier.remove([chemin])); },


    // ---------- Soumissions, extras et factures envoyés au client : tout passe par le serveur ----------
    appelClient: (corps) => appeler(sb, 'crm-client', corps),

    // ---------- Services publics gratuits, sans clé ----------
    chercherAdresse,
    // Prévisions officielles d'Environnement et Changement climatique Canada, station la plus proche
    meteo: async (lat, lng) => {
      const d = 0.6, r = await fetch(`https://api.weather.gc.ca/collections/citypageweather-realtime/items?f=json&lang=fr&limit=20&bbox=${[lng - d, lat - d, lng + d, lat + d].map((x) => x.toFixed(3)).join()}`);
      const villes = ((await r.json()).features || []).filter((f) => f.properties?.forecastGroup?.forecasts?.length);
      const proche = villes.sort((a, b) => Math.hypot(a.geometry.coordinates[0] - lng, a.geometry.coordinates[1] - lat) - Math.hypot(b.geometry.coordinates[0] - lng, b.geometry.coordinates[1] - lat))[0];
      return proche ? { ville: proche.properties.name?.fr || '', periodes: proche.properties.forecastGroup.forecasts } : null;
    }
  };
}

// Appelle une fonction du serveur ; son message d'erreur est rendu tel quel
async function appeler(sb, nom, corps) {
  const { data, error } = await sb.functions.invoke(nom, { body: corps });
  if (!error) return data;
  let erreur = `La fonction « ${nom} » ne répond pas.`;
  try { erreur = (await error.context.json()).erreur || erreur; } catch { /* réponse illisible */ }
  return { ok: false, erreur };
}

// Adresses du Québec : seul le texte tapé est envoyé
export async function chercherAdresse(q) {
  const r = await fetch(`https://geoegl.msp.gouv.qc.ca/apis/icherche/geocode?${new URLSearchParams({ q, type: 'adresses', limit: 5, geometry: 1 })}`);
  return ((await r.json()).features || []).filter((f) => f.geometry?.coordinates).map((f) => ({ nom: f.properties.nom, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
}
