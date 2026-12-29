// Le dépôt, dès que le client a signé : un message prêt à partir, avec le montant, l'adresse et le numéro à écrire.
import { argentCents, cent, nombre, totauxSoumission, ymd } from './calcul.js';
import { e, dire, enTete, essayer, fenetre, formulaire, tel } from './outils.js';
import { S, avecProduction, estVendeur, chantierDe, garderConsignes, modifierChantier, soumissionDe } from './donnees.js';
import { decidee } from './doc/documents.js';
import { ilYA } from './envois.js';
import { depotDe, recevoirDepot } from './factures.js';
import { assurerChantier } from './chantiers.js';

const REGLE = 'https://www.opc.gouv.qc.ca/commercant/permis-certificat/commercant-itinerant/droit-obligation/acompte';
let outils = {};
// Les avis d'Interac arrivent déjà au CRM : le dépôt s'inscrira sans aide
const automatique = () => Boolean(S.branchements?.virements?.dernier);
const chantierDeVente = (s) => S.chantiers.find((c) => c.soumission_id === s?.id && c.statut !== 'annule');
// Ce qu'il reste à recevoir en dépôt, avant même que le chantier existe
export function depotAttendu(s) {
  if (!s || !decidee(s) || !avecProduction()) return 0;
  const c = chantierDeVente(s);
  if (!c) return totauxSoumission(s).depot;
  if (estVendeur()) return 0; // le bureau suit déjà ce chantier et son argent
  const d = depotDe(c);
  return c.statut === 'termine' || d.recu ? 0 : cent(d.montant - d.paye);
}
// Une ligne pour la page du chantier : les instructions sont-elles parties ?
export function etatDemande(c) {
  const n = (c?.notes || []).filter((x) => x.depot).at(-1);
  return n ? `${n.depot === 'instructions' ? 'Instructions de virement envoyées' : 'Demandé au client'} ${ilYA(n.le)}` : '';
}

// Le chantier se crée en silence, une seule fois, quand le message part vraiment
let preparation = null;
const preparer = (s, c) => (preparation ||= (async () => {
  const ch = c || (await assurerChantier(s));
  return chantierDe(ch.id);
})().finally(() => { preparation = null; }));
async function noter(c, texte, depot = true) {
  await modifierChantier(c.id, (x) => ({ notes: [...(x.notes || []), { le: new Date().toISOString(), par: S.profil.nom, texte, type: 'etape', depot }] }));
  outils.rafraichir();
}

