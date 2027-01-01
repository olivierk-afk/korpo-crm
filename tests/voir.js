// voir.html : une entreprise de toiture. ?equipe : un employé de chantier. ?vendeur : un vendeur. ?vide : une entreprise qui commence. &seul : sans la barre du haut.
// ?visite : la démonstration ouverte depuis la page de présentation.
// Aucun courriel ne part : « Page du client » ouvre le dernier lien envoyé depuis le CRM.
import { baseEssai } from './base-essai.js';
import { departMetier } from '../metiers.js';
const q = new URLSearchParams(location.search), genre = ['equipe', 'vide'].find((g) => q.has(g)) || 'toiture', { base, etat } = baseEssai(genre), $ = (i) => document.getElementById(i);
if (q.has("vendeur")) { etat.tables.membres.find((m) => m.role === "proprietaire").role = "vendeur"; etat.reglages.marge_minimum = 35; }
window.CRM_ESSAI = base; window.etat = etat;
if (genre === 'toiture') etat.tables.branchements.push({ id: 'bs', compagnie_id: 'c1', genre: 'stripe', cle: 'acct_1', actif: true, donnees: {} });
if (genre === 'toiture') {
  // Une ligne JustCall, deux sous-traitants et les modèles du métier
  await base.appelClient({ action: 'ligne_relier', compagnie: 'c1', par: 'justcall', cle: 'cle_jc', jeton: 'secret_jc', id: '7' });
  for (const [i, nom, metier] of [[1, 'Électro Démo', 'Électricité'], [2, 'Excavation Fictive', 'Excavation']]) etat.tables.equipes.push({ id: `st${i}`, compagnie_id: 'c1', nom, metier, couleur: ['#6a4ce2', '#008a17'][i - 1], sous_traitant: true, actif: true, telephone: `450 555-017${i}`, courriel: '', rbq: '' });
  etat.reglages.modeles = departMetier('toiture').modeles;
}
document.body.classList.toggle('seul', q.has('seul') || genre === 'equipe');
$('cadre').src = `../index.html${location.hash}`;
// Les pages de Stripe et de Facebook n'existent pas dans la démonstration
for (const i of ['cadre', 'client']) $(i).addEventListener('load', () => { try { $(i).contentWindow.ouvrirPaiement = () => alert('Démonstration : la page sécurisée de Stripe ou de Facebook s’ouvrirait ici.'); } catch { /* page extérieure */ } });
let ouvert = '';
window.montrer = async (vue) => {
  if (vue === 'client') {
    const s = etat.tables.soumissions.find((x) => ['envoyee', 'ouverte', 'lue'].includes(x.statut));
    const lien = etat.dernierLien || (s && (await base.appelClient({ action: 'envoyer', genre: 'soumission', id: s.id, lienSeul: true })).lien);
    if (!lien) { $('note').textContent = 'Envoyez d’abord une soumission depuis le CRM.'; return; }
    if (lien !== ouvert) { ouvert = lien; $('client').src = 'about:blank'; setTimeout(() => { $('client').src = lien; }, 30); }
  }
  if (vue === 'formulaire' && !$('formulaire').src) $('formulaire').src = '../demande.html?c=c1';
  $('note').textContent = etat.courriels.length ? `${etat.courriels.length} courriel(s) gardé(s) ici, aucun envoyé` : '';
  for (const b of document.querySelectorAll('nav button')) { b.setAttribute('aria-pressed', b.dataset.vue === vue); $(b.dataset.vue).hidden = b.dataset.vue !== vue; }
};
if (q.has('visite')) document.querySelector('nav').innerHTML = '<a href="../decouvrir.html">← Retour</a><span>Données inventées, rien n’est envoyé</span><a class="oui" href="../inscription.html">Créer mon compte</a>';
for (const b of document.querySelectorAll('nav button')) b.onclick = () => montrer(b.dataset.vue);
