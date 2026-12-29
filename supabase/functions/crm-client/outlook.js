// Outlook et Hotmail : envoyer de l'adresse de la personne, et ramener dans le CRM les courriels de ses clients.
// La boîte est partagée avec Gmail (table crm_boites, colonne fournisseur) : une seule adresse reliée par personne.
// Rien n'est modifié dans la boîte, et seuls les messages d'une personne qui a une fiche client sont gardés.
// https://learn.microsoft.com/en-us/graph/api/user-sendmail
import { abonne, membreDe, pareil } from './commun.js';
import { cocherStop, MOT_STOP } from './courriels.js';

const DROITS = 'openid email profile offline_access https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Mail.Read';
export const outlookOffert = (x) => Boolean(x.deps.outlook && x.deps.coffre);
const boiteDe = (x, compagnie_id, courriel) => x.db.un('boites', { compagnie_id, courriel });
const bientot = (s) => new Date(Date.now() + Number(s || 3600) * 1000).toISOString();
class ARelier extends Error {}

async function acces(x, b, neuf) {
  const { outlook, coffre } = x.deps, garde = !neuf && b.acces && new Date(b.acces_fin) - Date.now() > 12e4 && (await coffre.ouvrir(b.acces).catch(() => ''));
  if (garde) return garde;
  const jeton = await coffre.ouvrir(b.jeton).catch(() => { throw new ARelier(); });
  const r = await outlook('jeton', { grant_type: 'refresh_token', refresh_token: jeton }).catch((err) => { throw err.code === 'invalid_grant' ? new ARelier() : err; });
  // Microsoft remplace le jeton à chaque renouvellement : on garde le nouveau
  Object.assign(b, await x.db.maj('boites', b.id, { acces: await coffre.fermer(r.access_token), acces_fin: bientot(r.expires_in), ...(r.refresh_token ? { jeton: await coffre.fermer(r.refresh_token) } : {}) }));
  return r.access_token;
}
async function appel(x, b, quoi, corps) {
  try { return await x.deps.outlook(quoi, corps, await acces(x, b)); } catch (err) {
    if (err.statut !== 401) throw err;
    return x.deps.outlook(quoi, corps, await acces(x, b, true));
  }
}
const couper = (x, b) => x.db.maj('boites', b.id, { actif: false, acces: '', acces_fin: null, jeton: '' });
const perdu = (err) => err instanceof ARelier || err.statut === 401 || err.statut === 403;

// Mêmes réponses qu'avec Gmail : « gmail » si c'est parti de sa boîte, « perdu » s'il faut relier de nouveau, « panne » sinon
export async function envoyerOutlook(x, b, mime) {
  try { await appel(x, b, 'envoyer', { mime }); return 'gmail'; } catch (err) {
    console.error('Outlook', err.statut, err.code, err.message);
    if (!perdu(err)) return 'panne';
    await couper(x, b);
    return 'perdu';
  }
}

// Les nouveaux messages depuis la dernière fois, du plus vieux au plus récent
async function relever(x, b) {
  const c = await x.db.un('compagnies', { id: b.compagnie_id }), membre = await x.db.un('membres', { compagnie_id: b.compagnie_id, courriel: b.courriel });
  if (!c || c.actif === false || !abonne(c, x.auj) || !membre || membre.role === 'equipe') return 0;
  let messages;
  try { messages = (await appel(x, b, 'lire', { depuis: b.lu_le || x.le }))?.value || []; } catch (err) {
    console.error('Outlook', err.statut, err.code, err.message);
    if (perdu(err)) await couper(x, b);
    return 0;
  }
  if (!messages.length) return 0;
  const leads = await x.db.tous('leads', { compagnie_id: c.id });
  let n = 0, jusqua = b.lu_le;
  for (const m of messages) {
    jusqua = m.receivedDateTime || jusqua;
    const de = String(m.from?.emailAddress?.address || '').trim().toLowerCase(), fiches = de && de !== b.adresse ? leads.filter((y) => String(y.courriel || '').trim().toLowerCase() === de) : [], l = fiches[0];
    const ref = `ol:${m.id}`;
    if (!de || de === b.adresse || de === x.deps.config?.expediteur || (!l && !b.tout) || (await x.db.un('courriels', { compagnie_id: c.id, ref }))) continue;
    const objet = x.ligne(m.subject, 200) || '(sans objet)', texte = String(m.body?.content || '').replace(/\r/g, '').slice(0, 8000), qui = l?.entreprise || l?.contact || x.ligne(m.from?.emailAddress?.name, 120) || de;
    await x.db.inserer('courriels', { html: '', pieces: [], compagnie_id: c.id, lead_id: l?.id || null, sens: 'recu', de, a: b.adresse, cc: (m.ccRecipients || []).map((y) => y.emailAddress?.address).filter(Boolean).join(', ').slice(0, 500), objet, texte: m.hasAttachments ? `${texte}\n\n(Pièce jointe : ouvrez ce courriel dans Outlook.)` : texte, lu: false, archive: false, ref, par: '', cree_le: x.le });
    if (l) await x.modifier('leads', l.id, (y) => ({ historique: [...(y.historique || []), { le: x.le, par: qui, type: 'courriel', texte: `Courriel reçu : ${objet}\n${texte.slice(0, 600)}` }] }));
    if (l && MOT_STOP.test(texte.split('\n').find((y) => y.trim()) || '')) await cocherStop(x, fiches, qui);
    // Il est déjà dans leur boîte : seulement l'alerte
    await x.surTelephones(c, null, `Courriel de ${qui} : ${objet}`, texte.slice(0, 300), '#/courriels');
    n += 1;
  }
  if (jusqua !== b.lu_le) await x.db.maj('boites', b.id, { lu_le: jusqua });
  return n;
}

