// Les virements Interac faits par les clients : l'avis d'Interac, transféré par la boîte courriel de l'entreprise, dit qui a payé et combien.
// Le CRM ne touche ni au compte bancaire ni à l'argent. Il inscrit seul un paiement seulement si l'avis est authentique, déposé,
// et que le numéro et le montant sont exacts. Dans tous les autres cas, il propose et une personne confirme.
// Réception des courriels : https://resend.com/docs/dashboard/receiving/introduction
import { nombre, cent, somme, plusJours, argentCents, etatFacture, totauxSoumission, lignesFinales, ajusterDeductions, estDepot } from '../../../calcul.js';
import { abonne, garderBranchement, membreDe, pareil, patron, signer } from './commun.js';
import { INTERAC, lireAvis, lireCodeGmail, nombresDe } from './avis.js';
import { synchroniser } from './quickbooks.js';
import { recevoirReponses } from './courriels.js';

const domaine = (x) => x.deps.config?.depots_domaine || '';
const offert = (x) => Boolean(domaine(x) && x.deps.lireCourriel && x.deps.secrets?.resend);
const adresseDe = (x, b) => `depots-${b.cle}@${domaine(x)}`;
// Le chantier terminé dont chaque facture est payée, sinon rien
export async function chantierPaye(x, f) {
  const ch = f.chantier_id && (await x.db.un('chantiers', { id: f.chantier_id }));
  if (ch?.statut !== 'termine') return null;
  const l = (await x.db.tous('factures', { chantier_id: ch.id })).filter((y) => y.statut !== 'annulee'), p = await x.db.tous('paiements', { facture_id: l.map((y) => y.id) });
  return l.some((y) => y.type === 'finale') && l.every((y) => etatFacture(y, p, x.auj).etat === 'payee') ? ch : null;
}
export const etatVirements = (x, b) => ({ offert: offert(x), actif: Boolean(offert(x) && b?.actif), ...(offert(x) && b?.actif ? { adresse: adresseDe(x, b), code: b.donnees.code || '', code_pour: b.donnees.code_pour || '', dernier: b.donnees.dernier || '' } : {}) });
const suivre = (x, f, texte, par) => x.essayer(() => x.db.inserer('suivis', { compagnie_id: f.compagnie_id, genre: 'facture', cible: f.id, type: 'paiement', texte, par, le: x.le }));

// La facture finale se prépare dès que le dépôt est payé, déjà déduit. Elle reste un brouillon jusqu'à la fin des travaux.
export async function preparerFinale(x, c, chantier_id) {
  const { db } = x, ch = await db.un('chantiers', { id: chantier_id });
  if (!ch || ch.statut === 'annule') return null;
  const [b, extras, factures, r, s] = await Promise.all([db.un('budgets', { chantier_id }), db.tous('extras', { chantier_id }), db.tous('factures', { chantier_id }), db.un('reglages', { compagnie_id: c.id }), ch.soumission_id ? db.un('soumissions', { id: ch.soumission_id }) : null]);
  const paiements = factures.length ? await db.tous('paiements', { facture_id: factures.map((f) => f.id) }) : [], deja = factures.find((f) => f.type === 'finale' && f.statut === 'brouillon');
  const lignes = lignesFinales({ contrat: nombre(b?.contrat), soumission: s, extras, factures: factures.filter((f) => f.id !== deja?.id), payee: (f) => etatFacture(f, paiements, x.auj).etat === 'payee' });
  if (cent(somme(lignes, 'montant')) < 0.01) return null;
  // Travaux finis : la facture a pu être corrigée à la main, seules les déductions changent
  if (deja) return db.maj('factures', deja.id, { lignes: ch.statut === 'termine' && deja.le >= (ch.fin_reelle || '') ? ajusterDeductions(deja.lignes || [], lignes) : lignes }, { statut: 'brouillon' });
  for (let k = 0; ; k += 1) {
    const numero = Math.max(3000, ...(await db.tous('factures', { compagnie_id: c.id })).map((f) => Number(f.numero) || 0)) + 1;
    try { return await db.inserer('factures', { compagnie_id: c.id, chantier_id, numero, type: 'finale', client: { ...ch.client, adresse: ch.adresse }, lignes, retenue_pct: nombre(b?.retenue), le: x.auj, echeance: plusJours(x.auj, nombre(r?.delai_paiement ?? 30)), note: '', statut: 'brouillon' }); } catch (err) { if (err?.code !== '23505' || k > 2) throw err; }
  }
}