export function demanderDepot({ soumission, chantier, contact }) {
  const s0 = soumission || soumissionDe(chantier?.soumission_id), c0 = chantier || chantierDeVente(s0), d = c0 && depotDe(c0), montant = d ? cent(d.montant - d.paye) : totauxSoumission(s0).depot;
  if (!(montant > 0)) return dire('Aucun dépôt n’est à recevoir.', 'error');
  // Ce qui manque au dossier se complète avec la fiche du client
  const dossier = c0?.client || s0.client || {}, lead_id = c0?.lead_id || s0?.lead_id, fiche = S.leads?.find((l) => l.id === lead_id);
  const client = { ...dossier, telephone: contact?.telephone || dossier.telephone || fiche?.telephone || '', courriel: contact?.courriel || dossier.courriel || fiche?.courriel || '' }, numero = tel(client.telephone), courriel = client.courriel || '', garde = S.reglages.interac_courriel || '', patron = S.profil.role === 'proprietaire';
  const quoi = s0 ? `soumission ${s0.numero}` : `chantier ${c0.numero}`, part = s0 && !d?.paye && nombre(s0.depot_pct) ? `${nombre(s0.depot_pct).toLocaleString('fr-CA')} % de la soumission n° ${s0.numero}, taxes comprises` : 'Taxes comprises';
  const message = (adresse) => `Bonjour${client.nom ? ` ${client.nom}` : ''}, merci de votre confiance. Pour réserver vos travaux, le dépôt est de ${argentCents(montant)}, taxes comprises.\n\nVirement Interac à : ${adresse || '(votre courriel Interac)'}\nMessage à écrire dans le virement : ${quoi}\n\n${S.profil.nom}, ${S.compagnie.nom}`;
  const boutons = [numero && ['texto', 'texto'], courriel && ['courriel', 'courriel']].filter(Boolean).map(([par, mot], k) => `<a class="ui-btn ${k ? 'ui-btn-outline' : 'ui-btn-primary'}" data-message="${par}">Envoyer par ${mot}</a>`).join('');
  const f = fenetre(`<div class="kx-pipe-fiche demande-depot">${enTete('Demander le dépôt')}<p class="montant-depot"><strong>${argentCents(montant)}</strong><span>${e(part)}</span></p>
    ${garde ? '' : patron ? '<label>Courriel où vous recevez vos virements<input type="email" name="interac" maxlength="160" placeholder="paiements@votre-entreprise.ca"><small>Demandé une seule fois.</small></label>' : '<p>Le propriétaire doit d’abord inscrire, dans les réglages, le courriel qui reçoit vos virements.</p>'}
    <label>Message au client<textarea rows="8" maxlength="900">${e(message(garde))}</textarea></label>
    <p>Votre client fait le virement lui-même, quand il veut. ${estVendeur() ? 'Le bureau l’inscrit à la réception.' : automatique() ? 'À la réception, le CRM vous le proposera à confirmer.' : 'Quand l’argent arrive, touchez « Dépôt reçu ».'}</p>
    ${boutons || '<p>Ce client n’a ni cellulaire ni courriel.</p><button type="button" class="ui-btn ui-btn-primary" data-coordonnees>Ajouter ses coordonnées</button>'}
    ${estVendeur() ? '' : '<button type="button" class="ui-btn ui-btn-ghost" data-recu>Le dépôt est déjà reçu</button>'}
    <small class="regle">Chez un particulier, pour une toiture, des portes et fenêtres, l’isolation ou le revêtement extérieur, la loi peut exiger d’attendre 10 jours avant d’encaisser. <a href="${REGLE}" target="_blank" rel="noopener">Voir la règle</a></small></div>`, 'depot');
  const champ = f.querySelector('[name=interac]'), zone = f.querySelector('textarea'), adresse = () => garde || champ?.value.trim() || '';
  let touche = false;
  zone.addEventListener('input', () => { touche = true; });
  champ?.addEventListener('input', () => { if (!touche) zone.value = message(adresse()); });
  f.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-message], [data-recu], [data-coordonnees]');
    if (!b) return;
    // La fiche se remplit sans quitter la demande : on revient ici, prêt à envoyer
    if (b.dataset.coordonnees !== undefined) { f.close(); return completerCoordonnees({ soumission, chantier }, { c: c0, lead_id: fiche?.id, client }); }
    const par = b.dataset.message;
    if (par) {
      if (!adresse() || (champ && !champ.checkValidity())) { ev.preventDefault(); dire(patron ? 'Inscrivez le courriel où vous recevez vos virements Interac.' : 'Le propriétaire doit d’abord inscrire le courriel qui reçoit vos virements.', 'error'); return champ?.focus(); }
      // Le lien s'ouvre tout de suite dans le téléphone ; l'inscription suit
      const texte = encodeURIComponent(zone.value);
      b.href = par === 'texto' ? `sms:${numero}?&body=${texte}` : `mailto:${encodeURIComponent(courriel)}?subject=${encodeURIComponent(`Votre dépôt · ${S.compagnie.nom}`)}&body=${texte}`;
      if (estVendeur()) return essayer(async () => { f.close(); if (s0.lead_id) await outils.noterLead(s0.lead_id, `Instructions pour le dépôt de ${argentCents(montant)} envoyées par ${par}`); dire('Le bureau inscrira le dépôt quand il arrivera.'); });
      return essayer(async () => { if (!garde) await garderConsignes({ courriel: adresse() }); const c = await preparer(s0, c0); f.close(); await noter(c, `Instructions pour le dépôt envoyées par ${par}`, 'instructions'); dire(automatique() ? 'Quand le client aura payé, confirmez le virement dans « Factures ».' : 'Quand le virement arrive, touchez « Dépôt reçu ».'); });
    }
    b.disabled = true;
    essayer(async () => { const c = c0 || (await assurerChantier(s0)); f.close(); recevoirDepot(c, outils.rafraichir); }).finally(() => { b.disabled = false; });
  });
}

function completerCoordonnees(demande, { c, lead_id, client }) {
  formulaire({ titre: 'Coordonnées du client', bouton: 'Enregistrer et revenir', aide: lead_id ? 'Elles sont gardées dans sa fiche.' : '',
    champs: [{ nom: 'telephone', titre: 'Cellulaire', type: 'tel', valeur: client.telephone }, { nom: 'courriel', titre: 'Courriel', type: 'email', valeur: client.courriel }],
    envoyer: async (v) => {
      const contact = { telephone: String(v.telephone || '').trim(), courriel: String(v.courriel || '').trim() };
      if (!tel(contact.telephone) && !contact.courriel) { dire('Inscrivez un cellulaire ou un courriel.', 'error'); return false; }
      if (lead_id) await outils.coordonnerLead(lead_id, contact);
      const ch = c && !estVendeur() && chantierDe(c.id);
      if (ch) await modifierChantier(ch.id, (x) => ({ client: { ...x.client, ...contact } }));
      // Rouvrir une fois cette fenêtre fermée
      setTimeout(() => demanderDepot({ ...demande, chantier: demande.chantier && chantierDe(demande.chantier.id), contact }));
    } });
}

// ---------- Signature sur place : au retour de la page du client ----------
const RANGE = 'crm_sur_place';
export async function signerSurPlace(s) {
  const r = await outils.base.appelClient({ action: 'envoyer', genre: 'soumission', id: s.id, lienSeul: true });
  if (!r.ok) return dire(r.erreur, 'error');
  if (s.lead_id) await outils.noterEnvoi(s.lead_id);
  sessionStorage.setItem(RANGE, s.id);
  location.assign(`client.html?place=${encodeURIComponent(s.id)}#${r.lien.split('#')[1]}`);
}
export function auRetour() {
  const id = sessionStorage.getItem(RANGE), s = id && soumissionDe(id);
  sessionStorage.removeItem(RANGE);
  if (!s || !decidee(s)) return;
  if (depotAttendu(s) > 0) demanderDepot({ soumission: s }); else dire(estVendeur() ? 'C’est signé. Le bureau planifie la suite.' : 'C’est signé. Planifiez le chantier.');
}
export function demarrer(fournis) { outils = fournis; }
