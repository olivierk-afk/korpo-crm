// Vérification d'un entrepreneur, sans personne au milieu : le code part au courriel inscrit au registre public
// des licences de la RBQ, jamais à un courriel tapé par la personne qui demande.
// Tant que ce n'est pas fait, rien n'atteint un vrai client (voir « verifie »).
import { patron } from './commun.js';

const MINUTES = 30;
// Allumée par le serveur (CRM_VERIFICATION=oui). « offert » : les comptes que Korpo a ouverts elle-même.
const prouve = (x, c) => !x.deps.config?.verification || c?.abonnement === 'offert' || Boolean(c?.verifie_le);
// Sans licence RBQ : un abonnement payé par carte ouvre aussi les envois, avec une limite plus basse
export const verifie = (x, c) => prouve(x, c) || (c?.abonnement === 'actif' && Boolean(c?.stripe_abonnement));
// En essai et sans vérification : 50 envois au total, même quand la vérification est désactivée. Sinon : 200 par jour
export const plafond = (x, c) => (!prouve(x, c) || (c?.abonnement === 'essai' && !c.verifie_le) ? 50 : 200);
export const compterEnvoi = (x, c, refus = 'Limite de 200 envois par jour atteinte. Réessayez demain.') => (plafond(x, c) < 200
  // « total: » : ce compte-là ne s'efface pas avec le ménage de la nuit
  ? x.limiter(`total:envois:${c.id}`, 50, 24 * 3650, 'Limite de 50 envois atteinte avant la vérification de votre entreprise.')
  : x.limiter(`envoi:${c.id}`, 200, 24, refus));
export const AVANT = 'Vérifiez votre entreprise (Réglages → Entreprise) pour écrire à vos clients.';

export const numeroRbq = (t) => { const n = String(t || '').replace(/\D/g, ''); return n.length === 10 ? `${n.slice(0, 4)}-${n.slice(4, 8)}-${n.slice(8)}` : ''; };
const simple = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const masque = (c) => { const [a, b] = c.split('@'); return `${a.slice(0, 2)}${'•'.repeat(Math.max(a.length - 2, 3))}@${b}`; };
const six = (x) => String(parseInt(x.hasard(6), 16) % 1000000).padStart(6, '0');
const cle = (x, c, code) => x.sha256(`verification:${c.id}:${code}`);
const jour = (x, c) => x.limiter(`verif:${c.id}`, 5, 24, 'Plusieurs codes sont déjà partis aujourd’hui. Réessayez demain.');

export const ACTIONS_VERIFICATION = {
  verification_demander: async (x, corps) => {
    const { c, m } = await patron(x, corps.compagnie), licence = numeroRbq(corps.licence);
    x.exiger(x.deps.config?.verification && x.deps.registre, 'La vérification n’est pas encore offerte.', 503);
    x.exiger(!c.verifie_le, 'Votre entreprise est déjà vérifiée.', 409);
    x.exiger(licence, 'Inscrivez votre numéro de licence RBQ : il a 10 chiffres.');
    // Le même numéro de licence ne reçoit pas des codes à répétition, même avec plusieurs comptes
    await x.limiter(`rbq:${licence.replace(/\D/g, '')}`, 3, 24, 'Un code a déjà été envoyé pour cette licence. Regardez vos courriels.');
    await jour(x, c);
    let r;
    try { r = await x.deps.registre(licence); } catch (err) { console.error(err); x.exiger(false, 'Le registre de la RBQ ne répond pas. Réessayez dans quelques minutes.', 502); }
    x.exiger(r && simple(r.statut) === 'active', 'Aucune licence RBQ active ne porte ce numéro.', 404);
    x.exiger(!(await x.db.un('compagnies', { verifie_licence: licence })), 'Cette licence est déjà liée à un autre compte. Écrivez à info@korposolutions.com.', 409);
    const to = String(r.courriel || '').trim().toLowerCase();
    x.exiger(x.courrielValide(to), 'Le registre n’a pas de courriel pour cette licence. Ajoutez-en un à votre dossier à la RBQ, puis réessayez.', 422);
    const code = six(x);
    await x.db.inserer('inscriptions', { jeton_hache: await cle(x, c, code), donnees: { verification: true, compagnie_id: c.id, licence, nom: r.nom, noms: [r.nom, ...(r.autres || [])] }, cree_le: x.le });
    x.exiger(await x.essayer(() => x.poster({ de: 'Korpo CRM', to, subject: `Code de vérification : ${code}`, html: x.courrielHtml({ nom: 'Korpo CRM', couleur: '#242426', accent: '#ffd65a' },
      `Bonjour,\n\nQuelqu’un veut vérifier le compte « ${c.nom} » du Korpo CRM avec la licence RBQ ${licence} (${r.nom}). Demande faite par : ${m.courriel}.\n\nCode : ${code}\n\nIl fonctionne pendant ${MINUTES} minutes. Si vous ne connaissez pas cette personne, ne transmettez pas ce code et écrivez à info@korposolutions.com.`) })),
      'Le courriel n’a pas pu partir. Réessayez.', 502);
    return x.bien({ envoye: masque(to), nom: r.nom });
  },
  verification_confirmer: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), code = String(corps.code || '').replace(/\D/g, ''), FAUX = 'Ce code n’est pas bon ou n’est plus valide.';
    await x.limiter(`code:${c.id}`, 5, 1, 'Trop de mauvais codes. Réessayez dans une heure.');
    const i = code.length === 6 && (await x.db.un('inscriptions', { jeton_hache: await cle(x, c, code), utilise_le: null }));
    x.exiger(i && i.donnees?.verification && x.maintenant - new Date(i.cree_le) < MINUTES * 60000, FAUX, 404);
    const d = i.donnees;
    x.exiger(!(await x.db.un('compagnies', { verifie_licence: d.licence })), 'Cette licence est déjà liée à un autre compte.', 409);
    x.exiger(await x.db.maj('inscriptions', i.id, { utilise_le: x.le }, { utilise_le: null }), FAUX, 409);
    // Le nom affiché reste s'il figure au registre ; sinon il devient celui du registre
    const nom = d.noms.some((n) => simple(n) && simple(n) === simple(c.nom)) ? c.nom : d.nom;
    await x.db.maj('compagnies', c.id, { verifie_le: x.le, verifie_licence: d.licence, rbq: d.licence, nom });
    return x.bien({ verifie_le: x.le, nom, rbq: d.licence });
  },
};
