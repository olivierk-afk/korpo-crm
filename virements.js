// Les virements Interac que le CRM n'a pas pu associer seul : le bureau confirme d'une touche.
import { argentCents, cent, dateCourte, plusJours, totauxSoumission, ymd } from './calcul.js';
import { e, dire, essayer, confirmer, formulaire } from './outils.js';
import { S, relire, chantierDe, factureDe, soumissionDe, avecProduction } from './donnees.js';
import { decidee } from './doc/documents.js';
import { assurerChantier } from './chantiers.js';
import { depotDe, etatDe, factureDuDepot } from './factures.js';

const RAISONS = {
  non_verifie: 'L’origine de cet avis n’a pas pu être vérifiée. Regardez votre compte bancaire avant de confirmer.', adresse: 'Cet avis était adressé à un autre courriel que le vôtre. Regardez votre compte bancaire avant de confirmer.',
  a_accepter: 'Ce virement n’est pas encore déposé. Acceptez-le dans votre banque avant de confirmer.', ambigu: 'L’avis n’est pas clair. Comparez-le avec votre compte bancaire.', montant: 'Le montant n’est pas celui attendu.',
  numero: 'Le client n’a pas écrit de numéro reconnu.', payee: 'La facture de ce numéro est déjà payée. Votre client a peut-être payé deux fois.', facture: 'Dépôt attendu pour cette soumission signée.'
};
RAISONS.pret = 'Tout concorde. Confirmez pour l’inscrire.';
const DOUTEUX = ['non_verifie', 'adresse', 'a_accepter', 'ambigu'];
export const aVerifier = () => S.virements.filter((v) => v.statut === 'a_verifier').sort((a, b) => b.recu_le.localeCompare(a.recu_le));

// Tout ce qu'un client peut payer : les factures envoyées, puis les dépôts signés qui n'ont pas encore leur facture
const chantierSigne = (s) => S.chantiers.find((c) => c.soumission_id === s.id && c.statut !== 'annule');
function ouverts() {
  const factures = S.factures.filter((f) => f.statut === 'envoyee' && etatDe(f).solde > 0).map((f) => ({ cle: `f:${f.id}`, nom: f.client?.nom || 'Sans nom', quoi: `${f.type === 'depot' ? 'dépôt, ' : ''}facture n° ${f.numero}`, attendu: etatDe(f).solde }));
  const depots = !avecProduction() ? [] : S.soumissions.filter((s) => decidee(s) && totauxSoumission(s).depot > 0).filter((s) => { const c = chantierSigne(s); return !c || (c.statut !== 'termine' && !depotDe(c).f && !depotDe(c).recu); }).map((s) => ({ cle: `s:${s.id}`, nom: s.client?.nom || 'Sans nom', quoi: `dépôt, soumission n° ${s.numero}`, attendu: totauxSoumission(s).depot }));
  return [...factures, ...depots];
}
const propose = (v) => ouverts().find((o) => o.cle === (v.facture_id ? `f:${v.facture_id}` : `s:${v.soumission_id}`));

export function carteVirements() {
  const l = aVerifier();
  if (!l.length) return '';
  return `<section class="ui-card virements" aria-label="Virements à vérifier"><h2 class="ui-title">${l.length > 1 ? `${l.length} virements à vérifier` : 'Un virement à vérifier'}</h2>${l.map((v) => {
    const o = propose(v), geste = (g, texte, plein) => `<button type="button" class="ui-btn ${plein ? 'ui-btn-primary' : 'ui-btn-outline'}" data-virement="${g}" data-id="${e(v.id)}">${texte}</button>`;
    return `<article><div class="montant"><b>${e(v.nom || 'Client inconnu')}</b><strong>${argentCents(v.montant)}</strong></div><p>Reçu le ${dateCourte(ymd(new Date(v.recu_le)))}${v.message ? ` · Message : « ${e(v.message)} »` : ', sans message'}</p><p class="aide${DOUTEUX.includes(v.raison) ? ' mal' : ''}">${RAISONS[v.raison] || ''}${o && v.raison === 'montant' ? ` On attendait ${argentCents(o.attendu)}.` : ''}</p>
      ${o ? `<p>Probablement <b>${e(o.nom)}</b>, ${e(o.quoi)}.</p>` : ''}<div class="gestes">${o ? geste('confirmer', 'Oui, l’inscrire', true) : ''}${geste('choisir', o ? 'C’est un autre client' : 'Choisir le client', !o)}${geste('classer', 'Retirer de la liste')}</div></article>`;
  }).join('')}</section>`;
}

const appeler = async (outils, corps) => { const r = await outils.base.appelClient(corps); await relire('virements', 'factures', 'paiements', 'suivis'); if (!r.ok) { outils.rafraichir(); throw Object.assign(new Error(r.erreur), { code: 'P0001' }); } return r; };
async function inscrire(outils, v, cle) {
  // Un avis douteux se confirme ici : les deux chemins y passent
  if (DOUTEUX.includes(v.raison) && !(await confirmer('Avez-vous vérifié votre compte ?', `Confirmez seulement si ${argentCents(v.montant)} sont bien dans votre compte bancaire.`, 'Oui, l’argent est là'))) return false;
  let id = cle.slice(2);
  // Un dépôt s’inscrit sur la facture finale : le chantier et la facture se préparent d’abord
  if (cle.startsWith('s:')) { const c = await assurerChantier(soumissionDe(id)); id = (await factureDuDepot(chantierDe(c.id))).id; }
  const r = await appeler(outils, { action: 'virement_confirmer', virement: v.id, facture: id }), f = factureDe(id);
  outils.rafraichir();
  dire(r.trop > 0 ? `Inscrit. Le client a envoyé ${argentCents(r.trop)} de trop : convenez-en avec lui.` : `Paiement de ${argentCents(r.recu)} inscrit pour ${f?.client?.nom || 'votre client'}.`);
}
export function gesteVirement(b, outils) {
  const v = S.virements.find((x) => x.id === b.dataset.id), o = v && propose(v);
  if (!v) return;
  if (b.dataset.virement === 'choisir') {
    const l = ouverts().sort((x, y) => Math.abs(x.attendu - v.montant) - Math.abs(y.attendu - v.montant));
    if (!l.length) return dire('Aucune facture n’attend de paiement. Créez ou envoyez d’abord la facture.', 'error');
    return formulaire({ titre: `Virement de ${argentCents(v.montant)}`, bouton: 'Inscrire ce paiement', champs: [{ type: 'liste', nom: 'pour', titre: 'Pour quel client ?', options: l.map((x) => [x.cle, `${x.nom} · ${x.quoi} · ${argentCents(x.attendu)}`]) }], envoyer: (r) => inscrire(outils, v, r.pour) });
  }
  b.disabled = true;
  return essayer(async () => {
    if (b.dataset.virement === 'classer') {
      if (!(await confirmer('Retirer ce virement de la liste ?', 'Rien ne sera inscrit. Faites-le si ce n’est pas un paiement de client, ou s’il est déjà inscrit.', 'Retirer de la liste'))) return;
      await appeler(outils, { action: 'virement_classer', virement: v.id }); outils.rafraichir(); return dire('Retiré de la liste.');
    }
    await inscrire(outils, v, o.cle);
  }).finally(() => { b.disabled = false; });
}
