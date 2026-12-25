// Le dépôt par Interac : une demande de fonds part du compte de l'entreprise, et le paiement s'inscrit tout seul.
// Aucune banque n'ouvre cette porte à un autre logiciel pour un compte ordinaire : il faut un compte Zum Rails, relié à Interac.
// Zum Rails : https://docs.zumrails.com/api-reference/transactions · /webhooks · /idempotency
// L'avis reçu ne fait jamais foi : l'état et le montant sont toujours relus chez Zum Rails, avec les clés de l'entreprise.
import { nombre, cent, somme, plusJours, argentCents, etatFacture, totauxSoumission, lignesFinales } from '../../../calcul.js';
import { abonne, garderBranchement, membreDe, patron } from './commun.js';
import { synchroniser } from './quickbooks.js';

export const interacOffert = (x) => Boolean(x.deps.interac && x.deps.coffre);
export const etatInterac = (x, b) => ({ offert: interacOffert(x), actif: Boolean(b?.actif) });
const REESSAI = 50 * 6e4; // leur protection contre les doublons dure une heure
const branchement = (x, c) => x.db.un('branchements', { compagnie_id: c.id, genre: 'interac', actif: true });
async function ouvrirSession(x, s) {
  const r = await x.deps.interac('POST', 'authorize', { Username: s.utilisateur, Password: s.mdp });
  if (!r?.Token) throw Object.assign(new Error('Zum Rails : aucun jeton'), { statut: 401 });
  return (methode, chemin, corps, cle) => x.deps.interac(methode, chemin, corps, { jeton: r.Token, cle });
}
const session = async (x, b) => ouvrirSession(x, JSON.parse(await x.deps.coffre.ouvrir(b.donnees.secret)));
const suivre = (x, d, type, texte, par) => x.essayer(() => x.db.inserer('suivis', { compagnie_id: d.compagnie_id, genre: 'facture', cible: d.facture_id, type, texte, par, le: x.le }));

// La facture finale se prépare dès que le dépôt est payé, déjà déduit. Elle reste un brouillon jusqu'à la fin des travaux.
export async function preparerFinale(x, c, chantier_id) {
  const { db } = x, ch = await db.un('chantiers', { id: chantier_id });
  if (!ch || ch.statut === 'annule') return null;
  const [b, extras, factures, r, s] = await Promise.all([db.un('budgets', { chantier_id }), db.tous('extras', { chantier_id }), db.tous('factures', { chantier_id }), db.un('reglages', { compagnie_id: c.id }), ch.soumission_id ? db.un('soumissions', { id: ch.soumission_id }) : null]);
  const paiements = factures.length ? await db.tous('paiements', { facture_id: factures.map((f) => f.id) }) : [], deja = factures.find((f) => f.type === 'finale' && f.statut === 'brouillon');
  const lignes = lignesFinales({ contrat: nombre(b?.contrat), soumission: s, extras, factures: factures.filter((f) => f.id !== deja?.id), payee: (f) => etatFacture(f, paiements, x.auj).etat === 'payee' });
  if (cent(somme(lignes, 'montant')) < 0.01) return null;
  if (deja) return db.maj('factures', deja.id, { lignes }, { statut: 'brouillon' });
  for (let k = 0; ; k += 1) {
    const numero = Math.max(3000, ...(await db.tous('factures', { compagnie_id: c.id })).map((f) => Number(f.numero) || 0)) + 1;
    try { return await db.inserer('factures', { compagnie_id: c.id, chantier_id, numero, type: 'finale', client: { ...ch.client, adresse: ch.adresse }, lignes, retenue_pct: nombre(b?.retenue), le: x.auj, echeance: plusJours(x.auj, nombre(r?.delai_paiement ?? 30)), note: '', statut: 'brouillon' }); } catch (err) { if (err?.code !== '23505' || k > 2) throw err; }
  }
}

