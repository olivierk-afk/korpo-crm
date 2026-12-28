// Réglages : l'entreprise, ses services, ses objectifs et ses conditions.
import { AVIS, avisChoisis, nombre, encre, contraste, dateCourte, ymd, VACANCES_CCQ } from './calcul.js';
import { ico, $, e, dire, essayer, coordonneesBonnes, confirmer, peindre, image, imageEnTexte, choix, onglets } from './outils.js';
import { STYLES, soumissionHtml } from './doc/documents.js';
import { S, garder, retirer, garderConsignes, garderReglages, avecProduction, demandeDepot } from './donnees.js';
import { servicesValides } from './pipeline.js';
import { ouvrirMarque } from './marque.js';
import { ouvrirService, resumeService } from './service.js';
import { METIERS, departMetier } from './metiers.js';
import { compteNeuf, noterEtape, pretePourVendre } from './depart.js';
import { servicesHtml, abonnementCarte, lireServices, demarrerServices } from './services.js';
export { finirGmail, finirMeta } from './services.js';
export { finirQb } from './quickbooks.js';

export const tables = ['reglages'], fixe = true; // jamais redessiné tout seul : la saisie resterait en plan
const zone = $('p-reglages');
let viser = null; // la carte à montrer en arrivant : [onglet, formulaire]
// Une page d'accueil dit à quoi sert chaque section ; on en ouvre une à la fois, tout reste dans la page
const SECTIONS = [
  ['entreprise', 'Mon entreprise', 'Nom, adresse, téléphone, courriel et licence, imprimés sur vos documents.'],
  ['apparence', 'Mon apparence', 'Logo, couleurs et style de vos soumissions et factures.'],
  ['facturation', 'Factures et paiements', 'Taxes, délai de paiement, retenue, heures et comment vos clients vous paient.'],
  ['argent', 'Objectifs et marges', 'Objectif de ventes, frais généraux, marge visée et commission.'],
  ['calendrier', 'Congés et fermetures', 'Les journées que le calendrier saute quand vous planifiez une équipe.'],
  ['avis', 'Notifications', 'Ce qui vous est envoyé par courriel et sur votre téléphone.'],
  ['services', 'Connexions', 'Courriel, textos, paiements, comptabilité et formulaire de demande de votre site.'],
  ['mes-services', 'Services et prix', 'Vos services, modèles et produits, avec leurs prix : ils remplissent vos soumissions.'],
  ['mes-conditions', 'Conditions à signer', 'Le texte que votre client accepte en signant une soumission.'],
  ['abonnement', 'Abonnement', 'Votre forfait et son paiement.']
];
const sections = () => SECTIONS.filter(([k]) => avecProduction() || !['facturation', 'calendrier'].includes(k));
const sectionDe = (cle) => SECTIONS.find(([k]) => k === cle);
function entete() {
  const x = sectionDe(onglet);
  zone.querySelector('.tete h1').textContent = x ? x[1] : 'Réglages';
  zone.querySelector('.tete p').innerHTML = x ? `<button type="button" class="ui-btn ui-btn-ghost" data-reglage="accueil">← Tous les réglages</button> <span>${e(x[2])}</span>` : e(S.compagnie.nom);
}
const menuHtml = () => `<nav class="reg-menu" data-volet="accueil"${onglet === 'accueil' ? '' : ' hidden'} aria-label="Sections des réglages">${sections().map(([k, nom, aide]) => `<button type="button" class="ui-card" data-reglage="${k}"><b>${nom}</b><small>${aide}</small></button>`).join('')}</nav>`;
// Tout ce qui sert à faire une soumission, au même endroit ; on y entre par la page « Soumissions »
const PREPARER = [['mes-services', 'Mes services'], ['mes-conditions', 'Mes conditions']];
// Arrivé par la page « Soumissions » : on y retourne. Arrivé par les Réglages : on reste dans les Réglages.
let preparation = false;
const enPreparation = () => preparation && PREPARER.some(([k]) => k === onglet);
let outils = {}, services = null, onglet = 'accueil';
const volet = (nom, ...piles) => `<div class="${piles.length > 1 ? 'deux-colonnes egales' : 'pile etroite'}" data-volet="${nom}"${nom === onglet ? '' : ' hidden'}>${piles.length > 1 ? piles.map((p) => `<div class="pile">${p}</div>`).join('') : piles[0]}</div>`;
const champ = (nom, titre, valeur, type = 'text', aide = '', plus = '') => `<label>${titre}<input name="${nom}" type="${type}" value="${e(valeur ?? '')}"${type === 'number' ? ' min="0" step="any" inputmode="decimal"' : ' maxlength="200"'}${plus}>${aide ? `<small>${aide}</small>` : ''}</label>`;
const photo = (nom, titre, valeur, aide) => `<div class="choix-image" data-image="${nom}"><input type="hidden" name="${nom}" value="${e(image(valeur))}"><span class="vue">${image(valeur) ? `<img src="${e(image(valeur))}" alt="">` : ''}</span><label>${titre}<input type="file" accept="image/png,image/jpeg,image/webp"><small>${aide}</small></label>${image(valeur) ? `<button type="button" class="ui-btn ui-btn-ghost" data-vider="${nom}">Retirer</button>` : ''}</div>`;
const bouton = '<button type="submit" class="ui-btn ui-btn-primary">Enregistrer</button>';
const ligneFermeture = (f = {}) => `<div class="ligne-fermeture"><label>Nom<input name="f_nom" maxlength="60" value="${e(f.nom || '')}" placeholder="Vacances d’été"></label>${choix('date', 'f_debut', 'Du', f.debut || '')}${choix('date', 'f_fin', 'Au', f.fin || '')}<button type="button" data-retirer-fermeture aria-label="Retirer cette fermeture">✕</button></div>`;
function congesHtml(c = {}) {
  const regle = c.regle || 'normes', suivantes = VACANCES_CCQ.filter(([, fin]) => fin >= ymd()).slice(0, 2).map(([a, b]) => `${dateCourte(a)} au ${dateCourte(b)} ${b.slice(0, 4)}`).join(', puis ');
  return `<form class="ui-card champs" data-form="conges"><h2 class="ui-title">Congés et fermetures</h2><p class="aide">Le calendrier saute ces journées quand vous planifiez une équipe.</p>
    <fieldset class="kx-pipe-etapes"><legend>Jours fériés</legend>${[['normes', 'Normes du travail'], ['ccq', 'Construction (CCQ)'], ['aucun', 'Aucun']].map(([v, n]) => `<label><input type="radio" name="regle" value="${v}"${v === regle ? ' checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>
    <label data-paques${regle === 'normes' ? '' : ' hidden'}>Congé de Pâques, à votre choix<select name="paques"><option value="vendredi">Vendredi saint</option><option value="lundi"${c.paques === 'lundi' ? ' selected' : ''}>Lundi de Pâques</option></select></label>
    <label class="case"><input type="checkbox" name="vacances"${c.vacances ? ' checked' : ''}> Fermé pendant les vacances de la construction</label>${suivantes ? `<p class="aide">Dates de la CCQ : ${suivantes}.</p>` : ''}
    <div id="fermetures">${(c.fermetures || []).map(ligneFermeture).join('')}</div><div class="kx-pipe-avenir"><button type="button" class="ui-btn ui-btn-outline" id="fermeture-plus">+ Autre fermeture</button>${bouton}</div></form>`;
}

const soumissionsHtml = (r) => `<form class="ui-card champs" data-form="soumissions"><h2 class="ui-title">Soumissions en ligne</h2>
    <label>Conditions générales<textarea name="conditions" rows="7" maxlength="6000" placeholder="Garantie, accès au terrain, imprévus, retards, annulation…">${e(r.conditions || '')}</textarea><small>Copiées dans chaque nouvelle soumission. Le client les lit et les accepte en signant : faites-les vérifier par votre avocat.</small></label>
    <label class="case"><input type="checkbox" name="avec_depot"${demandeDepot(r) ? ' checked' : ''}> Je demande un dépôt à la signature</label><label data-pct-depot${demandeDepot(r) ? '' : ' hidden'}>Dépôt (% du total)<input name="depot" type="number" min="0" max="100" step="any" inputmode="decimal" value="${nombre(r.depot ?? 15) || 15}"><small>Proposé sur chaque nouvelle soumission. Vous pouvez le changer pour un client.</small></label>${champ('validite', 'Une soumission reste valide (jours)', r.validite || 30, 'number')}<label class="case"><input type="checkbox" name="relance_auto"${r.relance_auto ? ' checked' : ''}> Relancer automatiquement les soumissions sans réponse</label><p class="aide">Un courriel après 3 jours, puis un dernier 5 jours plus tard, en semaine et le jour. Tout s’arrête dès que le client pose une question ou répond.</p>
    ${champ('avis_lien', 'Lien pour laisser un avis Google', r.avis_lien, 'url', 'Dans votre fiche d’établissement Google, choisissez « Demander des avis » et copiez le lien.', ' placeholder="https://"')}${bouton}</form>`;
// Une demande reçue par ce formulaire crée un lead, avec sa source et le consentement du client
const SOURCES_WEB = [['', 'Site web'], ['meta', 'Publicité Meta'], ['google', 'Publicité Google'], ['reference', 'Référence'], ['porte', 'Porte-à-porte']];
const adresseWeb = (plus) => `${new URL('demande.html', location.href).href.split(/[?#]/)[0]}?c=${S.compagnie.id}${plus}`;
const formulaireWeb = () => `<section class="ui-card champs" id="formulaire-web"><h2 class="ui-title">Formulaire de demande</h2><p class="aide">Chaque demande arrive dans la page « Clients », avec une alerte. Utilisez un lien par source : vos statistiques diront ce qui rapporte.</p>
    <label>D’où vient le client<select>${SOURCES_WEB.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label><label>Lien à partager<input readonly value="${e(adresseWeb(''))}"></label>
    <div class="kx-pipe-avenir"><button type="button" class="ui-btn ui-btn-primary" data-copier="lien">Copier le lien</button><button type="button" class="ui-btn ui-btn-outline" data-copier="code">Copier le code pour mon site</button><a class="ui-btn ui-btn-ghost" href="${e(adresseWeb(''))}" target="_blank" rel="noopener">Voir le formulaire</a></div></section>`;

// Les modèles naissent dans une soumission ; ici on les renomme, on les retire, ceux d'un métier s'ajoutent avec les services
const modelesHtml = (l = []) => `<form class="ui-card champs" data-form="modeles"><h2 class="ui-title">Modèles de soumission</h2><p class="aide">Des étapes déjà écrites pour préparer une soumission plus vite. Pour en créer un, ouvrez une soumission et choisissez « Enregistrer comme modèle ».</p>
    ${l.map((m) => `<div class="ligne-service"><input name="m_${e(m.cle)}" value="${e(m.nom)}" maxlength="60" aria-label="Nom du modèle"><button type="button" data-retirer-modele="${e(m.cle)}" aria-label="Retirer le modèle ${e(m.nom)}">✕</button></div>`).join('')}${l.length ? `<div class="kx-pipe-avenir">${bouton}</div>` : ''}
    </form>`;
const produitsHtml = () => { const l = S.articles.filter((a) => !a.service).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')); return `<form class="ui-card champs" data-form="produits"><h2 class="ui-title">Produits enregistrés</h2><p class="aide">Les lignes que vous avez gardées depuis une soumission.</p>${l.map((a) => `<div class="ligne-produit"><input name="p_nom_${e(a.id)}" value="${e(a.nom)}" maxlength="120" aria-label="Nom du produit" required><input name="p_prix_${e(a.id)}" type="number" min="0" step="any" inputmode="decimal" value="${nombre(a.prix) || ''}" aria-label="Prix"><button type="button" data-retirer-produit="${e(a.id)}" aria-label="Retirer ${e(a.nom)}">✕</button></div>`).join('') || '<p class="aide">Aucun produit pour le moment.</p>'}${l.length ? `<div class="kx-pipe-avenir">${bouton}</div>` : ''}</form>`; };
const apparenceHtml = (c, r, peut) => `<form class="ui-card champs" data-form="styles"><h2 class="ui-title">Style de mes soumissions</h2><p class="aide">Proposé sur chaque nouvelle soumission. Vous pouvez le changer pour un client.</p><div class="choix-styles">${STYLES.map(([k, n, x]) => `<label><input type="radio" name="style_soumission" value="${k}"${(r.style_soumission || 'detaillee') === k ? ' checked' : ''}><b>${n}</b><small>${x}</small></label>`).join('')}</div><p class="aide">Aperçu du style choisi, avec des travaux inventés.</p><div class="apercu-style" inert></div>${bouton}</form>
    <form class="ui-card champs" data-form="apparence"><h2 class="ui-title">Logo et couleurs</h2><fieldset${peut}><input type="hidden" name="nom" value="${e(c.nom)}"><input type="hidden" name="site" value="${e(c.site || '')}"><div class="marque-lire"><button type="button" class="ui-btn ui-btn-outline" id="lire-marque">Prendre mon logo et mes couleurs sur mon site</button></div>${photo('logo', 'Logo', c.logo, 'PNG à fond transparent de préférence.')}${photo('photo', 'Photo de couverture des soumissions', c.photo, 'Un de vos beaux chantiers, à l’horizontale.')}
      <div class="rang-champs couleurs-marque"><label>Couleur principale<input name="couleur" type="color" value="${e(c.couleur)}"></label><label>Couleur d’accent<input name="accent" type="color" value="${e(c.accent)}"></label></div><label>Couleur de l’écriture sur la couleur principale<select name="ecriture">${[['', 'Automatique (recommandé)'], ['#242426', 'Noire'], ['#ffffff', 'Blanche']].map(([v, nom]) => `<option value="${v}"${(c.ecriture || '') === v ? ' selected' : ''}>${nom}</option>`).join('')}</select></label><div class="essai-marque"></div>${bouton}</fieldset></form>`;
const listePrete = () => `<label>Partir d’une liste déjà prête<select id="metier-depart"><option value="">Choisir…</option>${Object.entries(METIERS).filter(([, m]) => m.modeles.length).map(([k, m]) => `<option value="${k}">${m.nom}</option>`).join('')}</select><small>Ajoute des services et des modèles de soumission. Vous pouvez en choisir plusieurs, puis tout changer.</small></label>`;
async function ajouterMetier(metier) {
  const d = departMetier(metier), a = servicesValides((services || S.reglages.services || []).map((s) => ({ ...s, nom: s.nom.trim() }))), b = S.reglages.modeles || [], neufs = (x, deja) => x.filter((y) => !deja.some((z) => z.cle === y.cle || z.nom.toLowerCase() === y.nom.toLowerCase()));
  // Un service du même nom existe déjà : le modèle s'y rattache
  const cle = (c) => { const n = d.services.find((s) => s.cle === c)?.nom.toLowerCase(); return a.find((s) => s.nom.toLowerCase() === n)?.cle || c; };
  await garderReglages({ services: [...a, ...neufs(d.services, a)], modeles: [...b, ...neufs(d.modeles, b).map((m) => ({ ...m, service: cle(m.service) }))] });
  services = null; dessiner(); dire(`${METIERS[metier].nom} : services et modèles ajoutés.`);
}
// Envoyée une fois au registre : le code arrive au courriel de la licence, puis se tape ici
let codeParti = '';
function verificationHtml(c) {
  if (c.verifie_le) return `<section class="ui-card champs" id="verification"><h2 class="ui-title">✓ Entreprise vérifiée</h2><p class="aide">Licence RBQ ${e(c.rbq)}. Le nom et la licence ne se changent plus : écrivez à info@korposolutions.com.</p></section>`;
  const v = S.branchements?.verification;
  if (!(v?.requise || v?.limite) || S.profil.role !== 'proprietaire') return '';
  return `<form class="ui-card champs" data-form="verification" id="verification"><h2 class="ui-title">Vérifiez votre entreprise</h2><p class="aide">Pour écrire à vos clients, prouvez que cette entreprise est la vôtre. Un code part au courriel inscrit à votre dossier de la RBQ. ${v.requise ? 'En attendant, tout le reste fonctionne et vous pouvez vous envoyer un document à vous-même.' : 'Votre abonnement ouvre 20 envois par jour. La vérification en permet 200.'}</p>${v.requise ? '<p class="aide">Pas de licence RBQ ? Les envois s’ouvrent avec votre premier paiement d’abonnement, 20 par jour.</p>' : ''}
    ${codeParti ? `<p class="aide">Code envoyé à <b>${e(codeParti)}</b>. Il fonctionne 30 minutes.</p>${champ('code', 'Code à 6 chiffres', '', 'text', '', ' inputmode="numeric" autocomplete="one-time-code" required')}<div class="kx-pipe-avenir"><button type="submit" class="ui-btn">Vérifier</button><button type="button" id="verif-recommencer">Recommencer</button></div>`
    : `${champ('licence', 'Numéro de licence RBQ', c.rbq, 'text', '10 chiffres, comme 5555-5555-01.', ' inputmode="numeric" required')}<button type="submit" class="ui-btn">Recevoir mon code</button>`}</form>`;
}
export function dessiner() {
  const c = S.compagnie, r = S.reglages, prod = avecProduction(), peut = S.profil.role === 'proprietaire' ? '' : ' disabled';
  services ??= structuredClone(servicesValides(r.services));
  peindre(zone, `<div class="tete"><div><h1>${enPreparation() ? 'Mes modèles et prix' : ''}</h1><p>${enPreparation() ? '<button type="button" class="ui-btn ui-btn-ghost" data-page="p-soumissions">← Retour aux soumissions</button>' : ''}</p></div>${enPreparation() ? onglets(PREPARER, onglet, 'data-reglage') : ''}</div>
    ${menuHtml()}
    ${volet('entreprise', `${verificationHtml(c)}<form class="ui-card champs" data-form="compagnie"><h2 class="ui-title">Entreprise</h2><fieldset${peut}><p class="aide">Ces informations s’impriment sur vos soumissions et vos factures.</p>${champ('nom', 'Nom', c.nom, 'text', '', c.verifie_le ? ' required readonly' : ' required')}${champ('adresse', 'Adresse', c.adresse)}<div class="rang-champs">${champ('telephone', 'Téléphone', c.telephone, 'tel')}${champ('courriel', 'Courriel', c.courriel, 'email')}</div><div class="rang-champs">${champ('site', 'Site web', c.site)}${champ('rbq', 'Licence RBQ', c.rbq, 'text', '', c.verifie_le ? ' readonly' : '')}</div>${bouton}</fieldset></form>`
    )}${prod ? volet('calendrier', congesHtml(r.conges)) : ''}
    ${volet('mes-services', `<form class="ui-card champs" data-form="services"><h2 class="ui-title">Services offerts</h2><p class="aide">Touchez un service pour écrire sa description, ses matériaux et son prix. Vos soumissions se remplissent et calculent la marge avec ces chiffres.</p><div id="services">${services.map((s, i) => `<div class="ligne-service"><input value="${e(s.nom)}" maxlength="60" data-i="${i}" aria-label="Nom du service"><button type="button" class="fiche-service" data-fiche="${i}"><b>Détails</b><small>${e(resumeService(s.cle))}</small></button><button type="button" class="x" data-retirer="${i}" aria-label="Retirer ${e(s.nom)}">✕</button></div>`).join('') || '<p class="aide">Aucun service pour le moment.</p>'}</div>${listePrete()}<div class="kx-pipe-avenir"><button type="button" class="ui-btn ui-btn-outline" id="service-plus">+ Service</button><button type="submit" class="ui-btn ui-btn-primary" id="services-garder">Enregistrer</button></div></form>`, modelesHtml(r.modeles) + produitsHtml())}
    ${volet('apparence', apparenceHtml(c, r, peut))}
    ${volet('mes-conditions', soumissionsHtml(r))}
    ${volet('argent', `<form class="ui-card champs" data-form="objectifs"><h2 class="ui-title">Objectifs${prod ? ' et frais' : ''}</h2>${champ('objectif_ventes', 'Objectif de ventes par mois ($)', nombre(r.objectif_ventes) || '', 'number')}${prod ? `${champ('frais_generaux', 'Frais généraux par mois ($)', nombre(r.frais_generaux) || '', 'number', 'Ce que vous payez même sans chantier : loyer, camions, assurances, bureau, téléphone, publicité, votre salaire.')}<div class="rang-champs">${champ('marge_cible', 'Marge brute visée (%)', nombre(r.marge_cible) || '', 'number')}${champ('commission', 'Commission de vente (%)', nombre(r.commission) || '', 'number')}</div>${champ('marge_minimum', 'Rentabilité minimum d’une soumission (%)', nombre(r.marge_minimum) || '', 'number', 'Votre vendeur est averti s’il descend sous ce chiffre. Il peut quand même envoyer. Laissez vide pour aucun minimum.')}<p class="aide" data-part></p>` : ''}${peut ? '<p class="aide">Seul le propriétaire change ces chiffres.</p>' : bouton}</form>`)}${prod ? volet('facturation', `<form class="ui-card champs" data-form="conditions"><h2 class="ui-title">Facturation et heures</h2><div class="rang-champs">${champ('no_tps', 'N° de TPS', r.no_tps)}${champ('no_tvq', 'N° de TVQ', r.no_tvq)}</div>${champ('delai_paiement', 'Délai de paiement (jours)', r.delai_paiement ?? 30, 'number')}<div class="rang-champs">${champ('retenue', 'Retenue sur les factures (%)', nombre(r.retenue) || '', 'number', 'Seulement si vos contrats en prévoient une.')}${champ('charges', 'Charges de l’employeur (%)', nombre(r.charges) || '', 'number', 'Proposées pour chaque nouvel employé. À valider avec votre comptable.')}</div>${champ('heures_semaine', 'Signaler au-delà de (heures par semaine)', nombre(r.heures_semaine) || 40, 'number')}<label>Comment vous payer<textarea name="paiement_texte" rows="2" maxlength="500" placeholder="Virement à…, chèque au nom de…"${peut}>${e(r.paiement_texte || '')}</textarea><small>${peut ? 'Seul le propriétaire peut le changer.' : 'Imprimé sur vos factures. Un courriel vous avertit à chaque changement.'}</small></label>${bouton}</form>`) : ''}
    ${volet('avis', `<form class="ui-card champs" data-form="avis"><h2 class="ui-title">Notifications</h2><p class="aide">Tout s’affiche dans la cloche, en haut du CRM. Cochez seulement ce que vous voulez recevoir aussi par courriel.</p>${AVIS.map(([k, n]) => `<label class="case"><input type="checkbox" name="avis" value="${k}"${avisChoisis(r).includes(k) ? ' checked' : ''}> ${n}</label>`).join('')}<p class="aide">Les courriels de sécurité partent toujours, par exemple si vos consignes de paiement changent.</p>${bouton}</form>` + `<section class="ui-card champs"><h2 class="ui-title">Sur votre téléphone</h2><p class="aide">Soyez averti même quand le CRM est fermé, dès qu’un client signe, paie, écrit ou demande un prix. Chaque personne l’active sur son appareil.</p><button type="button" class="ui-btn ui-btn-outline" data-telephone>${ico('cloche')}Alertes sur cet appareil</button></section>`)}${volet('services', servicesHtml() + formulaireWeb())}${volet('abonnement', abonnementCarte())}`);
  if (!enPreparation()) entete();
  apercu(); part(); lireServices(zone);
  // Préparer une soumission fait partie des soumissions : le menu y reste
  if (enPreparation() && !zone.hidden) for (const x of document.querySelectorAll('#desktop-sidebar-nav [data-page]')) x.classList.toggle('on', x.dataset.page === 'p-soumissions');
  if (viser) { const f = zone.querySelector(`[data-form=${viser[1]}]`); viser = null; f.scrollIntoView({ block: 'start' }); }
}
// Après « Enregistrer » : dire ce qui manque et, dans un compte neuf, mener à l'étape suivante du guide
const ETAPES = { conditions: 'facturation', soumissions: 'textes' };
async function suite(nom, f, b, neuf) {
  const c = S.compagnie;
  if (neuf && ETAPES[nom]) await essayer(() => noterEtape(ETAPES[nom]));
  if (nom === 'services') dessiner();
  if (neuf && nom === 'compagnie') {
    const manque = [['adresse', 'l’adresse'], ['telephone', 'le téléphone']].filter(([k]) => !c[k]);
    if (manque.length) { dire(`Enregistré. Il manque encore ${manque.map((m) => m[1]).join(' et ')}.`); return f.elements[manque[0][0]].focus(); }
    if (!(S.reglages.services || []).length) { dire('Enregistré. Choisissez maintenant vos services.'); onglet = 'mes-services'; dessiner(); return; }
  }
  if (neuf && nom === 'services' && !(S.reglages.services || []).length) { dire('Aucun service pour le moment. Partez d’une liste déjà prête ou ajoutez le vôtre.', 'error'); return $('metier-depart').focus(); }
  if (neuf && ['compagnie', 'services', 'conditions', 'soumissions'].includes(nom)) { dire(pretePourVendre() ? 'Votre entreprise est prête. Place à votre première vente.' : 'Enregistré. Voici la prochaine étape.'); return outils.aller('p-tableau'); }
  dire('Réglages enregistrés.');
  if (!b.isConnected) return;
  const texte = b.dataset.texte ||= b.textContent;
  b.textContent = 'Enregistré ✓';
  setTimeout(() => { b.textContent = texte; }, 2500);
}
// Un faux chantier suffit pour voir ce qui change d'un style à l'autre
let photoVide = '';
function photoExemple() {
  if (!photoVide) {
    const t = Object.assign(document.createElement('canvas'), { width: 600, height: 400 }), x = t.getContext('2d');
    x.fillStyle = '#c9c4bb'; x.fillRect(0, 0, 600, 400); x.fillStyle = '#55514a'; x.font = '36px sans-serif'; x.textAlign = 'center'; x.fillText('Votre photo', 300, 212);
    photoVide = t.toDataURL('image/png');
  }
  return photoVide;
}
function apercuStyle() {
  const boite = zone.querySelector('.apercu-style'), style = zone.querySelector('[name=style_soumission]:checked')?.value || 'detaillee';
  const lignes = [{ nom: 'Préparation', description: 'Protection des lieux et démolition.', quantite: 1, prix: 1200 }, { nom: 'Travaux principaux', description: 'Matériaux et installation.', quantite: 1, prix: 6800 }, { nom: 'Finition améliorée', description: 'Une option proposée au client.', quantite: 1, prix: 900, optionnel: true }];
  const s = { client: { nom: 'Client exemple' }, lignes, rabais: 0, depot_pct: 15, style, photos: [photoExemple(), photoExemple()] };
  boite.innerHTML = soumissionHtml(s, S.compagnie).replace(/ name="/g, ' data-n="');
}
function apercu() {
  apercuStyle();
  const f = zone.querySelector('[data-form=apparence]'), a = f.elements.couleur.value, b = f.elements.accent.value, logo = image(f.elements.logo.value);
  zone.querySelector('.essai-marque').innerHTML = `<span style="background:${e(a)};color:${f.elements.ecriture.value || encre(a)}">${logo ? `<img src="${e(logo)}" alt="">` : e(f.elements.nom.value)}</span><span style="background:${e(b)};color:${encre(b)}">Bouton</span>${contraste(a, b) < 1.6 ? '<small class="mal">Ces deux couleurs se ressemblent trop : vos boutons se verront mal.</small>' : ''}`;
}
function part() {
  const f = zone.querySelector('[data-form=objectifs]'), p = f.querySelector('[data-part]');
  if (!p) return;
  const v = nombre(f.elements.objectif_ventes.value), g = nombre(f.elements.frais_generaux.value);
  p.textContent = v && g ? `Chaque dollar vendu doit payer ${(Math.round((g / v) * 1000) / 10).toLocaleString('fr-CA')} ¢ de frais généraux. Le CRM retire cette part du profit de chaque chantier.` : g ? 'Inscrivez aussi votre objectif de ventes : sans lui, vos frais généraux ne sont pas retirés du profit.' : 'Avec ces deux montants, le CRM calcule votre vrai profit par chantier.';
}
const envois = {
  verification: async (d) => {
    const r = await outils.base.appelClient({ compagnie: S.compagnie.id, ...(codeParti ? { action: 'verification_confirmer', code: d.get('code') } : { action: 'verification_demander', licence: d.get('licence') }) });
    if (!r.ok) { dire(r.erreur, 'error'); return false; }
    if (codeParti) {
      codeParti = ''; Object.assign(S.compagnie, { verifie_le: r.verifie_le, nom: r.nom, rbq: r.rbq }); S.branchements.verification = { requise: false, limite: false };
      dire('Entreprise vérifiée : vous pouvez écrire à vos clients.'); outils.habiller();
    } else codeParti = r.envoye;
    dessiner();
    return false;
  },
  modeles: async (d) => { await garderReglages({ modeles: (S.reglages.modeles || []).map((m) => ({ ...m, nom: String(d.get(`m_${m.cle}`) || '').trim() || m.nom })) }); },
  services: async () => { const l = servicesValides(services.map((s) => ({ ...s, nom: s.nom.trim() }))); await garderReglages({ services: l }); services = null; },
  conges: async (d) => {
    const debuts = d.getAll('f_debut'), fins = d.getAll('f_fin'), fermetures = d.getAll('f_nom').map((nom, i) => ({ nom: nom.trim() || 'Fermé', debut: debuts[i], fin: fins[i] || debuts[i] })).filter((x) => x.debut).sort((x, y) => x.debut.localeCompare(y.debut));
    if (fermetures.some((x) => x.fin < x.debut)) { dire('Une fermeture se termine avant de commencer.', 'error'); return false; }
    await garderReglages({ conges: { regle: d.get('regle') || 'normes', paques: d.get('paques') || 'vendredi', vacances: d.has('vacances'), fermetures } });
  },
  avis: (d) => garderReglages({ avis_courriel: d.getAll('avis') }),
  objectifs: (d) => garderReglages(Object.fromEntries([...d].map(([k, v]) => [k, nombre(v)]))),
  conditions: async (d) => {
    const payer = d.get('paiement_texte')?.trim();
    d.delete('paiement_texte');
    if (payer !== undefined && payer !== (S.reglages.paiement_texte || '')) await garderConsignes({ texte: payer });
    await garderReglages({ ...Object.fromEntries([...d].map(([k, v]) => [k, ['no_tps', 'no_tvq'].includes(k) ? v.trim() : nombre(v)])) });
  },
  soumissions: async (d) => {
    const lien = d.get('avis_lien').trim();
    if (lien && !/^https:\/\/\S+$/.test(lien)) { dire('Le lien d’avis doit commencer par https://', 'error'); return false; }
    const avec = d.has('avec_depot'), pct = nombre(d.get('depot')), jours = Math.round(nombre(d.get('validite')));
    if (avec && !(pct > 0 && pct <= 100)) { dire('Inscrivez le pourcentage du dépôt, entre 1 et 100, ou décochez la case.', 'error'); return false; }
    if (!(jours >= 1 && jours <= 365)) { dire('La validité va de 1 à 365 jours.', 'error'); return false; }
    await garderReglages({ conditions: d.get('conditions').trim(), relance_auto: d.has('relance_auto'), avis_lien: lien, depot: avec ? pct : 0, validite: jours });
  },
  styles: (d) => garderReglages({ style_soumission: d.get('style_soumission') || 'detaillee' }),
  apparence: async (d) => {
    const v = Object.fromEntries(['logo', 'photo', 'couleur', 'accent', 'ecriture'].map((k) => [k, String(d.get(k) || '')]));
    Object.assign(S.compagnie, await outils.base.garderCompagnie(S.compagnie.id, v));
    outils.habiller();
  },
  produits: async (d) => {
    for (const a of S.articles.filter((x) => !x.service && d.has(`p_nom_${x.id}`))) { const nom = d.get(`p_nom_${a.id}`).trim(), prix = nombre(d.get(`p_prix_${a.id}`)); if (nom && (nom !== a.nom || prix !== nombre(a.prix))) await garder('articles', { id: a.id, nom, prix }); }
    dessiner();
  },
  compagnie: async (d) => {
    const fc = document.querySelector('#p-reglages [data-form=compagnie]').elements;
    if (!coordonneesBonnes(fc.courriel, fc.telephone)) return false;
    const v = Object.fromEntries([...d].filter(([, x]) => typeof x === 'string').map(([k, x]) => [k, x.trim()]));
    Object.assign(S.compagnie, await outils.base.garderCompagnie(S.compagnie.id, v));
    outils.habiller();
  }
};
const CARTES = { offerts: ['mes-services', 'services'], facturation: ['facturation', 'conditions'], textes: ['mes-conditions', 'soumissions'] };
export function ouvrir(id) { services = null; preparation = id === 'mes-services'; viser = CARTES[id] || null; if (viser) [onglet] = viser; else if ([...SECTIONS, ...PREPARER].some(([c]) => c === id)) onglet = id; else onglet = 'accueil'; }
export function demarrer(fournis) {
  outils = fournis;
  demarrerServices(fournis, zone);
  zone.addEventListener('change', async (ev) => {
    if (ev.target.id === 'metier-depart') { const m = ev.target.value; ev.target.value = ''; if (m) essayer(() => ajouterMetier(m)); return; }
    if (ev.target.name === 'style_soumission') return apercuStyle();
    if (ev.target.name === 'avec_depot') { zone.querySelector('[data-pct-depot]').hidden = !ev.target.checked; return; }
    if (ev.target.name === 'regle') { zone.querySelector('[data-paques]').hidden = ev.target.value !== 'normes'; return; }
    const web = ev.target.closest('#formulaire-web');
    if (web) { const l = adresseWeb(ev.target.value ? `&source=${ev.target.value}` : ''); web.querySelector('input').value = l; web.querySelector('a').href = l; return; }
    const boite = ev.target.type === 'file' && ev.target.closest('[data-image]'), fichier = ev.target.files?.[0];
    if (!boite || !fichier) return;
    try {
      const texte = await imageEnTexte(fichier, ...(boite.dataset.image === 'logo' ? [480, 240, true] : [1200, 800]));
      boite.querySelector('input[type=hidden]').value = texte; boite.querySelector('.vue').innerHTML = `<img src="${e(texte)}" alt="">`;
      apercu();
    } catch { dire('Cette image ne peut pas être lue. Choisissez un PNG ou un JPG.', 'error'); }
    ev.target.value = '';
  });
  zone.addEventListener('input', (ev) => { if (ev.target.dataset.i) services[ev.target.dataset.i].nom = ev.target.value; else if (ev.target.closest('[data-form=apparence]')) apercu(); else part(); });
  zone.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (b?.dataset.reglage) {
      onglet = b.dataset.reglage;
      for (const x of zone.querySelectorAll('[data-volet]')) x.hidden = x.dataset.volet !== onglet;
      if (enPreparation()) for (const x of zone.querySelectorAll('[role=tab]')) x.setAttribute('aria-selected', x === b);
      else entete();
      return scrollTo(0, 0);
    }
    if (b?.dataset.copier) {
      const lien = b.closest('#formulaire-web').querySelector('input').value, texte = b.dataset.copier === 'lien' ? lien : `<iframe src="${lien}&integre" title="Demande de soumission" style="width:100%;height:820px;border:0"></iframe>`;
      navigator.clipboard.writeText(texte).then(() => dire(b.dataset.copier === 'lien' ? 'Lien copié.' : 'Code copié : collez-le dans une page de votre site.'), () => dire('La copie est bloquée. Sélectionnez le lien et copiez-le.', 'error'));
    }
    if (b?.id === 'verif-recommencer') { codeParti = ''; return dessiner(); }
    if (b?.id === 'lire-marque') {
      const f = b.closest('form'), x = f.elements;
      return ouvrirMarque({ appeler: (corps) => outils.base.appelClient({ compagnie: S.compagnie.id, ...corps }), site: x.site.value, actuel: { nom: x.nom.value, logo: image(x.logo.value), couleur: x.couleur.value, accent: x.accent.value }, choisir: (v) => {
        x.couleur.value = v.couleur; x.accent.value = v.accent; if (!x.site.value.trim()) x.site.value = v.site;
        if (v.logo) { x.logo.value = v.logo; x.logo.parentElement.querySelector('.vue').innerHTML = `<img src="${e(v.logo)}" alt="">`; }
        apercu(); f.requestSubmit();
      } });
    }
    if (b?.id === 'service-plus' || b?.dataset.fiche) { const nommes = () => { services = null; dessiner(); }; return ouvrirService(services, b.dataset.fiche ? services[b.dataset.fiche] : null, nommes); }
    if (b?.dataset.retirerProduit) { const a = S.articles.find((y) => y.id === b.dataset.retirerProduit); confirmer('Retirer ce produit ?', `« ${a?.nom} » ne sera plus proposé. Vos soumissions ne changent pas.`, 'Retirer').then((oui) => oui && essayer(async () => { await retirer('articles', a.id); dessiner(); })); }
    if (b?.dataset.retirerModele) { const m = (S.reglages.modeles || []).find((y) => y.cle === b.dataset.retirerModele); confirmer('Retirer ce modèle ?', `« ${m?.nom} » ne sera plus proposé. Vos soumissions ne changent pas.`, 'Retirer').then((oui) => oui && essayer(async () => { await garderReglages({ modeles: S.reglages.modeles.filter((y) => y !== m) }); dessiner(); })); return; }
    if (b?.id === 'fermeture-plus') { $('fermetures').insertAdjacentHTML('beforeend', ligneFermeture()); $('fermetures').lastElementChild.querySelector('input').focus(); }
    if (b && 'retirerFermeture' in b.dataset) b.closest('.ligne-fermeture').remove();
    if (b?.dataset.vider) { const x = b.closest('[data-image]'); x.querySelector('input[type=hidden]').value = ''; x.querySelector('.vue').innerHTML = ''; b.remove(); apercu(); }
    if (b?.dataset.retirer) { services[b.dataset.retirer].nom = ''; b.closest('.ligne-service').remove(); }
  });
  zone.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const nom = ev.target.dataset.form, b = ev.target.querySelector('[type=submit]');
    b.disabled = true;
    // Lu avant d'enregistrer : la dernière étape doit, elle aussi, ramener au guide
    const neuf = compteNeuf() && !pretePourVendre();
    let garde;
    const ok = await essayer(async () => { garde = await envois[nom](new FormData(ev.target)); });
    b.disabled = false;
    if (ok && garde !== false) await suite(nom, ev.target, b, neuf);
  });
}