// ---------- À qui est ce virement ? ----------
const mots = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter((m) => m.length > 1);
const memeNom = (a, b) => { const x = mots(a), y = new Set(mots(b)); return x.filter((m) => y.has(m)).length >= Math.min(2, x.length, y.size) && x.length > 0 && y.size > 0; };
// « Sam » reconnaît « Samuel » : un prénom ou un nom en commun suffit
const nomProche = (a, b) => mots(a).some((m) => mots(b).some((n) => m === n || (Math.min(m.length, n.length) >= 3 && (m.startsWith(n) || n.startsWith(m)))));
const pareils = (a, b) => Math.abs(a - b) < 0.025; // un total taxes comprises peut manquer d'un cent
// Ce qu’il reste à recevoir du dépôt d’un chantier sans facture de dépôt (les anciennes en ont une)
async function depotRestant(x, chantier_id) {
  const { db } = x, ch = chantier_id && (await db.un('chantiers', { id: chantier_id })), s = ch?.soumission_id && (await db.un('soumissions', { id: ch.soumission_id }));
  if (!s) return 0;
  const factures = (await db.tous('factures', { chantier_id })).filter((f) => f.statut !== 'annulee'), paiements = factures.length ? await db.tous('paiements', { facture_id: factures.map((f) => f.id) }) : [];
  return factures.some((f) => f.type === 'depot') ? 0 : Math.max(0, cent(totauxSoumission(s).depot - somme(paiements.filter(estDepot), 'montant')));
}
async function chercher(x, c, avis) {
  const { db } = x, [factures, chantiers, soumissions] = await Promise.all(['factures', 'chantiers', 'soumissions'].map((t) => db.tous(t, { compagnie_id: c.id }))), paiements = await db.tous('paiements', { compagnie_id: c.id });
  const fiche = (f) => { const ch = chantiers.find((y) => y.id === f.chantier_id), s = soumissions.find((y) => y.id === ch?.soumission_id), { solde } = etatFacture(f, paiements, x.auj), prevu = s && f.type === 'depot' && !paiements.some((p) => p.facture_id === f.id) ? totauxSoumission(s).depot : 0; return { facture: f, attendu: solde > 0 && pareils(prevu, solde) ? prevu : solde, nom: f.client?.nom || '', numeros: [f.numero, ch?.numero, s?.numero].filter(Boolean).map(String) }; };
  const envoyees = factures.filter((f) => f.statut === 'envoyee').map(fiche), ouvertes = envoyees.filter((y) => y.attendu > 0);
  // Signée, mais le dépôt n'a pas encore sa facture : on la propose, le bureau confirme
  const sansFacture = soumissions.filter((s) => ['acceptee', 'vendue'].includes(s.statut)).map((s) => ({ soumission: s, attendu: totauxSoumission(s).depot, nom: s.client?.nom || '', numeros: [String(s.numero)], ch: chantiers.find((y) => y.soumission_id === s.id && y.statut !== 'annule') })).filter((y) => y.attendu > 0 && y.ch?.statut !== 'termine' && !paiements.some((p) => estDepot(p) && factures.some((f) => f.id === p.facture_id && f.chantier_id === y.ch?.id)) && !factures.some((f) => f.chantier_id === y.ch?.id && f.statut !== 'annulee' && y.ch));
  const nombres = nombresDe(avis.message), parNumero = (l) => l.filter((y) => y.numeros.some((n) => nombres.includes(n))), tous = [...ouvertes, ...sansFacture], n = parNumero(tous), exact = n.filter((y) => pareils(y.attendu, avis.montant));
  const seul = (l) => (l.length === 1 ? l[0] : null), bonMontant = tous.filter((y) => pareils(y.attendu, avis.montant)), bonNom = tous.filter((y) => memeNom(avis.nom, y.nom));
  // Déjà inscrit à la main, avant que l'avis arrive
  const payees = parNumero(envoyees.filter((y) => !(y.attendu > 0))), classes = await db.tous('virements', { compagnie_id: c.id, raison: 'deja' });
  const deja = !exact.length && payees.find((y) => !classes.some((v) => v.facture_id === y.facture.id) && paiements.some((p) => p.facture_id === y.facture.id && !p.reference && p.moyen === 'Virement' && pareils(Number(p.montant), avis.montant) && p.le >= plusJours(x.auj, -15)));
  // Les clients écrivent rarement la bonne chose : un seul bon indice suffit (numéro, nom ou montant), s’il ne désigne qu’un dossier
  const nomme = tous.filter((y) => nomProche(avis.nom, y.nom)), deux = nomme.filter((y) => bonMontant.includes(y)), couvre = (y) => y && avis.montant <= y.attendu + 0.025 ? y : null;
  const trouve = n.length ? seul(exact) || couvre(seul(n)) : payees.length ? null : seul(deux) || (deux.length ? null : couvre(seul(nomme)) || (nomme.length ? null : seul(bonMontant)));
  return { sur: trouve && (trouve.facture || trouve.ch) ? trouve : null, deja, propose: exact[0] || seul(deux) || n[0] || seul(nomme) || seul(bonMontant), numero: n.length > 0, payee: !n.length && payees.length > 0 };
}