// ---------- Où en est la demande ----------
async function appliquer(x, c, d, zum) {
  const t = await zum('GET', `transaction/${encodeURIComponent(d.reference)}`), { db } = x, chemin = `/#/factures/${d.facture_id}`;
  if (t?.TransactionStatus === 'Completed') {
    if (d.statut === 'payee') return 'payee';
    const f = await db.un('factures', { id: d.facture_id }), recu = cent(Number(t.Amount)), solde = f?.statut === 'envoyee' ? etatFacture(f, await db.tous('paiements', { facture_id: f.id }), x.auj).solde : 0, reference = `interac:${d.reference}`;
    if (!(recu > 0)) return 'attente';
    const qui = f?.client?.nom || 'Votre client';
    let neuf = false;
    // L'avis peut arriver deux fois : la référence unique refuse le deuxième paiement
    if (solde > 0) try { await db.inserer('paiements', { compagnie_id: d.compagnie_id, facture_id: f.id, montant: Math.min(recu, solde), le: x.auj, moyen: 'Virement', note: recu > solde ? `Reçu par Interac : ${argentCents(recu)}` : 'Reçu par Interac', reference }); neuf = true; } catch (err) { if (err?.code !== '23505') throw err; }
    const premier = await db.maj('interac', d.id, { statut: 'payee' }, { statut: ['attente', 'annulee', 'echouee'] });
    if (neuf) {
      await suivre(x, d, 'paiement', argentCents(recu), qui);
      await x.essayer(() => preparerFinale(x, c, f.chantier_id));
      await x.plusTard(() => synchroniser(x, c, f.id));
      await x.prevenir(c, `Dépôt reçu : ${argentCents(recu)}`, `${qui} vient de payer le dépôt de ${argentCents(recu)} par Interac. Il est inscrit dans son dossier et déduit de la facture finale.`, chemin);
    } else if (premier && !(await db.un('paiements', { reference }))) await x.prevenir(c, `À vérifier : ${argentCents(recu)} reçus par Interac`, `${qui} a payé la demande Interac de ${argentCents(recu)}, mais cette facture était déjà payée ou annulée. Rien n’a été inscrit : vérifiez s’il faut le rembourser.`, chemin);
    return 'payee';
  }
  if (/^(failed|cancell?ed)$/i.test(t?.TransactionStatus || '')) {
    if (await db.maj('interac', d.id, { statut: 'echouee' }, { statut: 'attente' })) {
      await suivre(x, d, 'demande_fin', 'Refusée ou expirée, sans paiement', 'Interac');
      await x.prevenir(c, 'Le dépôt n’est pas payé', `La demande Interac de ${argentCents(Number(d.montant))} a été refusée ou a expiré. Appelez votre client, puis refaites une demande au besoin.`, chemin);
    }
    return 'echouee';
  }
  return 'attente';
}

