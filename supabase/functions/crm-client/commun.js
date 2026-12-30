// Ce que les services branchés ont en commun : signatures, droits, rangement des connexions.
const octets = (t) => new TextEncoder().encode(t);
const hexa = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
export async function signer(cle, message, algo = 'SHA-256', forme = 'hexa') {
  const k = await crypto.subtle.importKey('raw', typeof cle === 'string' ? octets(cle) : cle, { name: 'HMAC', hash: algo }, false, ['sign']), s = await crypto.subtle.sign('HMAC', k, octets(message));
  return forme === 'hexa' ? hexa(s) : btoa(String.fromCharCode(...new Uint8Array(s)));
}
// Compare sans s'arrêter à la première différence
export const pareil = (a, b) => { const x = String(a || ''), y = String(b || ''); let d = x.length ^ y.length; for (let i = 0; i < y.length; i += 1) d |= x.charCodeAt(i) ^ y.charCodeAt(i); return d === 0 && y.length > 0; };

export const ESSAI_JOURS = 14;
// Peut-on encore écrire dans ce compte ? La base applique la même règle (crm_peut_ecrire)
export const abonne = (c, auj) => ['offert', 'actif', 'retard'].includes(c.abonnement || 'offert') || (c.abonnement === 'essai' && (c.essai_fin || '') >= auj);

// Le bureau seulement ; « patron » : un propriétaire de l'entreprise
// « vente » : l'action est aussi permise à un vendeur
export async function membreDe(x, id, vente = false) {
  const m = x.membre && id && (await x.db.un('membres', { compagnie_id: String(id), courriel: x.membre })), c = m && (await x.db.un('compagnies', { id: m.compagnie_id }));
  x.exiger(c && c.actif !== false && m.role !== 'equipe' && (vente || m.role !== 'vendeur'), 'Accès refusé.', 403);
  return { c, m };
}
export async function patron(x, id) { const r = await membreDe(x, id); x.exiger(r.m.role === 'proprietaire', 'Seul un propriétaire de l’entreprise peut faire ce choix.', 403); return r; }
export async function garderBranchement(x, compagnie_id, genre, champs) {
  const deja = await x.db.un('branchements', { compagnie_id, genre });
  return deja ? x.db.maj('branchements', deja.id, champs) : x.db.inserer('branchements', { compagnie_id, genre, donnees: {}, actif: false, ...champs });
}
// Une clé de test accepte de fausses cartes : elle ne sert qu'aux entreprises d'essai nommées dans le serveur.
// null : vraie clé, ouverte à toutes. Tout ce qui n'est pas clairement une vraie clé est traité comme un essai.
export const entreprisesEssai = (cle, liste) => (/^(sk|rk)_live_/.test(cle) ? null : String(liste || '').split(',').map((y) => y.trim()).filter(Boolean));
export const stripePour = (x, compagnie_id) => { const essai = x.deps.config?.stripe_essai; return x.deps.stripe && (!essai || essai.includes(String(compagnie_id))) ? x.deps.stripe : null; };
// Les jetons Meta sont chiffrés au repos. Les anciens, en clair, n'ont pas de point : ils se lisent tels quels
export const cacher = async (x, j) => (x.deps.coffre ? x.deps.coffre.fermer(j) : j);
export const devoiler = async (x, j) => (x.deps.coffre && String(j || '').includes('.') ? x.deps.coffre.ouvrir(j) : j);