async function inscrire(x, c, v, f, par) {
  const { db } = x, depot = f.type === 'finale' && (await depotRestant(x, f.chantier_id)) > 0, { solde } = f.statut === 'envoyee' || (f.statut === 'brouillon' && depot) ? etatFacture(f, await db.tous('paiements', { facture_id: f.id }), x.auj) : { solde: 0 }, recu = cent(Number(v.montant)), reference = `interac:${v.reference || v.id}`;
  if (!(solde > 0)) return null;
  // Le même virement ne s'inscrit jamais deux fois : la référence est unique
  try { await db.inserer('paiements', { compagnie_id: c.id, facture_id: f.id, montant: Math.min(recu, solde), le: x.auj, moyen: 'Virement', note: `${depot ? 'Dépôt reçu' : 'Reçu'} par Interac${recu > solde ? ` : ${argentCents(recu)}` : ''}`, reference }); } catch (err) { if (err?.code !== '23505') throw err; await db.maj('virements', v.id, { statut: 'inscrit', facture_id: f.id }); return null; }
  await db.maj('virements', v.id, { statut: 'inscrit', facture_id: f.id, traite_par: par, traite_le: x.le });
  await suivre(x, f, argentCents(recu), v.nom || f.client?.nom || 'Client');
  if (f.type === 'depot') await x.essayer(() => preparerFinale(x, c, f.chantier_id));
  if (f.statut !== 'brouillon') await x.plusTard(() => synchroniser(x, c, f.id));
  return { recu, trop: cent(Math.max(0, recu - solde - 0.024)) };
}

