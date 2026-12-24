// QuickBooks à l'écran : brancher, suivre l'envoi, montrer où en est chaque facture. Le travail se fait au serveur (crm-client/quickbooks.js).
import { dateCourte, ymd } from './calcul.js';
import { e, dire, confirmer, enSaisie, enTete, essayer, fenetre, formulaire } from './outils.js';
import { S, relire } from './donnees.js';
import { ilYA } from './envois.js';

let outils = {};
const enCours = new Set(), etat = () => S.branchements?.quickbooks || {}, pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const appeler = (corps) => outils.base.appelClient({ compagnie: S.compagnie.id, ...corps });
const mots = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`, jourEnvoi = (f) => ymd(new Date(f.envoyee_le || `${f.le}T12:00:00`));
export const qbBranche = () => Boolean(etat().entreprise);
export const demarrerQb = (fournis) => { outils = fournis; };

async function envoyer(facture) {
  let r = await appeler({ action: 'qb_envoyer', facture });
  for (let k = 0; k < 5 && r.occupe; k += 1) { await pause(2500); r = await appeler({ action: 'qb_envoyer', facture }); }
  if (r.ok && !r.occupe) Object.assign(etat(), { probleme: r.probleme === 'panne' ? '' : r.probleme || '', message: r.message || '', dernier: new Date().toISOString() });
  await relire('quickbooks');
  return r;
}
// Après une facture envoyée ou un paiement : QuickBooks suit, sans faire attendre la personne
export async function suivreQb(facture) {
  if (!qbBranche() || etat().probleme === 'reconnecter') return;
  enCours.add(facture); outils.rafraichir();
  try { await envoyer(facture); } catch (x) { console.warn(x); }
  enCours.delete(facture);
  if (!enSaisie()) outils.rafraichir();
}

// ---------- Sur la facture ----------
export const refusQb = () => S.quickbooks.filter((l) => l.etat === 'erreur');
const ligneRefus = (l) => `<div class="question"><p>${l.genre === 'paiement' ? 'Paiement : ' : ''}${e(l.erreur)}</p><button type="button" class="ui-btn ui-btn-primary" data-qb="encore" data-facture-qb="${e(l.facture_id)}">Réessayer</button> <button type="button" class="ui-btn ui-btn-outline" data-qb="regler" data-lien="${e(l.id)}" data-facture-qb="${e(l.facture_id)}">C’est réglé</button></div>`;
export function blocQb(f) {
  if (!qbBranche() || f.statut === 'brouillon') return '';
  const liens = S.quickbooks.filter((l) => l.facture_id === f.id), l = liens.find((x) => x.genre === 'facture'), refus = liens.filter((x) => x.etat === 'erreur'), payes = liens.filter((x) => x.genre === 'paiement' && x.etat === 'envoye' && x.qb_id).length;
  if (!l && !enCours.has(f.id) && (f.statut === 'annulee' || jourEnvoi(f) < etat().depuis)) return '';
  const texte = enCours.has(f.id) ? 'Envoi à QuickBooks…' : etat().probleme ? e(etat().message) : l?.etat === 'envoye' ? `La facture${payes ? ` et ${mots(payes, 'paiement')} sont` : ' est'} dans QuickBooks.` : l?.etat === 'annule' ? 'Annulée aussi dans QuickBooks.' : l?.etat === 'regle' ? 'Réglée à la main dans QuickBooks : le CRM n’y touche plus.' : refus.length ? '' : 'Elle partira dans quelques minutes.';
  return `<section class="ui-card champs"><h2 class="ui-title">QuickBooks</h2>${texte ? `<p class="aide">${texte}</p>` : ''}${enCours.has(f.id) ? '' : refus.map(ligneRefus).join('')}${liens.filter((x) => x.etat === 'envoye' && x.erreur).map((x) => `<p class="aide">${e(x.erreur)}</p>`).join('')}</section>`;
}
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-qb]');
  if (!b) return;
  b.disabled = true;
  if (b.dataset.qb === 'regler') await essayer(async () => { const r = await appeler({ action: 'qb_regler', lien: b.dataset.lien }); if (!r.ok) return dire(r.erreur, 'error'); await relire('quickbooks'); outils.rafraichir(); }); else await suivreQb(b.dataset.factureQb);
});

// ---------- Dans les réglages ----------
const DEBUT = 'Vos factures et vos paiements s’inscrivent tout seuls dans QuickBooks, avec la TPS et la TVQ. Vous vous connectez une seule fois, et vous pouvez débrancher quand vous voulez.';
export function blocReglages(bouton) {
  const q = etat(), refus = refusQb();
  if (!q.entreprise) return `<p class="aide">${DEBUT}</p><div class="kx-pipe-avenir">${bouton('qb', 'Connecter QuickBooks', true)}</div><p class="aide">Pour QuickBooks en ligne. Avec la version installée sur un ordinateur, utilisez « Pour mon comptable » dans la page Factures.</p>`;
  return `${q.probleme ? `<p class="mal">${e(q.message)}</p>` : `<p class="aide">Chaque facture envoyée depuis le ${dateCourte(q.depuis)} y va toute seule, avec ses paiements.${q.dernier ? ` Dernier envoi ${ilYA(q.dernier)}.` : ''}</p>`}
    ${refus.slice(0, 5).map((l) => { const f = S.factures.find((x) => x.id === l.facture_id); return f ? `<button type="button" class="doc-lien rangee" data-facture-refus="${e(f.id)}"><span><b>Facture n° ${e(f.numero)}</b><small>${e(l.erreur)}</small></span></button>` : ''; }).join('')}
    <div class="kx-pipe-avenir">${q.probleme === 'reconnecter' ? bouton('qb', 'Reconnecter QuickBooks', true) : bouton('qb-envoyer', q.probleme ? 'Vérifier de nouveau' : 'Envoyer maintenant', Boolean(q.probleme), true)}${bouton('qb-depuis', 'Changer la date de départ')}${bouton('qb-retirer', 'Débrancher')}</div>
    ${q.numeros ? '' : '<p class="aide">QuickBooks donne ses propres numéros à vos factures. Pour garder ceux du CRM, ouvrez dans QuickBooks : Paramètres, « Compte et paramètres », « Ventes », puis activez les numéros de transaction personnalisés.</p>'}`;
}
async function toutEnvoyer() {
  let factures = 0, paiements = 0, r;
  do { r = await envoyer(); factures += r.factures || 0; paiements += r.paiements || 0; } while (r.ok && r.reste);
  if (!r.ok) return r;
  const refus = refusQb().length;
  if (r.message) dire(r.message, 'error'); else if (r.occupe) dire('Un envoi est déjà en cours.'); else if (refus) dire(`QuickBooks a refusé ${mots(refus, 'inscription')}. Regardez la raison ci-dessous.`, 'error');
  else dire(factures + paiements ? `Envoyé à QuickBooks : ${[factures && mots(factures, 'facture'), paiements && mots(paiements, 'paiement')].filter(Boolean).join(' et ')}.` : 'Tout est déjà dans QuickBooks.');
  return r;
}
async function depuisLe(depuis) { const r = await appeler({ action: 'qb_depuis', depuis }); if (!r.ok) { dire(r.erreur, 'error'); return false; } etat().depuis = depuis; await toutEnvoyer(); outils.rafraichir(); return true; }
export const GESTES_QB = {
  qb: async () => { const r = await appeler({ action: 'qb_relier' }); if (r.ok) (window.ouvrirPaiement || ((u) => location.assign(u)))(r.url); return r; },
  'qb-envoyer': toutEnvoyer,
  'qb-depuis': async () => { formulaire({ titre: 'Date de départ', aide: 'Les factures envoyées à partir de cette date vont dans QuickBooks. Ne remontez pas plus loin que ce que vous y avez déjà inscrit à la main.', champs: [{ type: 'date', nom: 'depuis', titre: 'À partir du', valeur: etat().depuis }], envoyer: (v) => depuisLe(v.depuis) }); return null; },
  'qb-retirer': async () => { if (!(await confirmer('Débrancher QuickBooks ?', 'Ce qui est déjà dans QuickBooks y reste. Les prochaines factures n’y iront plus.', 'Débrancher'))) return null; const r = await appeler({ action: 'qb_retirer' }); if (r.ok) dire('QuickBooks est débranché.'); return r; }
};
// Au retour d'Intuit
export async function finirQb(code, jeton, realm) {
  if (!code) return dire('QuickBooks n’a pas été branché.', 'error');
  const r = await appeler({ action: 'qb_finir', code, etat: jeton, realm });
  if (!r.ok) return dire(r.erreur, 'error');
  S.branchements = { ...S.branchements, quickbooks: r };
  await relire('quickbooks');
  outils.rafraichir();
  if (r.probleme) return dire(r.message, 'error');
  // Des factures déjà envoyées cette année : c'est à la personne de dire si elles sont déjà dans ses livres
  const debut = `${ymd().slice(0, 4)}-01-01`, avant = S.factures.filter((f) => f.statut === 'envoyee' && jourEnvoi(f) >= debut && jourEnvoi(f) < r.depuis && !S.quickbooks.some((l) => l.cible === f.id));
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete('QuickBooks est branché')}<p>Vos prochaines factures iront toutes seules dans <b>${e(r.entreprise)}</b>, avec leurs paiements.</p>${avant.length ? `<p>Vous avez aussi ${mots(avant.length, 'facture')} déjà envoyée${avant.length > 1 ? 's' : ''} cette année. Sont-elles déjà dans QuickBooks ?</p><button type="button" class="ui-btn ui-btn-primary" data-fermer>Oui, elles y sont déjà</button><button type="button" class="ui-btn ui-btn-outline" data-anciennes>Non, envoyez-les aussi</button>` : '<button type="button" class="ui-btn ui-btn-primary" data-fermer>Parfait</button>'}</div>`, 'petite');
  f.querySelector('[data-anciennes]')?.addEventListener('click', async (ev) => { ev.target.disabled = true; ev.target.textContent = 'Envoi…'; await essayer(() => depuisLe(avant.map(jourEnvoi).sort()[0]), 'QuickBooks ne répond pas. Réessayez dans un instant.'); f.close(); });
}