export const ACTIONS_OUTLOOK = {
  outlook_relier: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie, true), { db } = x;
    x.exiger(outlookOffert(x), 'La connexion à Outlook n’est pas encore offerte.');
    const etat = `ms-${x.hasard(24)}`, b = await boiteDe(x, c.id, x.membre), champs = { etat, etat_le: x.le };
    if (b) await db.maj('boites', b.id, champs); else await db.inserer('boites', { compagnie_id: c.id, courriel: x.membre, adresse: '', jeton: '', acces: '', acces_fin: null, actif: false, ...champs });
    return x.bien({ url: `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${new URLSearchParams({ client_id: x.deps.config.outlook_app, response_type: 'code', response_mode: 'query', scope: DROITS, redirect_uri: `${x.site}/`, prompt: 'select_account', state: etat })}` });
  },
  outlook_finir: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie, true), { db, deps } = x, b = await boiteDe(x, c.id, x.membre);
    x.exiger(outlookOffert(x) && b?.etat && pareil(corps.etat, b.etat) && x.maintenant - new Date(b.etat_le) < 36e5, 'Cette connexion est expirée. Recommencez.', 409);
    await db.maj('boites', b.id, { etat: '', etat_le: null }); // une seule fois
    x.exiger(corps.code, 'Outlook n’est pas connecté. Vous pouvez recommencer quand vous voulez.');
    const r = await deps.outlook('jeton', { grant_type: 'authorization_code', code: String(corps.code), redirect_uri: `${x.site}/` }).catch((err) => { console.error('Outlook', err.statut, err.code); return null; });
    x.exiger(r, 'Microsoft n’a pas terminé la connexion. Recommencez.', 502);
    const droits = String(r.scope || '').toLowerCase();
    x.exiger(droits.includes('mail.send') && droits.includes('mail.read') && r.refresh_token, 'Il manque votre accord. Recommencez et acceptez les deux demandes.');
    let qui = {};
    try { qui = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(r.id_token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (o) => o.charCodeAt(0)))); } catch { /* illisible */ }
    const adresse = String(qui.email || qui.preferred_username || '').toLowerCase();
    x.exiger(x.courrielValide(adresse), 'Microsoft n’a pas donné votre adresse. Recommencez.');
    // On lit à partir de maintenant : les anciens courriels restent dans Outlook
    await db.maj('boites', b.id, { fournisseur: 'outlook', adresse, actif: true, lu_le: x.le, jeton: await deps.coffre.fermer(r.refresh_token), acces: await deps.coffre.fermer(r.access_token), acces_fin: bientot(r.expires_in) });
    return x.bien({ adresse });
  },
  // La boîte de l'entreprise (info@) peut tout faire entrer ; une boîte personnelle, seulement les clients
  outlook_tout: async (x, corps) => {
    const { c, m } = await membreDe(x, corps.compagnie, true), b = await boiteDe(x, c.id, x.membre);
    x.exiger(m.role !== 'vendeur' && b?.fournisseur === 'outlook', 'Ce réglage n’est pas disponible.', 403);
    await x.db.maj('boites', b.id, { tout: corps.tout === true });
    return x.bien();
  },
  // Le même choix pour les courriels transférés, réglé pour toute l'entreprise
  transfert_tout: async (x, corps) => {
    const { c, m } = await membreDe(x, corps.compagnie, true), b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'courriels' });
    x.exiger(m.role !== 'vendeur' && b, 'Ce réglage n’est pas disponible.', 403);
    await x.db.maj('branchements', b.id, { donnees: { ...b.donnees, tout: corps.tout === true } });
    return x.bien();
  },
  // L'horloge du serveur relève toutes les boîtes ; la page Courriels, seulement celle de la personne
  courriels_relever: async (x, corps) => {
    if (!outlookOffert(x)) return x.bien({ nouveaux: 0 });
    let boites = [];
    if (x.deps.cron === true) boites = await x.db.tous('boites', { fournisseur: 'outlook', actif: true });
    else {
      const { c } = await membreDe(x, corps.compagnie, true), b = await boiteDe(x, c.id, x.membre);
      if (b?.actif && b.fournisseur === 'outlook') boites = [b];
    }
    let nouveaux = 0;
    for (const b of boites.slice(0, 200)) await x.essayer(async () => { nouveaux += await relever(x, b); });
    return x.bien({ nouveaux });
  }
};
