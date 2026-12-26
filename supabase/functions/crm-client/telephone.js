// Les alertes sur le téléphone ou l'ordinateur, même quand le CRM est fermé (Web Push).
// Chaque personne les active sur son propre appareil (table crm_appareils, fermée à tous sauf au serveur).
// Le message est chiffré pour l'appareil : Apple, Google ou Mozilla le livre sans pouvoir le lire.
import { membreDe } from './commun.js';

// Les seuls services de livraison des navigateurs : le serveur n'appelle jamais une autre adresse
const LIVREURS = /^(fcm\.googleapis\.com|jmt17\.google\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)$/;
const ARGENT = ['chantier', 'facture', 'virement', ''];
const MAX = 10; // appareils par personne
const offert = (x) => Boolean(x.deps.pousser && x.deps.config?.vapid);
export const etatTelephone = (x) => ({ offert: offert(x), cle: offert(x) ? x.deps.config.vapid : '' });

function abonnementRecu(x, a) {
  let u = null;
  try { u = new URL(String(a?.endpoint || '')); } catch { /* illisible */ }
  const p = String(a?.keys?.p256dh || ''), s = String(a?.keys?.auth || '');
  x.exiger(u && u.protocol === 'https:' && !u.port && !u.username && LIVREURS.test(u.hostname) && u.href.length < 1000 && /^[\w-]{80,100}=*$/.test(p) && /^[\w-]{16,40}=*$/.test(s), 'Cet appareil ne peut pas recevoir d’alertes.');
  return { endpoint: u.href, cles: { p256dh: p, auth: s } };
}
async function pousser(x, a, message) {
  try { await x.deps.pousser({ endpoint: a.endpoint, keys: a.cles }, message); return true; } catch (err) {
    // L'appareil a retiré la permission ou n'existe plus
    if ([404, 410].includes(err.statut)) await x.db.retirer('appareils', { id: a.id }); else console.error('Alerte', err.statut, err.message);
    return false;
  }
}
const court = (t, max) => { const p = String(t || '').replace(/\s+/g, ' ').trim(); return p.length > max ? `${p.slice(0, max - 1).trim()}…` : p; };

// À toute l'entreprise, selon l'accès de chacun : l'équipe de chantier n'en reçoit pas, et un vendeur ne voit pas les paiements
export async function alerterTelephones(x, c, genre, titre, texte, chemin) {
  if (!offert(x)) return;
  const appareils = await x.db.tous('appareils', { compagnie_id: c.id });
  if (!appareils.length) return;
  const roles = new Map((await x.db.tous('membres', { compagnie_id: c.id })).map((m) => [m.courriel, m.role]));
  const vus = appareils.filter((a) => { const r = roles.get(a.courriel); return r && r !== 'equipe' && (r !== 'vendeur' || !ARGENT.includes(genre || '')); });
  await Promise.all(vus.map((a) => pousser(x, a, { titre: court(titre, 90), texte: court(texte, 180), chemin, compagnie: c.id })));
}

export const ACTIONS_TELEPHONE = {
  telephone_ajouter: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie, true), { db } = x;
    x.exiger(offert(x), 'Les alertes sur le téléphone ne sont pas encore offertes.');
    const recu = abonnementRecu(x, corps.abonnement), memes = await db.tous('appareils', { endpoint: recu.endpoint });
    // Un appareil n'appartient qu'à la dernière personne qui s'y est connectée
    for (const a of memes) if (a.courriel !== x.membre) await db.retirer('appareils', { id: a.id });
    const deja = memes.find((a) => a.courriel === x.membre && a.compagnie_id === c.id);
    if (deja) { await db.maj('appareils', deja.id, { cles: recu.cles }); return x.bien(); }
    const siens = (await db.tous('appareils', { compagnie_id: c.id, courriel: x.membre })).sort((a, b) => (a.cree_le < b.cree_le ? -1 : 1));
    for (const a of siens.slice(0, Math.max(0, siens.length - MAX + 1))) await db.retirer('appareils', { id: a.id });
    try { await db.inserer('appareils', { compagnie_id: c.id, courriel: x.membre, ...recu, cree_le: x.le }); } catch (err) { if (err?.code !== '23505') throw err; }
    return x.bien();
  },
  telephone_retirer: async (x, corps) => {
    x.exiger(x.membre, 'Accès refusé.', 403);
    await x.db.retirer('appareils', { courriel: x.membre, endpoint: String(corps.endpoint || '') });
    return x.bien();
  },
  telephone_essai: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie, true), a = offert(x) && (await x.db.un('appareils', { compagnie_id: c.id, courriel: x.membre, endpoint: String(corps.endpoint || '') }));
    x.exiger(a, 'Cet appareil n’est pas activé. Activez les alertes de nouveau.', 404);
    await x.limiter(`alerte-essai:${x.membre}`, 10, 1, 'Trop d’essais. Réessayez dans une heure.');
    x.exiger(await pousser(x, a, { titre: 'Les alertes fonctionnent', texte: `${c.nom} : vous serez averti ici quand un client signe, paie ou écrit.`, chemin: '/', compagnie: c.id }), 'L’alerte n’est pas partie. Désactivez les alertes, puis activez-les de nouveau.', 502);
    return x.bien();
  }
};