const RAISONS = {
  non_verifie: 'Cet avis ne vient pas directement d’Interac, ou son origine n’a pas pu être vérifiée. Regardez votre compte bancaire avant de l’inscrire.',
  adresse: 'Cet avis était adressé à un autre courriel que votre courriel Interac. Regardez votre compte bancaire avant de l’inscrire.',
  a_accepter: 'Ce virement n’est pas encore déposé. Acceptez-le dans votre banque avant de l’inscrire.',
  ambigu: 'L’avis contient plus d’un montant ou d’un numéro. Vérifiez-le avant de l’inscrire.',
  montant: 'Le montant n’est pas celui attendu.',
  numero: 'Le client n’a pas écrit de numéro reconnu dans son message.',
  payee: 'La facture de ce numéro est déjà payée. Votre client a peut-être payé deux fois.',
  facture: 'Dépôt attendu pour cette soumission signée. Confirmez pour l’inscrire.'
};
const adresses = (t) => (String(t || '').toLowerCase().match(/[^\s<>,;"]+@[^\s<>,;"]+/g) || []);
async function traiterAvis(x, c, b, m) {
  const { db } = x, de = adresses(m.from)[0] || '', auth = m.authentication?.dmarc === 'pass', source = { de, objet: m.subject, texte: m.text, html: m.html }, entetes = Object.fromEntries(Object.entries(m.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  const g = auth && lireCodeGmail(source);
  if (g) return db.maj('branchements', b.id, { donnees: { ...b.donnees, code: g.code, code_pour: g.compte } });
  const avis = lireAvis(source);
  if (!avis || !(avis.montant > 0)) return avis && de === INTERAC && auth && (await x.place(`virement-illisible:${c.id}`, 1, 24)) ? x.prevenir(c, '', 'Un avis de virement n’a pas pu être lu', 'Interac vous a envoyé un avis que le CRM n’a pas su lire. Regardez votre compte bancaire, puis inscrivez le paiement à la main.', '/#/factures') : null;
  const r = await db.un('reglages', { compagnie_id: c.id }), chez = String(r?.interac_courriel || '').toLowerCase(), authentique = de === INTERAC && auth, bonne = authentique && Boolean(chez) && adresses(entetes.to || m.to).includes(chez);
  const t = await chercher(x, c, avis), seul = bonne && avis.depose && avis.reference && !avis.ambigu ? t.sur : null, p = t.sur || t.propose;
  const raison = !authentique ? 'non_verifie' : !bonne ? 'adresse' : !avis.depose ? 'a_accepter' : avis.ambigu || !avis.reference ? 'ambigu' : t.payee ? 'payee' : !t.numero ? 'numero' : p?.soumission && pareils(p.attendu, avis.montant) ? 'facture' : 'montant';
  // Le même avis peut arriver deux fois : sa référence Interac est unique. Un avis douteux ne prend jamais la place du vrai.
  const cle = `${bonne ? '' : 'douteux:'}${avis.reference ? `ref:${avis.reference}` : `courriel:${await x.sha256(m.message_id || m.id)}`}${bonne && !avis.depose ? ':attente' : ''}`;
  let v;
  try { v = await db.inserer('virements', { compagnie_id: c.id, cle, nom: avis.nom, montant: avis.montant, message: avis.message, reference: avis.reference, raison: seul ? '' : raison, facture_id: p?.facture?.id || null, soumission_id: p?.soumission?.id || null, statut: 'a_verifier', recu_le: x.le }); } catch (err) { if (err?.code === '23505') return null; throw err; }
  if (authentique) await db.maj('branchements', b.id, { donnees: { ...b.donnees, code: '', code_pour: '', dernier: x.le } });
  // Le virement qui attendait d'être accepté est maintenant déposé : l'ancien avis ne sert plus
  if (bonne && avis.depose && avis.reference) { const vieux = await db.un('virements', { compagnie_id: c.id, cle: `ref:${avis.reference}:attente`, statut: 'a_verifier' }); if (vieux) await db.maj('virements', vieux.id, { statut: 'classe' }); }
  const qui = avis.nom || 'Un client', combien = argentCents(avis.montant);
  if (t.deja && bonne && avis.depose) return db.maj('virements', v.id, { statut: 'classe', raison: 'deja', facture_id: t.deja.facture.id });
  // Un dépôt sans facture : la finale se prépare, puis le paiement s’y inscrit
  const cible = seul && (seul.facture || (await preparerFinale(x, c, seul.ch.id)));
  if (cible) {
    const f = cible, fait = await inscrire(x, c, v, f, 'Interac');
    const fini = fait && (await chantierPaye(x, f));
    if (fait) return x.prevenir(c, fini ? 'chantier' : 'facture', fini ? `Chantier payé au complet : ${f.client?.nom || fini.nom}` : `${f.type === 'depot' || f.statut === 'brouillon' ? 'Dépôt' : 'Paiement'} reçu : ${combien}`, `${qui} a payé ${combien} par virement Interac. ${f.type === 'depot' || f.statut === 'brouillon' ? 'Le dépôt est inscrit dans le dossier de' : `Le paiement de la facture n° ${f.numero} est inscrit pour`} ${f.client?.nom || 'votre client'}${f.type === 'depot' ? ' et déduit de la facture finale' : ''}.`, `/#/factures/${f.id}`);
  }
  if (!authentique && !(await x.place(`virement-douteux:${c.id}`, 5, 24))) return null;
  return x.prevenir(c, 'virement', `Virement à associer : ${combien}`, `${qui} : ${combien}${avis.message ? `, avec le message « ${avis.message} »` : ''}.\n\n${RAISONS[raison]}${p ? `\n\nClient probable : ${p.nom}.` : ''}\n\nRien n’est inscrit pour le moment. Ouvrez vos factures pour confirmer.`, '/#/factures');
}

const rep = (statut, texte = '') => ({ statut, type: 'text/plain; charset=utf-8', texte });
export async function courrielRecu(x, req) {
  const secret = x.deps.secrets?.resend || '', id = req.entetes('svix-id'), t = req.entetes('svix-timestamp');
  if (req.methode !== 'POST' || !offert(x)) return rep(404, 'adresse inconnue');
  const attendue = await signer(Uint8Array.from(atob(secret.replace(/^whsec_/, '')), (y) => y.charCodeAt(0)), `${id}.${t}.${req.brut}`, 'SHA-256', 'base64');
  if (!id || !(Math.abs(+x.maintenant / 1000 - Number(t)) < 300) || !String(req.entetes('svix-signature') || '').split(' ').some((y) => pareil(y.replace(/^v1,/, ''), attendue))) return rep(400, 'signature');
  const ev = JSON.parse(req.brut), d = ev.data || {};
  if (ev.type !== 'email.received' || !/^[\w-]{8,80}$/.test(d.email_id || '')) return rep(200, 'ok');
  if (!(await recevoirReponses(x, d))) return rep(429, 'trop de courriels');
  // Un courriel transféré garde le « À » d'origine : l'adresse du CRM est alors dans « received_for »
  const fin = `@${domaine(x)}`, cles = new Set([d.to, d.received_for, d.cc, d.bcc].flat().flatMap(adresses).filter((y) => y.endsWith(fin)).map((y) => /^depots-([0-9a-f]{24})$/.exec(y.slice(0, -fin.length))?.[1]).filter(Boolean));
  for (const cle of [...cles].slice(0, 3)) {
    const b = await x.db.un('branchements', { genre: 'virements', cle, actif: true }), c = b && (await x.db.un('compagnies', { id: b.compagnie_id }));
    if (!c || c.actif === false) continue;
    if (!(await x.place(`virements:${c.id}`, 200, 1))) return rep(429, 'trop de courriels');
    await traiterAvis(x, c, b, await x.deps.lireCourriel(d.email_id)); // une panne ici : Resend renverra l'avis
  }
  return rep(200, 'ok');
}

export const ACTIONS_VIREMENTS = {
  virements_activer: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), r = await x.db.un('reglages', { compagnie_id: c.id }), deja = await x.db.un('branchements', { compagnie_id: c.id, genre: 'virements' });
    x.exiger(offert(x), 'L’inscription automatique n’est pas encore offerte.');
    x.exiger(r?.interac_courriel, 'Inscrivez d’abord le courriel où vous recevez vos virements.');
    const b = deja?.actif ? deja : await garderBranchement(x, c.id, 'virements', { cle: x.hasard(12), actif: true, donnees: {} });
    return x.bien({ adresse: adresseDe(x, b) });
  },
  virements_retirer: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'virements' });
    if (b) await x.db.maj('branchements', b.id, { cle: `attente:${c.id}`, actif: false, donnees: {} });
    return x.bien();
  },
  virement_confirmer: async (x, corps) => {
    const v = await x.db.un('virements', { id: String(corps.virement || '') }), { c, m } = await membreDe(x, v?.compagnie_id), f = await x.db.un('factures', { id: String(corps.facture || ''), compagnie_id: c.id });
    x.exiger(abonne(c, x.auj), 'Votre essai est terminé. Abonnez-vous pour inscrire un paiement.', 402);
    x.exiger(v.statut === 'a_verifier', 'Ce virement est déjà traité.', 409);
    x.exiger(f, 'Cette facture n’existe plus.', 404);
    const fait = await inscrire(x, c, v, f, m.nom || m.courriel);
    x.exiger(fait, 'Cette facture est déjà payée, ou ce virement est déjà inscrit.', 409);
    return x.bien(fait);
  },
  virement_classer: async (x, corps) => {
    const v = await x.db.un('virements', { id: String(corps.virement || '') }), { m } = await membreDe(x, v?.compagnie_id);
    x.exiger(await x.db.maj('virements', v.id, { statut: 'classe', traite_par: m.nom || m.courriel, traite_le: x.le }, { statut: 'a_verifier' }), 'Ce virement est déjà traité.', 409);
    return x.bien();
  },
  // Où va l'argent : seul un propriétaire le change, et tous les propriétaires en sont avertis à leur courriel de connexion
  consignes_paiement: async (x, corps) => {
    const { c, m } = await patron(x, corps.compagnie), r = (await x.db.un('reglages', { compagnie_id: c.id })) || (await x.db.inserer('reglages', { compagnie_id: c.id })), neuf = {};
    x.exiger(abonne(c, x.auj), 'Votre essai est terminé. Abonnez-vous pour changer vos réglages.', 402);
    if ('courriel' in corps) { neuf.interac_courriel = x.ligne(corps.courriel, 160).toLowerCase(); x.exiger(!neuf.interac_courriel || x.courrielValide(neuf.interac_courriel), 'Vérifiez ce courriel.'); }
    if ('texte' in corps) neuf.paiement_texte = x.texte(corps.texte, 2000);
    const change = Object.keys(neuf).filter((k) => neuf[k] !== (r[k] || ''));
    if (!change.length) return x.bien(neuf);
    await x.limiter(`consignes:${c.id}`, 10, 1, 'Trop de changements. Réessayez dans une heure.');
    await x.db.maj('reglages', c.id, neuf);
    const NOMS = { interac_courriel: 'Courriel qui reçoit vos virements', paiement_texte: 'Comment payer, sur vos factures' }, patrons = (await x.db.tous('membres', { compagnie_id: c.id, role: 'proprietaire' })).map((y) => y.courriel).slice(0, 10);
    for (const to of patrons) await x.essayer(() => x.poster({ de: 'CRM', to, subject: `${c.nom} : vos consignes de paiement ont changé`, html: x.courrielHtml(c, `${m.nom || m.courriel} vient de changer ceci dans le CRM :\n\n${change.map((k) => `${NOMS[k]}\nAvant : ${r[k] || '(vide)'}\nMaintenant : ${neuf[k] || '(vide)'}`).join('\n\n')}\n\nSi ce n’est pas vous, remettez la bonne information tout de suite et changez votre mot de passe : vos clients envoient leur argent à cette adresse.`, `${x.site}/#/reglages`, 'Vérifier mes réglages') }));
    return x.bien(neuf);
  }
};
