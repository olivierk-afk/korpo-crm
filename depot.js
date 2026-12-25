// Le dépôt, dès que le client a signé : la demande Interac, automatique si le compte est branché, sinon un message prêt à partir.
import { argentCents, cent, nombre, plusJours, totauxSoumission, ymd } from './calcul.js';
import { e, dire, enTete, essayer, fenetre, tel } from './outils.js';
import { S, avecProduction, chantierDe, garderReglages, modifierChantier, relire, soumissionDe } from './donnees.js';
import { decidee } from './doc/documents.js';
import { ilYA } from './envois.js';
import { demandeEnCours, depotDe, factureDepot, recevoirDepot } from './factures.js';
import { assurerChantier } from './chantiers.js';

const REGLE = 'https://www.opc.gouv.qc.ca/commercant/permis-certificat/commercant-itinerant/droit-obligation/acompte';
let outils = {};
const branche = () => Boolean(S.branchements?.interac?.actif);
const appeler = async (action, facture, plus = {}) => { const r = await outils.base.appelClient({ action, facture, ...plus }); if (!r.ok) throw Object.assign(new Error(r.erreur), { code: 'P0001' }); return r; };
const chantierDeVente = (s) => S.chantiers.find((c) => c.soumission_id === s?.id && c.statut !== 'annule');
// Ce qu'il reste à recevoir en dépôt, avant même que le chantier existe
export function depotAttendu(s) {
  if (!s || !decidee(s) || !avecProduction()) return 0;
  const c = chantierDeVente(s);
  if (!c) return totauxSoumission(s).depot;
  const d = depotDe(c);
  return c.statut === 'termine' || d.recu ? 0 : cent(d.montant - d.paye);
}
const demandeLe = (c) => (c?.notes || []).filter((n) => n.depot).at(-1)?.le;
// Une ligne pour la page du chantier : la demande est-elle partie ?
export function etatDemande(c) {
  const f = depotDe(c).f, x = f && demandeEnCours(f), le = demandeLe(c);
  return x ? `Demande Interac envoyée ${ilYA(x.le)}, pas encore payée` : le ? `Demandé au client ${ilYA(le)}` : '';
}

// Le chantier et la facture de dépôt se créent en silence, une seule fois, quand la demande part vraiment
let preparation = null;
const preparer = (s, c) => (preparation ||= (async () => {
  const ch = c || (await assurerChantier(s)), attendu = depotDe(ch);
  await factureDepot(ch, { montant: cent(attendu.montant - attendu.paye), le: ymd(), echeance: plusJours(ymd(), 3) });
  return chantierDe(ch.id);
})().finally(() => { preparation = null; }));
async function noter(c, comment) {
  await modifierChantier(c.id, (x) => ({ notes: [...(x.notes || []), { le: new Date().toISOString(), par: S.profil.nom, texte: `Dépôt demandé ${comment}`, type: 'etape', depot: true }] }));
  outils.rafraichir();
}