const REFUS = 'Zum Rails ne répond pas. Réessayez dans un instant.';
export const ACTIONS_INTERAC = {
  interac_relier: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), s = { utilisateur: x.ligne(corps.utilisateur, 200), mdp: String(corps.mdp || '').trim().slice(0, 300) };
    x.exiger(interacOffert(x), 'La demande automatique n’est pas encore offerte.');
    x.exiger(s.utilisateur && s.mdp, 'Copiez les deux clés de Zum Rails.');
    await x.limiter(`interac:${c.id}`, 6, 1, 'Trop d’essais. Réessayez dans une heure.'); // dix erreurs bloquent leur compte
    let l;
    try { l = await (await ouvrirSession(x, s))('GET', 'wallet'); } catch (err) { console.error('Zum Rails', err.message); x.exiger(false, err.statut >= 400 && err.statut < 500 ? 'Zum Rails ne reconnaît pas ces clés. Copiez-les de nouveau, sans espace.' : REFUS, 502); }
    const p = (Array.isArray(l) ? l : []).find((y) => (y.Currency || 'CAD') === 'CAD');
    x.exiger(p?.Id, 'Ce compte Zum Rails n’a pas de portefeuille en dollars canadiens. Appelez-les.');
    const cle = x.hasard(24);
    await garderBranchement(x, c.id, 'interac', { cle: await x.sha256(cle), actif: true, donnees: { portefeuille: String(p.Id), secret: await x.deps.coffre.fermer(JSON.stringify(s)) } });
    return x.bien({ url: `${x.deps.adresse}?canal=interac&cle=${cle}` });
  },
  interac_retirer: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'interac' });
    x.exiger(!(await x.db.un('interac', { compagnie_id: c.id, statut: 'attente' })), 'Un client n’a pas encore répondu à une demande. Annulez-la d’abord, sinon son paiement ne s’inscrira pas.', 409);
    if (b) await x.db.maj('branchements', b.id, { cle: `attente:${c.id}`, actif: false, donnees: {} });
    return x.bien();
  },
  interac_demander: async (x, corps) => {
    const { db, exiger } = x, f = await db.un('factures', { id: String(corps.facture || '') }), { c, m } = await membreDe(x, f?.compagnie_id);
    exiger(abonne(c, x.auj), 'Votre essai est terminé. Abonnez-vous pour demander un paiement.', 402);
    const b = interacOffert(x) && (await branchement(x, c));
    exiger(b, 'Votre compte Interac n’est pas branché.');
    exiger(f.type === 'depot' && f.statut === 'envoyee', 'Cette facture de dépôt n’attend pas de paiement.', 409);
    const paiements = await db.tous('paiements', { facture_id: f.id }), t = etatFacture(f, paiements, x.auj), ch = await db.un('chantiers', { id: f.chantier_id }), s = ch?.soumission_id ? await db.un('soumissions', { id: ch.soumission_id }) : null, prevu = s ? totauxSoumission(s).depot : 0;
    exiger(t.solde > 0, 'Ce dépôt est déjà payé.', 409);
    let d = await db.un('interac', { facture_id: f.id, statut: 'attente' });
    exiger(!d?.reference, 'Une demande attend déjà la réponse du client.', 409);
    exiger(!d || x.maintenant - new Date(d.cree_le) < REESSAI, 'La dernière demande n’a jamais été confirmée. Vérifiez dans Zum Rails, puis annulez-la ici avant d’en refaire une.', 409);
    const par = d?.par || (corps.par === 'texto' ? 'texto' : 'courriel'), tel = x.enTelephone(f.client?.telephone), courriel = x.ligne(f.client?.courriel, 160).toLowerCase(), nom = x.ligne(f.client?.nom, 80) || 'Client', [prenom, ...suite] = nom.split(' ');
    exiger(par === 'courriel' ? x.courrielValide(courriel) : tel, par === 'courriel' ? 'Il manque le courriel du client.' : 'Il manque le cellulaire du client.');
    await x.limiter(`interac-demande:${f.id}`, 8, 24, 'Trop de demandes pour ce dépôt aujourd’hui. Appelez votre client.');
    // Le montant signé, au cent près : la facture peut valoir un cent de moins à cause des taxes
    const montant = d ? Number(d.montant) : !paiements.length && Math.abs(prevu - t.solde) < 0.025 ? prevu : t.solde;
    // La demande s'inscrit avant de partir : deux touches rapprochées n'en font pas deux
    if (!d) try { d = await db.inserer('interac', { compagnie_id: c.id, facture_id: f.id, montant, par, statut: 'attente', cree_le: x.le }); } catch (err) { if (err?.code !== '23505') throw err; exiger(false, 'Une demande est déjà en train de partir.', 409); }
    const propre = (v) => String(v).replace(/[^\p{L}\p{N} .,-]/gu, ' ').replace(/\s+/g, ' ').trim();
    let r;
    try {
      r = await (await session(x, b))('POST', 'transaction', { ZumRailsType: 'AccountsReceivable', TransactionMethod: 'Interac', Amount: montant, Memo: `Depot ${s?.numero || f.numero}`.slice(0, 15), Comment: propre(`Dépôt, ${s ? `soumission ${s.numero}` : `facture ${f.numero}`}, ${c.nom}`).slice(0, 120), WalletId: b.donnees.portefeuille, ClientTransactionId: d.id,
        InteracNotificationChannel: par === 'texto' ? 'sms' : 'email', InteracHasSecurityQuestionAndAnswer: false, User: { FirstName: propre(prenom), LastName: propre(suite.join(' ')) || propre(prenom), ...(courriel && x.courrielValide(courriel) ? { Email: courriel } : {}), ...(tel ? { PhoneNumber: tel.replace(/\D/g, '').slice(-10) } : {}) } }, d.id);
      if (!r?.Id) throw new Error('Zum Rails : aucun numéro de transaction');
    } catch (err) {
      console.error('Zum Rails', err.message);
      if (err.statut >= 400 && err.statut < 500) { await db.maj('interac', d.id, { statut: 'echouee' }); exiger(false, 'Zum Rails a refusé la demande. Vérifiez le nom, le cellulaire et le courriel du client, puis votre compte chez eux.', 502); }
      exiger(false, 'La réponse de Zum Rails n’est pas revenue. Réessayez tout de suite : le client ne recevra pas deux demandes.', 502);
    }
    await db.maj('interac', d.id, { reference: String(r.Id) });
    await suivre(x, d, 'demande', `${argentCents(montant)}, par ${par} : ${par === 'texto' ? tel : courriel}`, m.nom || m.courriel);
    return x.bien({ montant });
  },
  interac_verifier: async (x, corps) => {
    const f = await x.db.un('factures', { id: String(corps.facture || '') }), { c } = await membreDe(x, f?.compagnie_id), d = await x.db.un('interac', { facture_id: f.id, statut: 'attente' }), b = interacOffert(x) && (await branchement(x, c));
    if (!d) return x.bien({ etat: 'aucune' });
    if (!d.reference || !b || !(await x.place(`interac-lire:${f.id}`, 40, 1))) return x.bien({ etat: 'attente' });
    let etat;
    try { etat = await appliquer(x, c, d, await session(x, b)); } catch (err) { console.error('Zum Rails', err.message); x.exiger(false, REFUS, 502); }
    return x.bien({ etat });
  },
  // Avant d'inscrire le dépôt à la main ou d'annuler la facture : le client ne doit pas payer une deuxième fois
  interac_annuler: async (x, corps) => {
    const f = await x.db.un('factures', { id: String(corps.facture || '') }), { c, m } = await membreDe(x, f?.compagnie_id), d = await x.db.un('interac', { facture_id: f.id, statut: 'attente' }), b = interacOffert(x) && (await branchement(x, c));
    if (!d) return x.bien({ etat: 'aucune' });
    if (d.reference) {
      x.exiger(b, 'Votre compte Interac n’est pas branché.');
      let etat;
      try { const zum = await session(x, b); etat = await appliquer(x, c, d, zum); if (etat === 'attente') await zum('DELETE', `transaction/${encodeURIComponent(d.reference)}`); } catch (err) { console.error('Zum Rails', err.message); x.exiger(false, 'La demande n’a pas pu être annulée chez Zum Rails. Réessayez, ou annulez-la dans votre compte chez eux.', 502); }
      if (etat !== 'attente') return x.bien({ etat });
    }
    if (await x.db.maj('interac', d.id, { statut: 'annulee' }, { statut: 'attente' })) await suivre(x, d, 'demande_fin', 'Annulée', m.nom || m.courriel);
    return x.bien({ etat: 'annulee' });
  }
};

const rep = (statut, texte = '') => ({ statut, type: 'text/plain; charset=utf-8', texte });
export async function interacRecu(x, req) {
  const cle = String(req.query.get('cle') || ''), b = req.methode === 'POST' && interacOffert(x) && /^[0-9a-f]{48}$/.test(cle) && (await x.db.un('branchements', { genre: 'interac', cle: await x.sha256(cle), actif: true })), c = b && (await x.db.un('compagnies', { id: b.compagnie_id }));
  if (!c || c.actif === false) return rep(404, 'adresse inconnue');
  let v; try { v = JSON.parse(req.brut); } catch { return rep(400, 'illisible'); }
  const id = v?.Type === 'Transaction' && typeof v.Data?.Id === 'string' ? v.Data.Id : '', d = id && (await x.db.un('interac', { compagnie_id: c.id, reference: id }));
  if (d && d.statut !== 'payee' && (await x.place(`interac-avis:${c.id}`, 300, 1))) await appliquer(x, c, d, await session(x, b)); // une panne ici : Zum Rails renverra l'avis
  return rep(200, 'ok');
}
