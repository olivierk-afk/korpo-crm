// Le guide d'un compte neuf, en deux temps : préparer l'entreprise, puis, quand tout est en place, la première vente.
import { e, ico, barre } from './outils.js';
import { S, avecProduction, equipesMaison, preferences, sousTraitants } from './donnees.js';

// [fait, titre, explication, bouton, où aller, autre choix]
const vu = (etape) => (S.preferences?.tableau?.faites || []).includes(etape) || S.soumissions.length > 0;
export function preparation() {
  const c = S.compagnie, r = S.reglages;
  return [
    [Boolean(c.adresse && c.telephone), 'Vos coordonnées', 'Adresse, téléphone, licence RBQ et logo : ils s’impriment sur vos soumissions et vos factures.', 'Remplir', 'p-reglages|entreprise'],
    [(r.services || []).length > 0, 'Vos services', 'Partez d’une liste déjà prête ou écrivez les vôtres. Des modèles de soumission viennent avec.', 'Choisir mes services', 'p-reglages|offerts'],
    avecProduction() && [equipesMaison().length > 0 && S.taux.length > 0 || sousTraitants().length > 0, 'Votre équipe et les salaires', 'Ajoutez vos employés avec leur taux horaire. Le coût de la main-d’œuvre se calcule ensuite tout seul.', 'Ajouter mon équipe', 'p-equipe'],
    [Boolean(r.no_tps || r.no_tvq) || vu('facturation'), 'Taxes et facturation', 'Inscrivez vos numéros de TPS et de TVQ, si vous en avez, et votre délai de paiement.', 'Régler', 'p-reglages|facturation'],
    [Boolean(r.conditions) || vu('textes'), 'Vos conditions', 'Garantie, accès au terrain, imprévus : elles se copient dans chaque soumission et le client les accepte en signant.', 'Écrire', 'p-reglages|textes']
  ].filter(Boolean);
}
function premiereVente() {
  const prod = avecProduction();
  return [
    [S.leads.length > 0, 'Votre premier client', 'Un nom et un téléphone suffisent. Le CRM vous rappelle quand le relancer.', 'Ajouter un client', 'nouveau-client', ['Importer ma liste (Excel)', 'importer-clients']],
    [S.soumissions.length > 0, 'Votre première soumission', 'Choisissez un modèle, mettez vos prix, envoyez. Le client signe en ligne.', 'Préparer une soumission', 'nouvelle-soumission'],
    prod && [S.affectations.length > 0, 'Votre premier chantier au calendrier', S.chantiers.length ? 'Choisissez l’équipe et les dates.' : 'Quand un client dit oui, appuyez sur « Gagné » dans sa fiche : le chantier se crée et vous choisissez l’équipe.', S.chantiers.length ? 'Ouvrir le calendrier' : 'Voir mes clients', S.chantiers.length ? 'p-calendrier' : 'tab-pipeline'],
    prod && [S.factures.length > 0, 'Votre première facture', 'Elle se remplit toute seule avec le chantier.', 'Faire une facture', 'nouvelle-facture']
  ].filter(Boolean);
}
export const pretePourVendre = () => preparation().every((x) => x[0]);
// Un réglage que rien d'autre ne prouve (sans dépôt, sans numéro de taxes) : enregistré une fois, l'étape est faite
export async function noterEtape(etape) {
  if (!S.preferences) await preferences.lire();
  const t = S.preferences?.tableau || {};
  if (!(t.faites || []).includes(etape)) await preferences.garder({ ...t, faites: [...(t.faites || []), etape] });
}
// Rien d'autre à montrer tant que l'entreprise n'a ni client, ni soumission, ni chantier
export const compteNeuf = () => !S.leads.length && !S.soumissions.length && !S.chantiers.length;
export function departHtml() {
  const prete = pretePourVendre(), l = prete ? premiereVente() : preparation(), faites = l.filter((x) => x[0]).length, suivante = l.findIndex((x) => !x[0]);
  if (suivante < 0 || S.preferences?.tableau?.depart === 'cache') return '';
  return `<section class="ui-card depart"><header><div><h2 class="ui-title">${prete ? 'Ma première vente' : 'Préparer mon entreprise'}</h2><p>${prete ? 'Votre entreprise est prête. ' : ''}${faites} étape${faites > 1 ? 's' : ''} sur ${l.length}. ${prete ? '' : 'Ensuite, le guide vous mène au premier client, à la soumission, au chantier et à la facture.'}</p></div><button type="button" class="ui-btn ui-btn-ghost" data-geste="cacher-depart">Cacher ce guide</button></header>${barre((faites / l.length) * 100, `${faites} sur ${l.length}`)}
    <ol>${l.map(([fait, titre, texte, bouton, vers, autre], i) => `<li class="${fait ? 'fait' : i === suivante ? 'ici' : ''}"><i aria-hidden="true">${fait ? ico('coche') : i + 1}</i><span><b>${e(titre)}${fait ? '<small class="cache"> : fait</small>' : ''}</b>${fait ? '' : `<small>${e(texte)}</small>${autre ? `<button type="button" class="doc-voir" data-vers="${autre[1]}">${e(autre[0])}</button>` : ''}`}</span>${fait ? '' : `<button type="button" class="ui-btn ${i === suivante ? 'ui-btn-primary' : 'ui-btn-outline'}" data-vers="${vers}">${e(bouton)}</button>`}</li>`).join('')}</ol></section>`;
}