export function demanderDepot({ soumission, chantier }) {
  const s0 = soumission || soumissionDe(chantier?.soumission_id), c0 = chantier || chantierDeVente(s0), d = c0 && depotDe(c0), montant = d ? cent(d.montant - d.paye) : totauxSoumission(s0).depot;
  if (!(montant > 0)) return dire('Aucun dépôt n’est à recevoir.', 'error');
  const client = c0?.client || s0.client || {}, numero = tel(client.telephone), courriel = client.courriel || '', auto = branche(), encours = d?.f && demandeEnCours(d.f);
  const quoi = s0 ? `soumission ${s0.numero}` : `chantier ${c0.numero}`, part = s0 && !d?.paye && nombre(s0.depot_pct) ? `${nombre(s0.depot_pct).toLocaleString('fr-CA')} % de la soumission n° ${s0.numero}, taxes comprises` : 'Taxes comprises';
  const message = (adresse) => `Bonjour${client.nom ? ` ${client.nom}` : ''}, merci de votre confiance. Pour réserver vos travaux, le dépôt est de ${argentCents(montant)}, taxes comprises. Envoyez-le par virement Interac à ${adresse || '(votre courriel Interac)'}, avec la mention « ${quoi} ».\n${S.profil.nom}, ${S.compagnie.nom}`;
  const joindre = (geste, texte) => [numero && ['texto', 'texto'], courriel && ['courriel', 'courriel']].filter(Boolean).map(([par, mot], k) => geste(par, mot, k === 0, texte)).join('');
  const lignes = [['Montant', String(montant.toFixed(2)).replace('.', ','), argentCents(montant)], ['Client', client.nom], ['Cellulaire', client.telephone], ['Courriel', courriel], ['Message', `Dépôt, ${quoi}`]].filter(([, v]) => v);
  const main = `<label>Votre courriel Interac<input type="email" name="interac" maxlength="160" placeholder="paiements@votre-entreprise.ca" value="${e(S.reglages.interac_courriel || '')}"></label><label>Message au client<textarea rows="6" maxlength="900">${e(message(S.reglages.interac_courriel))}</textarea></label>
      ${joindre((par, mot, fort) => `<a class="ui-btn ${fort && !auto ? 'ui-btn-primary' : 'ui-btn-outline'}" data-message="${par}">Envoyer par ${mot}</a>`) || '<p>Ce client n’a ni cellulaire ni courriel : ajoutez-les, ou montrez-lui ce message.</p>'}
      <details class="banque"><summary>Faire la demande depuis ma banque</summary><p>Si votre banque offre la « demande de fonds » aux entreprises : ouvrez votre compte, choisissez « Virement Interac », puis « Demander des fonds », et copiez ceci.</p>${lignes.map(([n, v, vu]) => `<button type="button" class="doc-lien rangee" data-copie="${e(v)}"><span><small>${n}</small><b>${e(vu || v)}</b></span><em>Copier</em></button>`).join('')}<button type="button" class="ui-btn ui-btn-outline" data-banque>C’est demandé</button></details>`;
  const f = fenetre(`<div class="kx-pipe-fiche demande-depot">${enTete('Demander le dépôt')}<p class="montant-depot"><strong>${argentCents(montant)}</strong><span>${e(part)}</span></p>
    ${encours ? `<p>Une demande Interac est partie ${ilYA(encours.le)}. Dès que le client la paie, le dépôt s’inscrit tout seul.</p><button type="button" class="ui-btn ui-btn-primary" data-verifier>Vérifier le paiement</button><button type="button" class="ui-btn ui-btn-outline" data-stop>Annuler cette demande</button>`
      : auto ? `<p>Votre client reçoit la demande Interac et la paie de son cellulaire. Le dépôt s’inscrit ensuite tout seul.</p>${joindre((par, mot, fort) => `<button type="button" class="ui-btn ${fort ? 'ui-btn-primary' : 'ui-btn-outline'}" data-auto="${par}">Envoyer la demande par ${mot}</button>`) || '<p>Ajoutez un cellulaire ou un courriel à ce client pour lui envoyer la demande.</p>'}<details><summary>Demander autrement</summary>${main}</details>` : main}
    <button type="button" class="ui-btn ui-btn-ghost" data-recu>Le dépôt est déjà reçu</button>
    <small class="regle">Chez un particulier, pour une toiture, des portes et fenêtres, l’isolation ou le revêtement extérieur, la loi peut exiger d’attendre 10 jours avant d’encaisser. <a href="${REGLE}" target="_blank" rel="noopener">Voir la règle</a></small></div>`, 'depot');
  const champ = f.querySelector('[name=interac]'), zone = f.querySelector('textarea'), adresse = () => champ.value.trim();
  let touche = false;
  zone?.addEventListener('input', () => { touche = true; });
  champ?.addEventListener('input', () => { if (!touche) zone.value = message(adresse()); });
  const garderAdresse = async () => { if (adresse() && adresse() !== (S.reglages.interac_courriel || '')) await garderReglages({ interac_courriel: adresse() }); };
  f.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-message], [data-auto], [data-copie], [data-banque], [data-recu], [data-verifier], [data-stop]');
    if (!b) return;
    const x = b.dataset;
    if ('copie' in x) return navigator.clipboard.writeText(x.copie).then(() => { b.querySelector('em').textContent = 'Copié'; }, () => dire('La copie est bloquée. Recopiez à la main.', 'error'));
    if (x.message) {
      if (!champ.checkValidity() || !adresse()) { ev.preventDefault(); dire('Inscrivez le courriel où vous recevez vos virements Interac.', 'error'); return champ.focus(); }
      // Le lien s'ouvre tout de suite dans le téléphone ; l'inscription suit
      const texte = encodeURIComponent(zone.value);
      b.href = x.message === 'texto' ? `sms:${numero}?&body=${texte}` : `mailto:${encodeURIComponent(courriel)}?subject=${encodeURIComponent(`Votre dépôt · ${S.compagnie.nom}`)}&body=${texte}`;
      return essayer(async () => { await garderAdresse(); const c = await preparer(s0, c0); f.close(); await noter(c, `par ${x.message}`); dire('Quand le virement arrive, touchez « Dépôt reçu ».'); });
    }
    b.disabled = true;
    essayer(async () => {
      if ('recu' in x) { const c = c0 || (await assurerChantier(s0)); f.close(); return recevoirDepot(c, outils.rafraichir); }
      if ('verifier' in x) { f.close(); return verifierDepots(true); }
      if ('stop' in x) { const r = await appeler('interac_annuler', d.f.id); await relire('factures', 'paiements', 'suivis'); f.close(); outils.rafraichir(); return dire(r.etat === 'payee' ? 'Le client venait de payer : le dépôt est inscrit.' : 'Demande annulée. Vous pouvez en refaire une.'); }
      const c = await preparer(s0, c0);
      if ('banque' in x) { f.close(); await noter(c, 'depuis la banque'); return dire('Quand le virement arrive, touchez « Dépôt reçu ».'); }
      const r = await appeler('interac_demander', depotDe(c).f.id, { par: x.auto });
      await relire('factures', 'suivis'); f.close(); outils.rafraichir(); dire(`Demande de ${argentCents(r.montant)} envoyée au client.`); surveiller();
    }).finally(() => { b.disabled = false; });
  });
}

// ---------- Le client a-t-il payé ? ----------
const enAttente = () => S.factures.filter((f) => f.type === 'depot' && f.statut === 'envoyee' && demandeEnCours(f));
let occupe = false, presse = 0, minuterie;
export async function verifierDepots(fort = false) {
  if (occupe || !branche() || document.hidden) return;
  const liste = enAttente();
  if (!liste.length) return;
  occupe = true;
  try {
    let change = '';
    for (const f of liste.slice(0, 10)) { const r = await outils.base.appelClient({ action: 'interac_verifier', facture: f.id }); if (!r.ok && fort) dire(r.erreur, 'error'); if (r.ok && r.etat !== 'attente') change = r.etat === 'payee' ? `Dépôt reçu : ${f.client?.nom || `facture n° ${f.numero}`}.` : 'Une demande de dépôt n’a pas été payée. Appelez votre client.'; }
    if (change) { await relire('factures', 'paiements', 'suivis'); outils.rafraichir(); dire(change); } else if (fort) dire('Pas encore payé. Le dépôt s’inscrira tout seul.');
  } catch (x) { console.warn(x); } finally { occupe = false; }
}
// Le client paie souvent sur place : on regarde aux 20 secondes pendant 5 minutes, puis de temps en temps
function surveiller() { presse = 15; clearInterval(minuterie); minuterie = setInterval(() => { if ((presse -= 1) < 0) clearInterval(minuterie); else verifierDepots(); }, 20000); }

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
  if (depotAttendu(s) > 0) demanderDepot({ soumission: s }); else dire('C’est signé. Planifiez le chantier.');
}
export function demarrer(fournis) {
  outils = fournis;
  setInterval(() => verifierDepots(), 5 * 6e4);
  document.addEventListener('visibilitychange', () => { if (S.compagnie) verifierDepots(); });
}
