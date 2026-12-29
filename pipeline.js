// Pipeline : repris du portail Korpo (js/56-pipeline.js), un par entreprise cliente.
// Valeur par colonne, prochaine activité sur chaque carte, barre d'étapes dans la
// fiche, « Perdu » avec sa raison. Les données passent toutes par base.js.
import { argent, argentCents, totauxSoumission, totauxFacture, STATUTS, ymd as localYmd, plusJours, nombre, ouvrable, venteLead, annulerVente as sansVente, ancienClient } from './calcul.js';
import { $, e, choix, champAdresse, dire as toast, essayer, coordonneesBonnes, fenetre, confirmer, ico, tel as chiffres, boutonRetour, listesFiltre } from './outils.js';
import { S, relire, retirer, fichiers, avecProduction, estVendeur, planifie } from './donnees.js';
import { SUR_PLACE } from './doc/messages.js';
import { boiteQuestion, questionOuverte, resumeSuivi, traces, zoneEnvoi } from './envois.js';

const BASE = [['nouveau', 'Nouveau'], ['appele', 'Appelé'], ['rendez_vous', 'Rendez-vous'], ['formation', 'Soumission'], ['service', 'Gagné'], ['perdu', 'Perdu']];
let base, compagnie, profil, outils = {}; // fournis par app.js
const depart = BASE;
let OFFRE = []; // les services de l'entreprise, choisis dans Réglages : [clé, nom]
const refuse = (erreur, texte) => { console.error(erreur); toast(texte, 'error'); };
let ETAPES = BASE, COLONNES = BASE.slice(0, -1); // les perdus ont leur propre vue
const ajoutee = (cle) => cle.startsWith('x_'); // colonne créée par l'entreprise
let renommage = false;
function placerTitres(lignes) {
  ETAPES = depart.map(([c, n]) => [c, lignes.find((t) => t.etape === c)?.nom || n]);
  const plus = lignes.filter((t) => ajoutee(t.etape)).sort((a, b) => a.rang - b.rang).map((t) => [t.etape, t.nom]);
  ETAPES.splice(ETAPES.findIndex(([c]) => c === 'service'), 0, ...plus);
  COLONNES = ETAPES.slice(0, -1);
}

async function ajouterColonne() {
  const cle = `x_${Date.now().toString(36)}`;
  try { await base.garderEtape({ compagnie_id: compagnie.id, etape: cle, nom: 'Nouvelle colonne', rang: Date.now() }); } catch (x) { return refuse(x, 'La colonne n’a pas été ajoutée.'); }
  await renderPipeline();
  const titre = $('pipe-kanban').querySelector(`[data-renommer="${cle}"]`); // le titre se tape tout de suite
  if (titre) { titre.scrollIntoView({ block: 'nearest', inline: 'center' }); renommer(titre); }
}

async function retirerColonne(cle) {
  try {
    // On relit la base : un lead a pu y entrer depuis l’affichage
    if ((await base.lire('leads', compagnie.id)).some((l) => l.etape === cle)) return toast('Déplacez d’abord les clients de cette colonne.', 'error');
    await base.retirerEtape(compagnie.id, cle);
  } catch (x) { return refuse(x, 'La colonne n’a pas été retirée.'); }
  toast('Colonne retirée ✓');
  await renderPipeline();
}

function renommer(bouton) {
  const cle = bouton.dataset.renommer, avant = ETAPES.find(([c]) => c === cle)[1];
  const champ = Object.assign(document.createElement('input'), { value: avant, maxLength: 30, className: 'kx-pipe-renommer' });
  champ.setAttribute('aria-label', 'Titre de la colonne');
  renommage = true;
  bouton.replaceWith(champ);
  champ.select();
  let fini = false;
  const finir = async (garder) => {
    if (fini) return;
    fini = true;
    renommage = false;
    const nom = champ.value.trim();
    if (garder && nom && nom !== avant) {
      const rang = lignesEtapes.find((t) => t.etape === cle)?.rang || 0;
      try { await base.garderEtape({ compagnie_id: compagnie.id, etape: cle, nom, rang }); toast('Titre enregistré ✓'); } catch (x) { refuse(x, 'Le titre n’a pas été enregistré.'); }
    }
    await renderPipeline();
  };
  champ.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') finir(true);
    if (ev.key === 'Escape') { ev.stopPropagation(); finir(false); }
  });
  champ.addEventListener('blur', () => finir(true));
}
const ACTIVITES = ['Appel', 'Rencontre', 'Visite sur place', 'Prise de mesures', 'Préparer la soumission', 'Courriel', 'Texto', 'Relance', 'Suivi après les travaux'];
const SOURCES = ['Publicité Meta', 'Publicité Google', 'Référence', 'Site web', 'Porte-à-porte', 'Appel direct', 'Autre'];
const MAX_CARTES = 100; // au-delà, la recherche est plus utile qu'une longue colonne
const INACTIF = 14; // jours sans modification avant de signaler la carte
const jour = (d) => new Date(d).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' });
const jours = (d) => Math.max(0, Math.floor((Date.now() - new Date(d || Date.now())) / 864e5));
// Deux montants qu'on n'additionne jamais : ce qui se paie une fois (valeur) et ce qui revient chaque mois (mensuel)
const somme = (liste, champ = 'valeur') => liste.reduce((t, l) => t + Number(l[champ] || 0), 0);
const montants = (unique, mensuel) => [Number(unique) || !Number(mensuel) ? argent(unique) : '', Number(mensuel) ? `${argent(mensuel)}/mois` : ''].filter(Boolean).join(' · ');
const nomEtape = (c) => ETAPES.find(([x]) => x === c)?.[1] || 'Étape retirée';
let leads = [], soumissions = [], lignesEtapes = [], glisse = null, vue = 'cours';
let ouvert = null, perte = false, filtre = 'tout', onglet = 'note', occupe = false; // page d’un client
const brouillons = {}; // note commencée, gardée quand la page se redessine

// La prochaine activité : en retard, aujourd'hui, plus tard, ou aucune (à corriger)
function activite(l) {
  if (l.etape === 'perdu') return ['perdu', l.perdu_raison || 'Raison non précisée'];
  if (!l.relance_le) return l.etape === 'service' ? ['faite', ancienClient(l) ? 'Ancien client' : 'Client en service'] : ['manque', 'Aucune activité prévue'];
  const aujourdhui = localYmd(new Date()), quoi = l.activite || 'Relance';
  if (l.relance_le < aujourdhui) return ['retard', `${quoi} en retard · ${jour(l.relance_le + 'T12:00:00')}`];
  if (l.relance_le === aujourdhui) return ['jour', `${quoi} aujourd’hui${heureDite(l.relance_heure)}`];
  return ['prevue', `${quoi} · ${jour(l.relance_le + 'T12:00:00')}${heureDite(l.relance_heure)}`];
}
const aFaire = (l) => !['service', 'perdu'].includes(l.etape) && ['retard', 'jour'].includes(activite(l)[0]);
const stagne = (l) => !['service', 'perdu'].includes(l.etape) && jours(l.maj_le) >= INACTIF;

const options = (choisie) => ETAPES.map(([c, n]) => `<option value="${c}"${c === choisie ? ' selected' : ''}>${e(n)}</option>`).join('');

function carte(l) {
  const [etat, texte] = activite(l);
  return `<article class="kx-pipe-carte${stagne(l) ? ' stagne' : ''}" draggable="true" data-id="${e(l.id)}">
    <button type="button" data-ouvrir><b>${e(l.entreprise)}</b>
      <small>${e([l.contact, l.telephone].filter(Boolean).join(' · ') || 'Aucune coordonnée')}</small>
      <span class="bas"><strong>${montants(l.valeur, l.mensuel)}</strong><small>${stagne(l) ? `Inactif ${jours(l.maj_le)} j` : `${jours(l.etape_depuis)} j à cette étape`}</small></span>
      ${OFFRE.some(([c]) => interesse(l, c)) ? `<span class="offre">${OFFRE.filter(([c]) => interesse(l, c)).map(([c, n]) => `<i${vendu(l, c) ? ' class="vendu"' : ''}>${vendu(l, c) ? '✓ ' : ''}${e(n)}</i>`).join('')}</span>` : ''}
      <em class="${etat}">${etat === 'perdu' ? '<i class="bulle-perdu">Perdu</i> ' : ''}${e(texte)}</em>${dernierDocument(l)}${l.ne_pas_appeler ? '<small class="stop">Ne plus appeler</small>' : ''}</button>
    <select aria-label="Déplacer ${e(l.entreprise)}">${options(l.etape)}</select>
  </article>`;
}

// ---------- La page d'un client : tout ce qui s'est passé depuis le début ----------
const quand = (d) => new Date(d).toLocaleString('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const ONGLETS = [['note', 'Note', 'crayon'], ['appel', 'Appel', 'telephone'], ['rdv', 'Rendez-vous', 'calendrier']];
const FILTRES = [['tout', 'Tout'], ['document', 'Soumissions'], ['activite', 'Activités'], ['appel', 'Appels'], ['courriel', 'Courriels'], ['note', 'Notes'], ['changement', 'Changements']];
const TITRES = { note: 'Note', courriel: 'Courriel', texto: 'Texto', recherche: 'Recherche en ligne sur l’entreprise' };
const lier = (t) => e(t).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);

const famille = (h) => (['etape', 'creation', 'modif'].includes(h.type) ? 'changement' : h.type === 'soumission' ? 'document' : h.type === 'recherche' ? 'note' : h.type === 'texto' ? 'courriel' : h.type || 'note');

// Jours passés à chaque étape, d'après les changements inscrits à l'historique
function dureeEtapes(l) {
  const passages = (l.historique || []).filter((h) => h.etape);
  if (!passages.length) return { [l.etape]: jours(l.etape_depuis) };
  const total = {};
  passages.forEach((h, i) => {
    const fin = passages[i + 1] ? new Date(passages[i + 1].le) : new Date();
    total[h.etape] = (total[h.etape] || 0) + Math.max(0, Math.floor((fin - new Date(h.le)) / 864e5));
  });
  return total;
}

// ---------- Les soumissions du client : préparées et suivies d'ici ----------
const soumissionsDe = (l) => soumissions.filter((x) => x.lead_id === l.id).sort((a, b) => b.numero - a.numero);
// La trace dans l'historique vient directement du suivi du document : elle ne peut pas diverger
const tracesSoumission = (l) => soumissionsDe(l).flatMap((x) => [{ le: x.cree_le, par: compagnie.nom, mot: 'préparée', texte: '' }, ...traces('soumission', x)].map((y) => ({ le: y.le, par: y.par || 'Client', type: 'soumission', texte: `Soumission n° ${x.numero} · ${y.mot}${y.texte ? ` : ${y.texte}` : ''}` })));

function blocSoumissions(l) {
  const toutes = soumissionsDe(l);
  return `<section class="kx-pipe-bloc kx-pipe-entente"><h3>Soumissions</h3>
    ${toutes.map((x) => `<div ${zoneEnvoi('soumission', x.id)}><button type="button" class="doc-lien" data-soumission="${e(x.id)}"><b>N° ${e(x.numero)} · ${argentCents(totauxSoumission(x).total)}</b><small>${[STATUTS[x.statut] || e(x.statut), e(resumeSuivi('soumission', x))].filter(Boolean).join(' · ')}</small></button>${boiteQuestion(questionOuverte('soumission', x.id))}<button type="button" class="ui-btn ui-btn-ghost" data-envoi="voir">Voir la page du client</button></div>`).join('') || '<p>Aucune soumission pour ce client.</p>'}
    <div class="kx-pipe-avenir"><button type="button" data-soumission="nouvelle">+ Préparer une soumission</button></div></section>`;
}

// Les factures du client passent par ses chantiers. Le vendeur n'a pas accès à l'argent.
const facturesDe = (l) => (S.factures || []).filter((f) => S.chantiers.find((c) => c.id === f.chantier_id)?.lead_id === l.id).sort((a, b) => b.numero - a.numero);
const ETATS_FACTURE = { brouillon: 'Brouillon', envoyee: 'Envoyée', payee: 'Payée', annulee: 'Annulée' };
function blocFactures(l) {
  if (estVendeur() || !avecProduction()) return '';
  const toutes = facturesDe(l);
  return `<section class="kx-pipe-bloc kx-pipe-factures"><h3>Factures</h3>
    ${toutes.map((f) => `<button type="button" class="doc-lien" data-facture="${e(f.id)}"><b>N° ${e(f.numero)} · ${argentCents(totauxFacture(f).total)}</b><small>${e(ETATS_FACTURE[f.statut] || f.statut)}</small></button>`).join('') || '<p class="aide">Aucune facture pour ce client.</p>'}</section>`;
}

function dernierDocument(l) {
  const s = soumissionsDe(l)[0];
  return (s ? `<small class="ent">Soumission : ${STATUTS[s.statut] || e(s.statut)}</small>` : '');
}

const veut = (l, s) => (l.services || []).includes(s);
const vendu = (l, s) => (l.services_vendus || []).includes(s);
const interesse = (l, s) => veut(l, s) || vendu(l, s);
function services(l) {
  if (!OFFRE.length) return '<div class="kx-pipe-services"><h4>Services</h4><p>Ajoutez vos services dans Réglages pour les suivre ici.</p></div>';
  const boutons = OFFRE.map(([c, n]) => {
    const etat = (quoi, titre, oui) => `<button type="button" data-service="${c}" data-etat="${quoi}" aria-pressed="${oui}">${titre}</button>`;
    return `<div class="ligne"><span>${e(n)}</span>${etat('interesse', 'Intéressé', interesse(l, c) && !vendu(l, c))}${etat('vendu', 'Vendu', vendu(l, c))}</div>`;
  }).join('');
  return `<div class="kx-pipe-services"><h4>Services</h4><div class="choix">${boutons}</div></div>`;
}

// Une seule ligne par sujet (un service, un montant) : le nouveau changement remplace l'ancien
const sansSujet = (l, sujet) => ({ ...l, historique: (l.historique || []).filter((h) => h.sujet !== sujet) });

function basculerService(cle, etat, l) {
  const nomDe = OFFRE.find(([c]) => c === cle)[1];
  const avant = l.services || [], ventes = l.services_vendus || [], sans = (liste) => liste.filter((s) => s !== cle);
  let services, vendus, texte;
  if (etat === 'vendu') {
    const oui = !ventes.includes(cle);
    vendus = oui ? [...ventes, cle] : sans(ventes);
    services = [...sans(avant), cle];
    texte = oui ? `Service vendu : ${nomDe}` : `Vente retirée : ${nomDe}`;
  } else {
    // « Intéressé » sur un service vendu le ramène à intéressé ; un second clic le retire
    const retire = avant.includes(cle) && !ventes.includes(cle);
    services = retire ? sans(avant) : [...sans(avant), cle];
    vendus = sans(ventes);
    texte = `Service ${retire ? 'retiré' : 'en intérêt'} : ${nomDe}`;
  }
  const champs = { services, services_vendus: vendus };
  let historique = trace(sansSujet(l, `service:${cle}`), texte, 'modif', { sujet: `service:${cle}` });
  // Un service vendu fait du lead un client
  if (vendus.includes(cle) && !ventes.includes(cle) && l.etape !== 'service') {
    Object.assign(champs, { etape: 'service', etape_depuis: new Date().toISOString(), perdu_raison: '' });
    historique = trace({ ...l, historique }, `Déplacé vers « ${nomEtape('service')} »`, 'etape', { etape: 'service' });
  }
  return uneFois(async () => { if ((await enregistrer(l.id, { ...champs, historique })) && champs.etape) planifierVente(l); });
}

// ---------- Modèles de relance ----------
// Champs remplis avec la fiche : {prenom}, {entreprise}, {compagnie}, {moi}, {numero}, {courriel}, {date}.
const SIGNATURE = '\n\n{moi}\n{compagnie}\n{numero}\n{courriel}\n\nPour ne plus recevoir nos courriels, répondez simplement STOP.';
const PREMIER_CLIENT = `- Quels travaux aimeriez-vous faire ?\n- À quelle adresse ?\n- Pour quand les prévoyez-vous ?`;
const MODELES = [
  { cle: 'c1', nom: 'Courriel 1 · premier contact (jour 1)', objet: '{compagnie} : suite à votre demande', texte: 'Bonjour {prenom},\n\nJ’espère que vous allez bien !\n\nJe me présente : {moi}, de {compagnie}. Nous avons récemment reçu une demande de votre part et il me fera plaisir de vous aider dans vos démarches.\n\nPour commencer, j’aurais quelques questions :\n\n{questions}\n\nChez {compagnie}, on mise sur le meilleur service possible. Acceptez-vous qu’on vous téléphone ? Si oui, préférez-vous en journée ou en soirée ?\n\nMerci pour votre intérêt, au plaisir de vous parler !' },
  { cle: 'c2', nom: 'Courriel 2 · petit suivi (jour 6)', objet: 'Petit suivi pour {entreprise}', texte: 'Bonjour {prenom},\n\nIci {moi}, de {compagnie}. J’aimerais faire un petit suivi avec vous, puisque nous n’avons pas encore eu la chance de nous parler.\n\nEst-ce que votre projet est toujours d’actualité ? Si oui, quel est le meilleur moyen de vous joindre : téléphone, texto ou courriel ?\n\nN’hésitez pas à m’écrire ici même ou par texto au {numero}.' },
  { cle: 'c3', nom: 'Courriel 3 · êtes-vous là ? (jour 11)', objet: 'Êtes-vous là ?', texte: 'Bonjour {prenom},\n\nNous avons tenté de vous joindre à quelques reprises par courriel, texto et téléphone. J’espère avoir la chance de vous parler bientôt.\n\nSinon, je vous invite à communiquer avec moi directement par courriel ou au {numero}.\n\nEn attente de vos nouvelles, afin de bien vous conseiller pour {entreprise}.' },
  { cle: 'c4', nom: 'Courriel 4 · prochaine étape (jour 14)', objet: 'À partir de maintenant, quelle est la prochaine étape ?', texte: 'Bonjour {prenom},\n\nMalheureusement, depuis plus d’une semaine, je n’arrive pas à vous joindre au sujet de {entreprise}.\n\nSi le projet est toujours en vigueur, n’hésitez pas à me contacter.' },
  { cle: 'c5', nom: 'Courriel 5 · à la prochaine (jour 28)', objet: 'À la prochaine !', texte: 'Bonjour {prenom},\n\nJe suis sûr que nous aurons l’occasion de nous parler un jour, mais pour le moment nous allons fermer votre demande.\n\nCe n’est pas un au revoir, mais un à la prochaine. Que ce soit aujourd’hui ou demain, il nous fera plaisir de vous rencontrer.' },
  { cle: 'rv', nom: 'Texto · confirmation de rendez-vous', texto: true, objet: '', texte: '{compagnie} : rappel de votre rendez-vous avec {moi} le {date}.\n\nPour confirmer, répondez CONFIRMER. Pour annuler ou déplacer, répondez ANNULER.\n\nAu plaisir de vous rencontrer !' }
];
// Ceux du CRM, puis ceux que l'entreprise a écrits (ils ont déjà leur signature)
const tris = { responsable: '', service: '', source: '' };
const passe = (l) => (!tris.responsable || l.responsable === tris.responsable) && (!tris.service || interesse(l, tris.service)) && (!tris.source || l.source === tris.source);
const valeurs = (champ) => [...new Set(leads.map((l) => l[champ]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')).map((v) => [v, v]);
function dessinerTris() {
  const zone = $('pipe-filtres');
  zone.innerHTML = listesFiltre(tris, [['responsable', 'Tous les représentants', valeurs('responsable')], ['service', 'Tous les services', OFFRE], ['source', 'Toutes les sources', valeurs('source')]]);
  zone.onchange = (ev) => { tris[ev.target.dataset.tri] = ev.target.value; dessiner(); };
}
const tousModeles = () => [...MODELES, ...(S.reglages.messages || []).map((m) => ({ ...m, propre: true }))];
// Les modèles livrés avec le CRM, signature comprise : on peut les adapter et les garder à son nom
export const modelesPrets = () => MODELES.map((m) => ({ ...m, nom: m.nom.replace(/^.*? · (.)/, (_, c) => c.toUpperCase()), texte: m.texto ? m.texte : m.texte + SIGNATURE }));
const numero = () => localStorage.getItem('crm_pipe_numero') || compagnie.telephone || '';

const servicesDe = (l) => servicesValides(S.reglages.services).filter((s) => (l.services || []).includes(s.cle)).map((s) => s.nom).join(', ');
function remplir(gabarit, l) {
  if (!String(l.contact || '').trim()) gabarit = gabarit.replace('Bonjour {prenom}', 'Bonjour');
  const champs = {
    prenom: String(l.contact || '').trim().split(/\s+/)[0] || '[prénom]', entreprise: l.entreprise || '[nom du client]', questions: PREMIER_CLIENT,
    nom: l.contact || l.entreprise || '[nom du client]', adresse: l.adresse || '[adresse]', telephone: l.telephone || '[téléphone du client]', courriel_client: l.courriel || '[courriel du client]',
    service: servicesDe(l) || '[service]', montant: Number(l.valeur) ? argent(l.valeur) : '[montant]', representant: l.responsable || '[représentant]', compagnie: compagnie.nom, moi: profil.nom || '[votre nom]',
    numero: numero() || '[votre numéro]', courriel: profil.courriel || '[votre courriel]',
    date: l.relance_le ? new Date(l.relance_le + 'T12:00:00').toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }) : '[date du rendez-vous]'
  };
  return gabarit.replace(/\{(\w+)\}/g, (tout, c) => champs[c] ?? tout);
}

// ---------- Écrire au client : une vraie fenêtre, plein écran au téléphone ----------
const textoDirect = () => Boolean(S.branchements?.textos.envoie), gmailDirect = () => Boolean(S.branchements?.gmail?.actif);
const CROCHETS = /\[[^\]]+\]/;
const lienEnvoi = (l, sms, adresse, objet, texte) => (sms
  ? `sms:${chiffres(l.telephone)}?&body=${encodeURIComponent(texte)}`
  : `mailto:${encodeURIComponent(adresse).replace('%40', '@')}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(texte)}`);

export function ecrire(l, genre) {
  if (!l || l.ne_pas_appeler) return null;
  const sms = genre === 'texto', direct = sms ? textoDirect() : gmailDirect(), gmail = S.branchements?.gmail, cle = `${l.id}:${genre}`;
  const liste = tousModeles().filter((m) => Boolean(m.texto) === sms);
  // Pendant la relance, le prochain courriel de la cadence est déjà rempli
  const suivant = sms || !enRelance(l) ? '' : liste.find((m) => !(l.historique || []).some((h) => h.modele === m.cle))?.cle || '';
  const contenu = (c) => { const m = liste.find((x) => x.cle === c); return { modele: c, objet: m ? remplir(m.objet, l) : '', texte: remplir((m ? m.texte : 'Bonjour {prenom},\n\n') + (sms || m?.propre ? '' : SIGNATURE), l) }; };
  const depuis = brouillons[cle] || contenu(suivant);
  const f = fenetre(`<form class="kx-message" autocomplete="off" novalidate>
    <header><h3>${sms ? 'Nouveau texto' : 'Nouveau courriel'}</h3><button type="button" data-fermer aria-label="Fermer">✕</button></header>
    <div class="corps">
      <div class="ligne"><span>À</span>${sms ? `<b>${e(l.contact || l.entreprise)}</b><small>${e(l.telephone)}</small>` : l.courriel ? `<b>${e(l.contact || l.entreprise)}</b><small>${e(l.courriel)}</small>` : '<input name="adresse" type="email" inputmode="email" maxlength="160" placeholder="Courriel du client" aria-label="Courriel du client">'}</div>
      ${direct ? `<div class="ligne"><span>De</span><small>${e(sms ? S.branchements.textos.numero || compagnie.nom : gmail.adresse)}</small></div>` : ''}
      <label class="ligne"><span>Modèle</span><select name="modele"><option value="">Message libre</option>${liste.map((m) => `<option value="${e(m.cle)}"${m.cle === depuis.modele ? ' selected' : ''}>${e(m.nom.replace(/^.*? · (.)/, (_, c) => c.toUpperCase()))}</option>`).join('')}</select></label>
      ${sms ? '' : `<label class="ligne"><span>Objet</span><input name="objet" maxlength="200" placeholder="De quoi s’agit-il ?" value="${e(depuis.objet)}"></label>`}
      <textarea name="texte" maxlength="${sms ? 640 : 3000}" aria-label="Message" placeholder="Écrivez votre message">${e(depuis.texte)}</textarea>
    </div>
    <footer>${direct ? `<button type="submit" class="envoyer">${ico('envoi')} ${sms ? 'Envoyer le texto' : 'Envoyer le courriel'}</button>`
    : `<a class="envoyer" data-ouvrir>${sms ? 'Ouvrir dans mes textos' : 'Ouvrir dans ma messagerie'}</a><button type="submit" class="fait">C’est envoyé, l’inscrire au dossier</button>`}
      ${!direct && !sms && (gmail?.offert || gmail?.outlook) ? '<p>Pour envoyer d’ici sans changer d’application, connectez votre courriel dans ' + (estVendeur() ? 'votre compte, en haut à droite' : 'la page Automatisations') + '.</p>' : ''}</footer>
  </form>`, 'message');
  const form = f.querySelector('form'), x = form.elements, bouton = form.querySelector('.envoyer');
  // Le clavier du téléphone ne doit pas cacher le bouton d'envoi
  const vue = window.visualViewport, ajuster = () => { f.style.setProperty('--vue', `${vue.height}px`); f.style.setProperty('--haut', `${vue.offsetTop}px`); };
  if (vue) { ajuster(); vue.addEventListener('resize', ajuster); vue.addEventListener('scroll', ajuster); f.addEventListener('close', () => { vue.removeEventListener('resize', ajuster); vue.removeEventListener('scroll', ajuster); }); }
  const lire2 = () => ({ modele: x.modele.value, objet: x.objet?.value.trim() || '', texte: x.texte.value.trim(), adresse: (l.courriel || x.adresse?.value || '').trim() });
  const pret = () => {
    const v = lire2(), manque = !sms && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.adresse) ? [x.adresse, 'Inscrivez le courriel du client.'] : !sms && !v.objet ? [x.objet, 'Écrivez un objet.'] : !v.texte ? [x.texte, 'Écrivez votre message.'] : null;
    if (manque) { toast(manque[1], 'error'); manque[0]?.focus(); return null; }
    // Un champ encore vide ne part pas tel quel : il est sélectionné, prêt à remplacer
    const champ = [x.objet, x.texte].find((c) => c && CROCHETS.test(c.value));
    if (champ) { const m = CROCHETS.exec(champ.value); toast(`Remplacez ${m[0]} avant d’envoyer.`, 'error'); champ.focus(); champ.setSelectionRange(m.index, m.index + m[0].length); return null; }
    return v;
  };
  const garder = () => { brouillons[cle] = { modele: x.modele.value, objet: x.objet?.value || '', texte: x.texte.value }; };
  form.addEventListener('input', (ev) => { if (ev.target !== x.modele) garder(); });
  x.modele.addEventListener('change', () => { const c = contenu(x.modele.value); if (x.objet) x.objet.value = c.objet; x.texte.value = c.texte; delete brouillons[cle]; });
  if (!direct) bouton.onclick = (ev) => { const v = pret(); if (!v) return ev.preventDefault(); bouton.href = lienEnvoi(l, sms, v.adresse, v.objet, v.texte); form.classList.add('ouvert'); };
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const v = pret(), b = form.querySelector('[type=submit]');
    if (!v || b.disabled) return;
    b.disabled = true;
    uneFois(async () => {
      if (!sms && !l.courriel && !(await enregistrer(l.id, { courriel: v.adresse }))) return;
      const l2 = leads.find((y) => y.id === l.id) || l;
      if (direct) {
        const r = await outils.base.appelClient(sms ? { action: 'texto', lead: l.id, texte: v.texte, modele: v.modele } : { action: 'courriel_lead', lead: l.id, objet: v.objet, texte: v.texte, modele: v.modele });
        if (!r.ok) return toast(r.erreur, 'error');
      } else if (!(await enregistrer(l.id, { historique: trace(l2, [v.objet, v.texte].filter(Boolean).join('\n'), genre, v.modele ? { modele: v.modele } : {}) }))) return;
      delete brouillons[cle];
      f.close();
      if (direct) await lire();
      toast(direct ? (sms ? 'Texto envoyé ✓' : `Courriel envoyé à ${v.adresse} ✓`) : 'Inscrit au dossier ✓');
      dessiner();
      outils.apresMessage?.();
    }).finally(() => { b.disabled = false; });
  };
  if (matchMedia('(hover: hover)').matches) (x.adresse || x.texte).focus();
  return f;
}

function blocSuite(l, etat, texte) {
  // Un client perdu n’a plus de prochaine action : la raison est écrite en haut de sa fiche
  if (l.etape === 'perdu') return '';
  return `<section class="kx-pipe-bloc kx-pipe-conseil"><h3>Prochaine action</h3>
    ${!l.relance_le ? '<div class="kx-pipe-avenir demande"><p><b>Aucune activité prévue</b><small>Planifiez la suite pour ne pas oublier ce client.</small></p><button type="button" data-suite>Planifier</button></div>'
  : `${l.relance_note ? `<p class="aide" style="white-space:pre-wrap">${e(l.relance_note)}</p>` : ''}<div class="kx-pipe-avenir"><p class="kx-pipe-etat ${etat}">${e(texte)}</p>${l.relance_le ? '<button type="button" data-fait>Activité faite</button><button type="button" data-suite>Modifier</button><button type="button" data-deprevoir>Supprimer</button>' : ''}</div>`}</section>`;
}
const sansPrevu = (l) => {
  if (!l.relance_le) return l;
  const h = l.historique || [], marque = `prévu le ${jour(l.relance_le + 'T12:00:00')}`;
  const i = h.map((x) => x.type === 'activite' && String(x.texte).includes(marque)).lastIndexOf(true);
  return i < 0 ? l : { ...l, historique: h.filter((_, n) => n !== i) };
};
const dansJours = (n) => plusJours(localYmd(), Math.min(60, Math.max(0, Math.round(Number(n) || 0))));

// ---------- Appels : cadence, script, et le résultat noté en un clic ----------
let script = null, editeScript = false;
const CADENCE = { 1: 'courriel 1, appel et texto', 2: 'appel', 4: 'texto', 6: 'courriel 2', 8: 'appel', 11: 'appel, texto et courriel 3', 14: 'courriel 4', 16: 'appel et texto', 20: 'texto', 22: 'appel', 25: 'dernier texto et appel', 28: 'courriel 5, puis fermer la demande' };
const SCRIPT_CLIENT = 'Ouverture : « Bonjour {prenom}, ici {moi} de {compagnie}. Vous avez demandé de l’information ; avez-vous deux minutes ? »\nQuestions : quels travaux ? à quelle adresse ? pour quand ? d’autres soumissions en cours ?\n\nObjections\n• « Pas le temps » : « C’est justement pour ça qu’on appelle. Quel moment vous convient mieux ? »\n• « Envoyez-moi un courriel » : « Avec plaisir. Qu’est-ce qui vous intéresse le plus, pour vous envoyer la bonne information ? »\n• « C’est combien ? » : « Ça dépend des travaux. Après une visite rapide, je vous donne un prix clair par écrit. »\n• « J’ai déjà quelqu’un » : « Très bien. Voulez-vous une deuxième soumission pour comparer ? Elle est sans engagement. »';
const scriptDefaut = () => SCRIPT_CLIENT;
const jourCadence = (l) => jours(l.cree_le || l.historique?.[0]?.le) + 1;
const essais = (l) => (l.historique || []).filter((h) => ['appel', 'courriel', 'texto'].includes(h.type)).length;
const enRelance = (l) => ['nouveau', 'appele'].includes(l.etape);
function reperes(l) {
  if (!enRelance(l)) return '';
  const j = jourCadence(l), prevu = Object.keys(CADENCE).map(Number).filter((n) => n <= j).at(-1);
  return `Jour ${j} · ${essais(l)} essai${essais(l) > 1 ? 's' : ''} · cadence : ${CADENCE[prevu]}`;
}
// Sans réponse : la relance tombe au prochain jour de la cadence, sinon le lendemain
const prochaineRelance = (l) => {
  const j = jourCadence(l), suivant = enRelance(l) && Object.keys(CADENCE).map(Number).find((n) => n > j);
  return dansJours(suivant ? suivant - j : 1);
};
const heureDite = (h) => (h ? ` à ${h.replace(':', ' h ')}` : '');

function saisieAppel(l, tel) {
  if (l.ne_pas_appeler) return '<p class="kx-pipe-stop">Cette personne a demandé de ne plus être appelée.</p><div class="kx-pipe-avenir"><button type="button" data-reactiver>Elle accepte de nouveau les appels</button></div>';
  const texte = script || scriptDefaut();
  return `<form data-appel>
    <div class="kx-pipe-avenir">${tel ? `<a class="kx-pipe-composer" href="tel:${e(tel)}">${ico('telephone')} Appeler ${e(l.telephone)}</a>` : '<span>Ajoutez un téléphone à la fiche.</span>'}<small>${reperes(l)}</small></div>
    <details><summary>Script et objections</summary>
      ${editeScript ? `<textarea name="script" rows="10" maxlength="4000">${e(texte)}</textarea><button type="button" data-script="garder">Enregistrer le script</button>`
  : `<blockquote>${e(remplir(texte, l))}</blockquote>${estVendeur() ? '' : '<button type="button" data-script="modifier">Modifier le script</button>'}`}</details>
    <label>Compte rendu (facultatif)<textarea name="appel" rows="2" maxlength="1000">${e(brouillons[`${ouvert}:appel`] || '')}</textarea></label>
    <div class="kx-pipe-quand">${choix('date', 'quand', 'Pour le rappel ou la rencontre', dansJours(1))}${choix('heure', 'heure', 'Heure')}</div>${choixRepresentant(l)}
    <div class="kx-pipe-resultats">
      <button type="button" data-resultat="rien">Pas de réponse</button><button type="button" data-resultat="message">Message laissé</button>
      <button type="button" data-resultat="rappeler">Répondu · à rappeler</button><button type="button" data-resultat="rdv" class="bon">Rendez-vous pris</button>
      <button type="button" data-resultat="refus">Pas intéressé</button><button type="button" data-resultat="stop" class="perdre">Ne plus appeler</button>
    </div></form>`;
}

// Au rendez-vous, on dit qui y va : ce nom suit le client et s'affiche au calendrier
function choixRepresentant(l) {
  const noms = [...new Set([...S.membres.filter((m) => ['proprietaire', 'membre', 'vendeur'].includes(m.role)).map((m) => m.nom), l.responsable].filter(Boolean))];
  const choisi = l.responsable || profil.nom;
  return `<label>Représentant pour le rendez-vous<select name="representant">${noms.map((n) => `<option${n === choisi ? ' selected' : ''}>${e(n)}</option>`).join('')}</select></label>${noms.length < 2 ? '<p class="aide">Vous êtes la seule personne au bureau. Pour choisir un représentant, ajoutez-le dans Équipe.</p>' : ''}`;
}

// Un clic inscrit l'appel et fixe la suite, en une seule écriture
function noterAppel(quoi, l, form) {
  const d = new FormData(form), compteRendu = String(d.get('appel') || '').trim();
  const quand = String(d.get('quand') || ''), heure = String(d.get('heure') || '');
  if ((quoi === 'rappeler' || quoi === 'rdv') && !quand) return toast('Choisissez une date.', 'error');
  const resultat = quoi === 'rien' ? 'Pas de réponse' : quoi === 'message' ? 'Message laissé' : 'Répondu';
  const champs = { activite: 'Appel', relance_le: quand, relance_heure: heure };
  let etape = l.etape, suite = '';
  if (quoi === 'rien' || quoi === 'message') Object.assign(champs, { relance_le: prochaineRelance(l), relance_heure: '' });
  if (quoi === 'rappeler' && etape === 'nouveau') etape = 'appele';
  if (quoi === 'rdv' && d.get('representant')) champs.responsable = String(d.get('representant'));
  if (quoi === 'rdv') { champs.activite = 'Rencontre'; if (etape === 'nouveau' || etape === 'appele') etape = 'rendez_vous'; }
  if (quoi === 'refus' || quoi === 'stop') {
    etape = 'perdu';
    Object.assign(champs, { activite: '', relance_le: null, relance_heure: '', perdu_raison: quoi === 'stop' ? 'Ne plus appeler' : compteRendu || 'Pas intéressé' });
    if (quoi === 'stop') champs.ne_pas_appeler = true;
    suite = champs.perdu_raison;
  } else suite = `${champs.responsable ? `Attribué à ${champs.responsable}. ` : ''}${champs.activite} prévu le ${jour(champs.relance_le + 'T12:00:00')}${heureDite(champs.relance_heure)}`;
  const historique = trace(l, [compteRendu, suite].filter(Boolean).join('\n'), 'appel', { resultat, ...(quoi === 'rdv' ? { rdv: true } : {}) });
  if (etape !== l.etape) {
    Object.assign(champs, { etape, etape_depuis: new Date().toISOString() });
    historique.push({ le: new Date().toISOString(), par: profil.nom, type: 'etape', etape, texte: `Déplacé vers « ${nomEtape(etape)} »` });
  }
  return uneFois(async () => {
    const cle = `${l.id}:appel`, brouillon = brouillons[cle];
    delete brouillons[cle];
    if (!(await enregistrer(l.id, { ...champs, historique }))) { brouillons[cle] = brouillon ?? compteRendu; return dessiner(); }
    toast(`Noté : ${suite}`);
  });
}

async function garderScript(texte) {
  const voulu = texte.trim() || scriptDefaut();
  try { await base.garderReglages({ compagnie_id: compagnie.id, script: voulu }); } catch (x) { return refuse(x, 'Le script n’a pas été enregistré.'); }
  script = voulu;
  editeScript = false;
  dessiner();
}

// ---------- Rendez-vous : quand, qui y va et pourquoi ; le même représentant ne se retrouve pas à deux endroits sans le savoir ----------
const minutes = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const finDe = (x) => (x.relance_fin > x.relance_heure ? minutes(x.relance_fin) : minutes(x.relance_heure) + 60);
const jusqua = (x) => (x.relance_heure && x.relance_fin > x.relance_heure ? ` jusqu’à ${x.relance_fin.replace(':', ' h ')}` : '');
function conflitRdv(l, date, heure, qui, fin = '') {
  const x = heure && leads.find((y) => y.id !== l.id && SUR_PLACE.includes(y.activite) && y.etape !== 'perdu' && y.relance_le === date && y.responsable === qui && y.relance_heure && minutes(heure) < finDe(y) && minutes(y.relance_heure) < finDe({ relance_heure: heure, relance_fin: fin }));
  return x ? `${qui} a déjà un rendez-vous avec ${x.entreprise || x.contact}${heureDite(x.relance_heure)}${jusqua(x)} ce jour-là.` : '';
}
function saisieRdv(l, tel) {
  const prevu = SUR_PLACE.includes(l.activite) && l.relance_le, date = prevu ? l.relance_le : dansJours(1), heure = prevu ? l.relance_heure || '' : '', fin = prevu ? l.relance_fin || '' : '';
  return `<form data-prise>
    ${prevu ? `<p class="kx-pipe-rdv">${ico('calendrier')} Prévu le <b>${jour(`${l.relance_le}T12:00:00`)}${heureDite(l.relance_heure)}${jusqua(l)}</b>${l.responsable ? ` avec ${e(l.responsable)}` : ''}</p><div class="kx-pipe-avenir">${tel ? '<button type="button" data-ecrire="texto">Confirmer par texto</button>' : ''}${l.courriel && !l.ne_pas_appeler ? '<button type="button" data-ecrire="courriel">Confirmer par courriel</button>' : ''}</div>` : ''}
    <div class="kx-pipe-quand">${choix('date', 'quand', 'Date', date)}${choix('heure', 'heure', 'De', heure)}${choix('heure', 'fin', 'Jusqu’à', fin)}</div>${choixRepresentant(l)}
    <p class="aide">Lieu : ${l.adresse ? e(l.adresse) : 'ajoutez l’adresse dans Coordonnées'}</p>
    <label>Note pour le représentant (facultatif)<textarea name="rdv" rows="2" maxlength="1000" placeholder="Ce que le client veut voir, comment entrer…">${e(brouillons[`${ouvert}:rdv`] || '')}</textarea></label>
    <p class="aide mal" data-conflit role="status">${e(conflitRdv(l, date, heure, l.responsable || profil.nom, fin))}</p>
    <button type="submit">${prevu ? 'Changer le rendez-vous' : 'Fixer le rendez-vous'}</button></form>`;
}
function fixerRdv(l, d) {
  const quand = String(d.get('quand') || ''), heure = String(d.get('heure') || ''), note = String(d.get('rdv') || '').trim(), fin = String(d.get('fin') || '');
  if (!quand || !heure) return toast('Choisissez la date et l’heure.', 'error');
  if (fin && fin <= heure) return toast('L’heure de fin doit être après l’heure de début.', 'error');
  const champs = { activite: SUR_PLACE.includes(l.activite) ? l.activite : 'Rencontre', relance_le: quand, relance_heure: heure, relance_fin: fin, responsable: String(d.get('representant') || l.responsable || profil.nom) };
  const suite = `Rendez-vous le ${jour(`${quand}T12:00:00`)}${heureDite(heure)}${jusqua(champs)} avec ${champs.responsable}`;
  const historique = trace(sansPrevu(l), [suite, note].filter(Boolean).join('\n'), 'activite', { rdv: true });
  if (['nouveau', 'appele'].includes(l.etape)) {
    Object.assign(champs, { etape: 'rendez_vous', etape_depuis: new Date().toISOString() });
    historique.push({ le: new Date().toISOString(), par: profil.nom, type: 'etape', etape: 'rendez_vous', texte: `Déplacé vers « ${nomEtape('rendez_vous')} »` });
  }
  return uneFois(async () => {
    delete brouillons[`${l.id}:rdv`];
    if (!(await enregistrer(l.id, { ...champs, historique }))) { brouillons[`${l.id}:rdv`] = note; return dessiner(); }
    toast(`${suite} ✓`);
  });
}

function saisie(l, tel) {
  const texte = (nom, titre, aide) => `<label>${titre}<textarea name="${nom}" rows="3" maxlength="1000" placeholder="${aide}">${e(brouillons[`${ouvert}:${nom}`] || '')}</textarea></label>`;
  if (onglet === 'appel') return saisieAppel(l, tel);
  if (onglet === 'rdv') return saisieRdv(l, tel);
  return `<form data-note>${texte('note', 'Nouvelle note', 'Ce qui s’est dit, ce qui a été promis…')}<button type="submit">Ajouter la note</button></form>`;
}

// Ce qui a été saisi se corrige et se supprime ; les changements d'étape restent tels quels
const modifiable = (h) => ['note', 'appel', 'courriel', 'texto', 'activite', 'recherche'].includes(h.type || 'note') && !h.etape && !h.recu;
let edition = null, aSupprimer = null; // position dans l'historique

function entree(h, l) {
  const type = h.type || 'note', corps = ['note', 'appel', 'courriel', 'texto', 'recherche'].includes(type);
  const titre = h.recu ? 'Texto reçu' : type === 'appel' ? `Appel sortant (${h.resultat || 'Répondu'})` : corps ? TITRES[type] : h.texte;
  const i = (l.historique || []).indexOf(h), peut = i >= 0 && modifiable(h);
  const bouton = (quoi, texte) => `<button type="button" data-h="${quoi}" data-i="${i}">${texte}</button>`;
  const contenu = peut && edition === i ? `<form data-corriger="${i}"><textarea name="correction" rows="3" maxlength="4000">${e(h.texte)}</textarea><div>${bouton('garder', 'Enregistrer')}${bouton('annuler', 'Annuler')}</div></form>`
    : `${corps && h.texte ? `<p>${lier(h.texte)}</p>` : ''}${h.photos?.length ? `<div class="photos-recues">${h.photos.map((p, k) => `<a target="_blank" rel="noopener"><img data-chemin="${e(p)}" alt="Photo ${k + 1} du client"></a>`).join('')}</div>` : ''}`;
  const actions = !peut || edition === i ? ''
    : `<div class="actions">${aSupprimer === i ? `<span>Supprimer pour de bon ?</span>${bouton('oui', 'Oui, supprimer')}${bouton('annuler', 'Non')}` : `${bouton('modifier', 'Modifier')}${bouton('supprimer', 'Supprimer')}`}</div>`;
  return `<li class="${e(type)}"><div><b>${e(titre)}</b><small>${quand(h.le)} · ${e(h.par)}${l.contact ? ` · ${e(l.contact)}` : ''}${h.modifie_le ? ' · modifié' : ''}</small>${contenu}${actions}</div></li>`;
}

// Le montant se corrige sur place : Entrée ou un clic ailleurs enregistre, Échap annule
function modifierMontant(bouton, l, cle) {
  const champ = Object.assign(document.createElement('input'), { type: 'number', min: 0, step: 1, inputMode: 'numeric', name: 'montant', value: Number(l[cle] || 0), className: 'kx-pipe-montant' });
  champ.setAttribute('aria-label', 'Montant en dollars');
  bouton.replaceWith(champ);
  champ.select();
  let fini = false;
  const finir = async (garder) => {
    if (fini) return;
    fini = true;
    const valeur = Number(champ.value);
    if (!garder || champ.value === '' || !(valeur >= 0) || valeur === Number(l[cle] || 0)) return dessiner();
    if (await enregistrer(l.id, { [cle]: valeur, historique: trace(sansSujet(l, `montant:${cle}`), `Montant ${cle === 'mensuel' ? 'par mois' : 'unique'} : ${argent(valeur)}`, 'modif', { sujet: `montant:${cle}` }) })) toast('Montant enregistré ✓');
    else dessiner();
  };
  champ.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') finir(true);
    if (ev.key === 'Escape') { ev.stopPropagation(); finir(false); }
  });
  champ.addEventListener('blur', () => finir(true));
}

function actionHistorique(b, l) {
  const i = Number(b.dataset.i), h = (l.historique || [])[i];
  if (b.dataset.h === 'annuler') { edition = aSupprimer = null; return dessiner(); }
  if (!h || !modifiable(h)) return;
  if (b.dataset.h === 'modifier') { edition = i; aSupprimer = null; dessiner(); return $('pipe-page').querySelector('[name="correction"]').focus(); }
  if (b.dataset.h === 'supprimer') { aSupprimer = i; edition = null; return dessiner(); }
  const supprime = b.dataset.h === 'oui';
  const texte = supprime ? '' : b.closest('form').elements.correction.value.trim();
  if (!supprime && !texte) return toast('Le texte est vide.', 'error');
  const historique = supprime ? l.historique.filter((_, n) => n !== i) : l.historique.map((x, n) => (n === i ? { ...x, texte, modifie_le: new Date().toISOString() } : x));
  // Supprimer l'activité qui est encore prévue la retire aussi de la carte
  const prevue = supprime && l.relance_le && String(h.texte).includes(`prévu le ${jour(l.relance_le + 'T12:00:00')}`);
  return uneFois(async () => {
    edition = aSupprimer = null;
    if (await enregistrer(l.id, { historique, ...(prevue ? { relance_le: null, relance_heure: '', activite: '' } : {}) })) toast(supprime ? 'Supprimé ✓' : 'Modifié ✓');
    else dessiner();
  });
}

function page(l) {
  const durees = dureeEtapes(l), perdu = l.etape === 'perdu', rang = COLONNES.findIndex(([c]) => c === l.etape);
  const [etat, texte] = activite(l);
  const info = (nom, valeur) => `<div><dt>${nom}</dt><dd>${valeur || '—'}</dd></div>`;
  const tel = l.ne_pas_appeler ? '' : chiffres(l.telephone);
  const debut = l.cree_le || l.historique?.[0]?.le;
  const tout = [...(l.historique || []), ...tracesSoumission(l)].sort((a, b) => String(b.le).localeCompare(String(a.le)));
  const entrees = tout.filter((h) => filtre === 'tout' || famille(h) === filtre);
  return `<div class="kx-pipe-entete">
      ${boutonRetour('Clients')}
      <div><h2>${e(l.entreprise)}</h2><p>${perdu ? `<i class="bulle-perdu">Perdu</i> ${e(l.perdu_raison || 'Raison non précisée')}` : `Clients → ${e(nomEtape(l.etape))}`}</p></div>
      ${l.etape === 'service' ? `<strong class="gagne">${ancienClient(l) ? 'Ancien client' : 'Gagné'}</strong>${planifie() && (!ancienClient(l) || outils.chantierDuLead(l.id)) ? `<button type="button" class="ui-btn ui-btn-primary" data-chantier>${outils.chantierDuLead(l.id) ? 'Voir le chantier' : 'Planifier le chantier'}</button>` : ''}` : '<button type="button" class="gagne" data-gagne>Gagné</button>'}
      ${perdu ? '' : '<button type="button" class="perdre" data-perdre>Perdu</button>'}
      ${effacable(l) ? '<button type="button" class="perdre" data-effacer>Supprimer</button>' : ''}
    </div>
    <nav class="kx-pipe-barre" aria-label="Étapes">${COLONNES.map(([c, n], i) => {
      const passe = c in durees || c === l.etape;
      const dit = e(passe ? `${durees[c] ?? 0} j · ${n}` : n);
      return `<button type="button" data-aller="${c}" class="${!perdu && i <= rang ? 'faite' : ''}" title="${passe ? dit : `${e(n)} : pas encore passé par cette étape`}"${c === l.etape ? ' aria-current="step"' : ''}>${dit}</button>`;
    }).join('')}</nav>
    ${perte ? `<form class="kx-pipe-bloc" data-perte><label>Pourquoi cette vente est-elle perdue ?<input name="raison" maxlength="200" placeholder="Prix, délai, concurrent…"></label><button type="submit" class="perdre">Confirmer la perte</button></form>` : ''}
    <div class="kx-pipe-deux">
      <aside>
        <section class="kx-pipe-bloc"><h3>Coordonnées<button type="button" data-modifier>Modifier</button></h3>
          <dl>${l.contact ? info('Personne à contacter', e(l.contact)) : ''}${l.adresse ? info('Adresse', `<a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(l.adresse)}" target="_blank" rel="noopener">${e(l.adresse)}</a>`) : ''}${info('Téléphone', tel ? `<a href="tel:${e(tel)}">${e(l.telephone)}</a>` : e(l.telephone))}${info('Courriel', l.courriel ? (l.ne_pas_appeler ? e(l.courriel) : `<button type="button" class="lien-courriel" data-ecrire="courriel">${e(l.courriel)}</button>`) : '')}</dl></section>
        ${blocSoumissions(l)}
        ${blocFactures(l)}
        <section class="kx-pipe-bloc"><h3>Résumé</h3>
          <div class="kx-pipe-montants">${[['valeur', 'Montant'], ['mensuel', 'Par mois']].map(([c, n]) => `<div><small>${n}</small><button type="button" class="kx-pipe-montant" data-montant="${c}" title="Modifier le montant">${argent(l[c])}<i aria-hidden="true">${ico('crayon')}</i></button></div>`).join('')}</div>
          ${services(l)}
          <dl>${l.responsable ? info('Responsable', e(l.responsable)) : ''}${info('Source', e(l.source))}${l.publicite ? info('Service demandé', e((OFFRE.find(([c]) => c === l.publicite) || [])[1])) : ''}${info('Créé le', debut ? quand(debut) : '')}${info('Suivi depuis', `${jours(debut)} j`)}${info('Consentement', l.consentement ? 'Accepte d’être contacté' : 'Non confirmé')}</dl></section>
      </aside>
      <div>
        ${blocSuite(l, etat, texte)}
        <section class="kx-pipe-bloc"><div class="kx-pipe-onglets" role="tablist">${ONGLETS.map(([c, n, i]) => `<button type="button" role="tab" data-onglet="${c}" aria-selected="${c === onglet}">${ico(i)} ${n}</button>`).join('')}<div class="kx-rapide">${tel ? `<button type="button" data-ecrire="texto">${ico('bulle')} Texto</button>` : ''}${l.ne_pas_appeler ? '' : `<button type="button" data-ecrire="courriel">${ico('courriel')} Courriel</button>`}${l.adresse ? `<a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(l.adresse)}" target="_blank" rel="noopener">${ico('epingle')} Itinéraire</a>` : ''}${['service', 'perdu'].includes(l.etape) && !ancienClient(l) ? '' : `<button type="button" class="ui-btn ui-btn-primary" data-soumission="nouvelle">${ico('fichier')} Soumission</button>`}</div></div>${saisie(l, tel)}</section>
        <h3 class="kx-pipe-titre">Historique</h3>
        <div class="kx-pipe-filtres">${FILTRES.map(([c, n]) => `<button type="button" data-filtre="${c}" aria-pressed="${c === filtre}">${n} (${c === 'tout' ? tout.length : tout.filter((h) => famille(h) === c).length})</button>`).join('')}</div>
        <ol class="kx-pipe-fil">${entrees.map((h) => entree(h, l)).join('') || '<li><div>Rien pour le moment.</div></li>'}</ol>
      </div>
    </div>`;
}

function ouvrir(id, demanderPerte = false) {
  ouvert = String(id);
  perte = demanderPerte;
  filtre = 'tout';
  onglet = 'note';
  editeScript = false;
  edition = aSupprimer = null;
  dessiner();
  if (perte) $('pipe-page').querySelector('[name="raison"]').focus();
  else $('pipe-page').scrollIntoView({ block: 'start' });
}

// Photos reçues par le formulaire : dossier privé, liens d'une heure
const liensPhotos = new Map();
async function montrerPhotos() {
  for (const img of $('pipe-page').querySelectorAll('img[data-chemin]')) {
    const c = img.dataset.chemin, garde = liensPhotos.get(c);
    try { if (!garde || garde.fin < Date.now()) liensPhotos.set(c, { url: await fichiers.lien(c), fin: Date.now() + 50 * 6e4 }); } catch { img.alt = 'Photo illisible pour le moment'; continue; }
    img.src = img.parentElement.href = liensPhotos.get(c).url;
  }
}
// Une fiche se supprime seulement si rien n'est engagé : ni signature, ni chantier (donc ni facture, ni paiement)
const effacable = (l) => {
  const siennes = soumissions.filter((s) => s.lead_id === l.id);
  return !estVendeur() && !siennes.some((s) => ['acceptee', 'vendue'].includes(s.statut)) && !(S.chantiers || []).some((c) => c.lead_id === l.id || siennes.some((s) => s.id === c.soumission_id));
};
async function effacer(l) {
  if (!effacable(l) || !(await confirmer('Supprimer cette fiche ?', `La fiche « ${l.entreprise} », ses notes et son historique seront effacés pour de bon. Ses soumissions non signées et ses courriels restent, sans fiche.`))) return;
  await essayer(async () => {
    await retirer('leads', l.id);
    leads = leads.filter((x) => x.id !== l.id); ouvert = null; outils.adresse('tab-pipeline', null); dessiner(); toast('Fiche supprimée.');
  });
}
function dessiner() {
  const client = ouvert && leads.find((x) => String(x.id) === ouvert);
  if (!client) ouvert = null;
  $('tab-pipeline').classList.toggle('fiche', Boolean(client));
  $('pipe-page').innerHTML = client ? page(client) : '';
  if (client) return montrerPhotos();
  const q = ($('pipe-recherche').value || '').trim().toLowerCase();
  // Un client gagné qui a son chantier se suit dans Chantiers : il sort du pipeline
  const vus = leads.filter((l) => q || !(avecProduction() && l.etape === 'service' && outils.chantierDuLead(l.id))).filter((l) => !q || [l.entreprise, l.contact, l.telephone, l.courriel].join(' ').toLowerCase().includes(q)).filter(passe);
  dessinerTris();
  const ouverts = leads.filter((l) => !['service', 'perdu'].includes(l.etape));
  const perdus = leads.filter((l) => l.etape === 'perdu').length, urgents = leads.filter(aFaire).length;
  $('pipe-resume').textContent = `${ouverts.length} en cours · ${montants(somme(ouverts), somme(ouverts, 'mensuel'))}${urgents ? ` · ${urgents} à faire` : ''}`;
  $('pipe-vue').textContent = vue === 'cours' ? `Perdus (${perdus})` : '← Retour aux clients en cours';
  const anciens = vus.filter(ancienClient).length;
  const colonnes = vue === 'cours' ? COLONNES : vue === 'anciens' ? [['service', 'Anciens clients']] : ETAPES.filter(([c]) => c === (vue === 'gagnes' ? 'service' : 'perdu')), parti = avecProduction() && vue === 'cours';
  const versAnciens = anciens ? `<button type="button" class="ui-btn ui-btn-outline" data-anciens>Anciens clients (${anciens.toLocaleString('fr-CA')})</button>` : '';
  if (!renommage) $('pipe-kanban').innerHTML = colonnes.map(([cle, nom]) => {
    // Dans une colonne, ce qui presse passe devant
    const ordre = { retard: 0, jour: 1, manque: 2, prevue: 3 };
    const dedans = vus.filter((l) => l.etape === cle && (ancienClient(l) === (vue === 'anciens') || Boolean(q && cle === 'service'))).sort((a, b) => (ordre[activite(a)[0]] ?? 4) - (ordre[activite(b)[0]] ?? 4));
    if (parti && cle === 'service' && !q) return `<section class="kx-pipe-col gagnes" data-etape="service"><header><h3>${estVendeur() ? e(nom) : `<button type="button" data-renommer="service" title="Modifier le titre">${e(nom)}<i aria-hidden="true">${ico('crayon')}</i></button>`}</h3><p>${dedans.length} sans chantier</p></header><p class="depot">Glissez ici un client qui a dit oui : son chantier se crée et se planifie tout de suite.</p>${dedans.length ? '<button type="button" class="ui-btn ui-btn-outline" data-gagnes>Voir les gagnés sans chantier</button>' : ''}${versAnciens}</section>`;
    return `<section class="kx-pipe-col" data-etape="${cle}">
      <header><h3>${vue === 'cours' && !estVendeur() ? `<button type="button" data-renommer="${cle}" title="Modifier le titre">${e(nom)}<i aria-hidden="true">${ico('crayon')}</i></button>` : e(nom)}${vue === 'cours' && !estVendeur() && ajoutee(cle) && !leads.some((l) => l.etape === cle) ? `<button type="button" data-retirer="${cle}" aria-label="Retirer la colonne ${e(nom)}" title="Retirer la colonne">✕</button>` : ''}</h3><p>${montants(somme(dedans), somme(dedans, 'mensuel'))} · ${dedans.length} client${dedans.length > 1 ? 's' : ''}</p></header>
      ${dedans.slice(0, MAX_CARTES).map(carte).join('')}${dedans.length > MAX_CARTES ? `<p class="depot">${(dedans.length - MAX_CARTES).toLocaleString('fr-CA')} autres clients. Cherchez un nom, un téléphone ou un courriel en haut.</p>` : ''}${vue === 'cours' && cle === 'service' ? versAnciens : ''}
      ${cle === 'perdu' || ['gagnes', 'anciens'].includes(vue) ? '' : `<button type="button" class="kx-pipe-ajout" data-ajouter="${cle}" aria-label="Ajouter un client à ${e(nom)}">+</button>`}
    </section>`;
  }).join('');
  $('pipe-colonne').hidden = vue !== 'cours' || estVendeur();
}

async function lire() {
  const id = compagnie.id;
  const [b] = await Promise.all([base.etapes(id), relire('leads', 'soumissions', 'suivis', 'reglages', ...(estVendeur() || !avecProduction() ? [] : ['chantiers', 'factures']))]);
  leads = [...S.leads].sort((x, y) => String(y.maj_le).localeCompare(String(x.maj_le)));
  lignesEtapes = b; soumissions = S.soumissions;
  placerTitres(b);
  script = S.reglages.script || null;
  OFFRE = servicesValides(S.reglages.services).map((s) => [s.cle, s.nom]);
}
export const servicesValides = (liste) => (Array.isArray(liste) ? liste : []).filter((s) => /^[a-z0-9_]{1,40}$/.test(s?.cle) && String(s.nom || '').trim());

export async function renderPipeline() {
  try {
    await lire();
  } catch (x) {
    console.error(x);
    if (!leads.length) $('pipe-kanban').innerHTML = '<p class="kx-pipe-vide">Vos clients ne s’affichent pas. Vérifiez votre connexion et réessayez.</p>';
    return toast('Vos clients n’ont pas pu être relus.', 'error');
  }
  dessiner();
}

// Rien n'est montré comme enregistré tant que la base n'a pas répondu
async function enregistrer(id, champs) {
  const ligne = { ...champs, maj_le: new Date().toISOString() };
  // Les notes suivent leur activité : faite, retirée ou remplacée, elles restent seulement dans l'historique
  const avant = id && leads.find((x) => String(x.id) === String(id));
  if (avant?.relance_note && !('relance_note' in champs) && (('relance_le' in champs && !champs.relance_le) || ('activite' in champs && champs.activite !== avant.activite))) ligne.relance_note = '';
  // L'heure de fin ne survit pas à une nouvelle heure de début
  if (id && 'relance_heure' in champs && !('relance_fin' in champs) && champs.relance_heure !== leads.find((x) => String(x.id) === String(id))?.relance_heure) ligne.relance_fin = '';
  let neuf;
  try {
    if (!id) neuf = await base.garder('leads', { ...ligne, compagnie_id: compagnie.id });
    // Un collègue a écrit entre-temps : on relit au lieu d'effacer son travail
    else if (!(await base.modifierSi('leads', id, ligne, leads.find((x) => String(x.id) === String(id)).maj_le))) {
      await renderPipeline();
      toast('Cette fiche vient d’être modifiée par quelqu’un d’autre. Vérifiez, puis recommencez.', 'error');
      return false;
    }
  } catch (x) { refuse(x, 'Rien n’a été enregistré. Vérifiez votre connexion et réessayez.'); return false; }
  await renderPipeline();
  return neuf?.id || true;
}

const trace = (l, texte, type = 'note', plus = {}) => [...(l?.historique || []), { le: new Date().toISOString(), par: profil.nom, texte, type, ...plus }];

// Gagné : le lead quitte le pipeline et son chantier se planifie
const planifierVente = (l) => avecProduction() && essayer(() => outils.planifierLead(l.id), 'Le client est gagné, mais son chantier n’a pas été créé. Ouvrez sa fiche pour recommencer.');
async function changerEtape(l, etape, raison = '') {
  const texte = etape === 'perdu' ? `Perdu : ${raison || 'raison non précisée'}` : `Déplacé vers « ${nomEtape(etape)} »`;
  const fait = await enregistrer(l.id, { etape, perdu_raison: raison, etape_depuis: new Date().toISOString(), historique: trace(l, texte, 'etape', { etape }) });
  if (fait && etape === 'service') planifierVente(l);
  return fait;
}

function deplacer(id, etape) {
  const l = leads.find((x) => String(x.id) === String(id));
  if (!l || l.etape === etape) return;
  // Perdre un lead demande sa raison : sa page s'ouvre au lieu d'enregistrer d'un coup
  if (etape === 'perdu') return ouvrir(l.id, true);
  return changerEtape(l, etape);
}

// Une seule écriture à la fois depuis la page : un double clic n'inscrit rien deux fois
async function uneFois(travail) {
  if (occupe) return false;
  occupe = true;
  try { return await travail(); } finally { occupe = false; }
}
const client = () => leads.find((x) => String(x.id) === ouvert);

function actionPage(ev) {
  const b = ev.target.closest('button'), l = client();
  if (!b || !l) return;
  if ('retour' in b.dataset) { if (history.state?.de) return history.back(); ouvert = null; outils.adresse('tab-pipeline', null); return dessiner(); }
  if ('chantier' in b.dataset) return planifierVente(l);
  if (b.dataset.h) return actionHistorique(b, l);
  if (b.dataset.montant) return modifierMontant(b, l, b.dataset.montant);
  if (b.dataset.service) return basculerService(b.dataset.service, b.dataset.etat, l);
  if ('suite' in b.dataset) return demanderSuite(l.id, Boolean(l.relance_le));
  if ('deprevoir' in b.dataset) return uneFois(async () => {
    if (await enregistrer(l.id, { relance_le: null, relance_heure: '', activite: '', historique: trace(sansPrevu(l), `${l.activite || 'Relance'} : annulé${l.relance_note ? `\n${l.relance_note}` : ''}`, 'activite') })) { toast('Activité retirée ✓'); demanderSuite(l.id); }
  });
  if (b.dataset.facture) return outils.ouvrirFacture(b.dataset.facture);
  if (b.dataset.resultat) return noterAppel(b.dataset.resultat, l, b.form);
  if (b.dataset.script === 'modifier') { editeScript = true; dessiner(); return $('pipe-page').querySelector('[data-appel] details').setAttribute('open', ''); }
  if (b.dataset.script === 'garder') return uneFois(() => garderScript(b.form.elements.script.value));
  if ('reactiver' in b.dataset) return uneFois(() => enregistrer(l.id, { ne_pas_appeler: false, historique: trace(l, 'Appels de nouveau acceptés', 'modif') }));
  if ('modifier' in b.dataset) return fiche(l.id);
  if (b.dataset.ecrire) return ecrire(l, b.dataset.ecrire);
  if (b.dataset.soumission) return b.dataset.soumission === 'nouvelle' ? outils.preparerSoumission(l) : outils.ouvrirSoumission(b.dataset.soumission);
  if (b.dataset.onglet) { onglet = b.dataset.onglet; return dessiner(); }
  if (b.dataset.filtre) { filtre = b.dataset.filtre; return dessiner(); }
  if ('effacer' in b.dataset) return effacer(l);
  if ('perdre' in b.dataset) return ouvrir(l.id, true);
  const etape = 'gagne' in b.dataset ? 'service' : b.dataset.aller;
  if (etape && etape !== l.etape) { perte = false; return uneFois(() => changerEtape(l, etape)); }
  if ('fait' in b.dataset) return uneFois(async () => {
    if (await enregistrer(l.id, { relance_le: null, relance_heure: '', activite: '', historique: trace(sansPrevu(l), `${l.activite || 'Relance'} : fait${l.relance_note ? `\n${l.relance_note}` : ''}`, 'activite') })) { toast('Activité notée ✓'); demanderSuite(l.id); }
  });
}

function envoiPage(form) {
  const l = client();
  if (!l) return;
  const d = new FormData(form), texte = (n) => String(d.get(n) || '').trim();
  if ('prise' in form.dataset) return fixerRdv(l, d);
  return uneFois(async () => {
    if ('perte' in form.dataset) {
      perte = false;
      if (!(await changerEtape(l, 'perdu', texte('raison')))) perte = true;
    } else if (!('appel' in form.dataset) && !('corriger' in form.dataset)) { // un appel se note avec les boutons de résultat
      const cle = `${l.id}:note`, resume = texte('note'), brouillon = brouillons[cle];
      if (!resume) return toast('Écrivez quelques mots.', 'error');
      delete brouillons[cle];
      if (!(await enregistrer(l.id, { historique: trace(l, resume) }))) { brouillons[cle] = brouillon ?? resume; dessiner(); }
    }
  });
}

// Rien de prévu : on demande tout de suite la suite, pour qu'aucun lead ne reste oublié
function demanderSuite(id, modifier) {
  const l = leads.find((x) => String(x.id) === String(id));
  if (!l || (l.relance_le && !modifier) || l.etape === 'perdu') return;
  let f = $('pipe-suite');
  if (!f) {
    f = document.createElement('dialog');
    f.id = 'pipe-suite';
    document.body.append(f);
  }
  f.innerHTML = `<form class="kx-pipe-fiche">
    <header><h3>${modifier ? 'Modifier l’activité prévue' : 'Quelle est la prochaine activité ?'}</h3><button type="button" data-fermer aria-label="Fermer">✕</button></header>
    <p>${e(l.entreprise)}</p>
    <label>Activité<select name="activite">${ACTIVITES.map((a) => `<option${a === l.activite ? ' selected' : ''}>${a}</option>`).join('')}</select></label>
    <div>${choix('date', 'relance_le', 'Prévue le', l.relance_le || dansJours(1))}${choix('heure', 'relance_heure', 'Heure', l.relance_heure || '')}</div>
    <label>Bloc-notes<textarea name="relance_note" rows="5" maxlength="2000" placeholder="Ce qu’il faut se rappeler : questions à poser, matériel à apporter, code de porte…">${e(l.relance_le ? l.relance_note || '' : '')}</textarea></label>
    <button type="submit">Planifier</button>
    <button type="button" data-fermer class="plus-tard">Pas pour l’instant</button>
  </form>`;
  f.querySelectorAll('[data-fermer]').forEach((b) => { b.onclick = () => f.close(); });
  f.querySelector('form').onsubmit = (ev) => {
    ev.preventDefault();
    const d = new FormData(ev.target), texte = (n) => String(d.get(n) || '').trim(), actuel = leads.find((x) => String(x.id) === String(id));
    if (!actuel || !texte('relance_le')) return;
    uneFois(async () => {
      if (!(await enregistrer(actuel.id, { activite: texte('activite'), relance_le: texte('relance_le'), relance_heure: texte('relance_heure'), relance_note: texte('relance_note'), historique: trace(sansPrevu(actuel), `${texte('relance_note') ? `${texte('relance_note')}\n` : ''}${texte('activite')} prévu le ${jour(texte('relance_le') + 'T12:00:00')}${heureDite(texte('relance_heure'))}`, 'activite') }))) return;
      f.close();
      toast('Activité planifiée ✓');
    });
  };
  f.showModal();
}

// La fenêtre : créer un lead, ou corriger ses coordonnées
function fiche(id, etapeVoulue, depart0) {
  const l = leads.find((x) => String(x.id) === String(id)) || { etape: 'nouveau', source: '', historique: [], ...depart0 };
  const etape = etapeVoulue || l.etape, membres = S.membres.map((m) => m.nom).filter(Boolean);
  let f = $('pipe-modal');
  if (!f) {
    f = document.createElement('dialog');
    f.id = 'pipe-modal';
    document.body.append(f);
  }
  const champ = (nom, titre, type = 'text', plus = '') => `<label>${titre}<input name="${nom}" type="${type}" value="${e(l[nom] || '')}" ${plus}></label>`;
  const liste = (nom, titre, choix, vide) => `<label>${titre}<select name="${nom}"><option value="">${vide}</option>${choix.map((s) => `<option${s === l[nom] ? ' selected' : ''}>${e(s)}</option>`).join('')}</select></label>`;
  // Un nouveau client : l'essentiel seulement, le reste se remplit dans sa fiche
  const depart = l.id ? '' : `<input type="hidden" name="etape" value="${e(etape)}">`;
  f.innerHTML = `<form class="kx-pipe-fiche" autocomplete="off">
    <header><h3>${l.id ? 'Modifier les coordonnées' : 'Nouveau client'}</h3><button type="button" data-fermer aria-label="Fermer">✕</button></header>
    ${champ('entreprise', 'Nom du client', 'text', 'required maxlength="160"')}
    <div>${champ('telephone', 'Téléphone', 'tel')}${champ('courriel', 'Courriel', 'email')}</div>
    ${champAdresse(l)}
    <div><label>Service demandé<select name="publicite"><option value="">Aucun en particulier</option>${OFFRE.map(([c, n]) => `<option value="${c}"${c === l.publicite ? ' selected' : ''}>${e(n)}</option>`).join('')}</select></label>${liste('source', 'Comment vous a-t-il connu ?', SOURCES, '—')}</div>
    ${l.id ? '' : '<label>Note<textarea name="note" rows="2" maxlength="1000"></textarea></label>'}
    <label class="case"><input name="consentement" type="checkbox"${l.consentement ? ' checked' : ''}> Accepte de recevoir mes courriels et mes textos</label>
    ${l.id ? `<details class="plus-loin" open><summary>Plus de détails</summary>
    <div>${champ('contact', 'Personne à contacter')}${membres.length > 1 ? liste('responsable', 'Vendeur responsable', membres, '—') : ''}</div>
    <div>${champ('valeur', 'Montant estimé ($)', 'number', 'min="0" step="1" inputmode="numeric"')}${champ('mensuel', 'Contrat par mois ($)', 'number', 'min="0" step="1" inputmode="numeric"')}</div>
    </details>` : depart}
    <button type="submit">Enregistrer</button>
  </form>`;
  // Seuls ✕ et Échap ferment : un clic à côté ne doit pas effacer la saisie
  f.querySelector('[data-fermer]').onclick = () => f.close();
  f.querySelector('[name="publicite"]').onchange = (ev) => {
    const coche = ev.target.value && f.querySelector(`[name="services"][value="${ev.target.value}"]`);
    if (coche) coche.checked = true;
  };
  f.querySelector('form').onsubmit = async (ev) => {
    ev.preventDefault();
    const l = leads.find((x) => String(x.id) === String(id)) || { historique: [] }; // la version relue, pas celle de l’ouverture
    const bouton = f.querySelector('[type="submit"]');
    if (bouton.disabled) return; // un double envoi ne crée pas deux fiches
    const d = new FormData(ev.target), texte = (n) => String(d.get(n) || '').trim();
    if (!texte('entreprise')) return toast('Inscrivez le nom du client ou de l’entreprise.', 'error');
    if (!coordonneesBonnes(ev.target.elements.courriel, ev.target.elements.telephone)) return;
    const champs = {
      entreprise: texte('entreprise'), contact: texte('contact'), telephone: texte('telephone'), courriel: texte('courriel'),
      source: texte('source'), valeur: Math.max(0, Number(texte('valeur')) || 0), mensuel: Math.max(0, Number(texte('mensuel')) || 0), consentement: d.has('consentement'), publicite: texte('publicite')
    };
    if (d.has('adresse')) Object.assign(champs, { adresse: texte('adresse'), lat: texte('lat') ? Number(texte('lat')) : null, lng: texte('lng') ? Number(texte('lng')) : null });
    if (d.has('responsable')) champs.responsable = texte('responsable');
    else if (!l.id) champs.responsable = profil.nom;
    if (l.id) {
      const noms = { entreprise: 'entreprise', contact: 'personne à contacter', telephone: 'téléphone', courriel: 'courriel', source: 'source', valeur: 'montant estimé', mensuel: 'contrat par mois', consentement: 'consentement', publicite: 'service demandé', ...(d.has('adresse') ? { adresse: 'adresse' } : {}), ...(d.has('responsable') ? { responsable: 'responsable' } : {}) };
      const changes = Object.keys(noms).filter((k) => String(champs[k]) !== String(k === 'valeur' || k === 'mensuel' ? Number(l[k] || 0) : l[k] ?? ''));
      if (!changes.length) return f.close();
      champs.historique = trace(l, `Modifié : ${changes.map((k) => noms[k]).join(', ')}`, 'modif');
      // La demande suit la publicité : son service passe à « Intéressé », sans rien retirer de ce qui est déjà coché
      if (champs.publicite && !(l.services || []).includes(champs.publicite)) champs.services = [...(l.services || []), champs.publicite];
    } else {
      Object.assign(champs, { services: [...new Set([...d.getAll('services'), champs.publicite].filter(Boolean))], etape: texte('etape'), etape_depuis: new Date().toISOString(), activite: texte('activite') || (texte('relance_le') ? '' : 'Appel'), relance_le: texte('relance_le') || localYmd() }); // sans date choisie : à appeler aujourd'hui
      let historique = trace(l, 'Client ajouté', 'creation', { etape: champs.etape });
      if (texte('note')) historique = trace({ historique }, texte('note'));
      champs.historique = historique;
    }
    bouton.disabled = true;
    const recu = await enregistrer(l.id, champs);
    if (!recu) { bouton.disabled = false; return; }
    f.close();
    if (!l.id) { toast('Client ajouté.'); outils.ouvrir('lead', recu); } // sa fiche s'ouvre : la suite est là
  };
  f.showModal();
}

const zone = $('tab-pipeline');
if (zone) {
  const finGlisse = () => { glisse = null; zone.classList.remove('glisse'); };
  zone.addEventListener('click', (ev) => {
    const titre = ev.target.closest('[data-renommer]');
    if (titre) return renommer(titre);
    if (ev.target.closest('[data-colonne]')) return uneFois(ajouterColonne);
    const retrait = ev.target.closest('[data-retirer]');
    if (retrait) return uneFois(() => retirerColonne(retrait.dataset.retirer));
    if (ev.target.closest('#pipe-nouveau')) return fiche();
    if (ev.target.closest('#pipe-vue')) { vue = vue === 'cours' ? 'perdus' : 'cours'; return dessiner(); }
    if (ev.target.closest('[data-gagnes]')) { vue = 'gagnes'; return dessiner(); }
    if (ev.target.closest('[data-anciens]')) { vue = 'anciens'; return dessiner(); }
    if (ev.target.closest('#pipe-importer')) return outils.ouvrir('importer-clients');
    const ajout = ev.target.closest('[data-ajouter]');
    if (ajout) return fiche(null, ajout.dataset.ajouter);
    const c = ev.target.closest('[data-ouvrir]');
    if (c) { outils.empiler('tab-pipeline', c.parentElement.dataset.id); return ouvrir(c.parentElement.dataset.id); }
    if (ouvert) actionPage(ev);
  });
  zone.addEventListener('change', (ev) => {
    const c = ev.target.closest('.kx-pipe-carte');
    if (c && ev.target.tagName === 'SELECT') deplacer(c.dataset.id, ev.target.value);
  });
  zone.addEventListener('input', (ev) => {
    if (ev.target.id === 'pipe-recherche') dessiner();
    if (ev.target.tagName === 'TEXTAREA') brouillons[`${ouvert}:${ev.target.name}`] = ev.target.value;
  });
  zone.addEventListener('submit', (ev) => { ev.preventDefault(); envoiPage(ev.target); });
  // L'avertissement de double réservation suit ce qu'on choisit
  zone.addEventListener('change', (ev) => {
    const f = ev.target.closest('form[data-prise]'), l = f && client();
    if (l) f.querySelector('[data-conflit]').textContent = conflitRdv(l, f.elements.quand.value, f.elements.heure.value, f.elements.representant?.value || l.responsable || profil.nom, f.elements.fin.value);
  });
  zone.addEventListener('dragstart', (ev) => {
    glisse = ev.target.closest('.kx-pipe-carte')?.dataset.id || null;
    if (!glisse) return;
    ev.dataTransfer.setData('text/plain', glisse);
    setTimeout(() => zone.classList.toggle('glisse', Boolean(glisse))); // après le départ, sinon le navigateur l'annule
  });
  zone.addEventListener('dragover', (ev) => { if (glisse && ev.target.closest('[data-etape]')) ev.preventDefault(); });
  zone.addEventListener('drop', (ev) => {
    const cible = ev.target.closest('[data-etape]');
    if (!cible || !glisse) return;
    ev.preventDefault();
    const id = glisse;
    finGlisse();
    deplacer(id, cible.dataset.etape);
  });
  zone.addEventListener('dragend', finGlisse);
}

// Relu chaque minute (un collègue a pu écrire), sauf si on est en train d'écrire ou de choisir
setInterval(() => {
  if (document.hidden || !compagnie || !zone.checkVisibility() || occupe || renommage || edition !== null || document.querySelector('dialog[open], :popover-open') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  renderPipeline();
}, 60000);

export function demarrerPipeline(fournis) {
  outils = fournis;
  ({ base, compagnie, profil } = fournis);
}

// ---------- Pour les autres pages ----------
export const nouveauLead = (depart) => fiche(null, null, depart);
export const etapesPipeline = () => ETAPES;
export const activiteDe = activite;
export const aFaireLead = aFaire;
// Ce qu'il faut pour écrire depuis la boîte Courriel : l'expéditeur et les modèles, déjà remplis pour ce client
export async function preparerCourriel(id) {
  if (!compagnie || !leads.length || (id && !leads.some((l) => l.id === id))) await lire();
  const l = leads.find((x) => x.id === id);
  return {
    direct: gmailDirect(), de: S.branchements?.gmail?.adresse || '',
    modeles: tousModeles().filter((m) => !m.texto).map((m) => ({ cle: m.cle, nom: m.nom.replace(/^.*? · (.)/, (_, c) => c.toUpperCase()), objet: remplir(m.objet, l || {}), texte: remplir(m.texte + (m.propre ? '' : SIGNATURE), l || {}) })),
    champs: [['Prénom du client', l ? remplir('{prenom}', l) : ''], ['Nom du client', l ? l.contact || l.entreprise : ''], ['Adresse des travaux', l?.adresse || ''], ['Téléphone du client', l?.telephone || ''], ['Courriel du client', l?.courriel || ''], ['Service demandé', l ? servicesDe(l) : ''], ['Montant estimé', l && Number(l.valeur) ? argent(l.valeur) : ''], ['Représentant', l?.responsable || ''], ['Mon nom', profil.nom], ['Ma compagnie', compagnie.nom]].filter(([, v]) => v)
  };
}
export async function ecrireAu(id) {
  if (!leads.some((l) => l.id === id)) await lire();
  const l = leads.find((x) => x.id === id);
  if (l?.ne_pas_appeler) return toast('Cette personne a demandé de ne plus être contactée.', 'error');
  if (l) ecrire(l, 'courriel');
}
export async function ouvrirLead(id) { await renderPipeline(); if (leads.some((l) => l.id === id)) ouvrir(id); }
export const fermerLead = () => { ouvert = null; };
export const voirClients = (anciens) => { ouvert = null; vue = anciens ? 'anciens' : 'cours'; $('pipe-recherche').value = ''; };
// Une soumission vendue : le lead devient client, avec le montant de la soumission
export async function noterVente(id, montant, texte, ref = '') {
  if (!leads.some((l) => l.id === id)) await lire();
  const l = leads.find((x) => x.id === id);
  if (!l) return false;
  return enregistrer(id, venteLead(l, montant, texte, profil.nom, nomEtape('service'), undefined, ref));
}
export async function annulerVente(id, ref, texte) {
  if (!leads.some((l) => l.id === id)) await lire();
  const l = leads.find((x) => x.id === id), champs = l && sansVente(l, ref, texte, profil.nom);
  return champs ? enregistrer(id, champs) : false;
}
// Une soumission est partie : la carte avance à « Soumission », et une relance est prévue si rien d'autre ne l'est
// Un fait important s'ajoute au dossier du client
export async function coordonnerLead(id, contact) {
  if (!leads.some((l) => l.id === id)) await lire();
  const champs = Object.fromEntries(Object.entries(contact).filter(([, v]) => v || v === 0));
  if (leads.some((l) => l.id === id)) await enregistrer(id, champs);
}
export async function noterLead(id, texte) { if (!leads.some((l) => l.id === id)) await lire(); const l = leads.find((x) => x.id === id); if (l) await enregistrer(id, { historique: trace(l, texte) }); }
export async function noterSoumission(id) {
  if (!leads.some((l) => l.id === id)) await lire();
  const l = leads.find((x) => x.id === id), rang = (c) => ETAPES.findIndex(([y]) => y === c);
  if (!l || ['service', 'perdu'].includes(l.etape) || rang(l.etape) >= rang('formation')) return;
  await enregistrer(id, { etape: 'formation', etape_depuis: new Date().toISOString(), historique: trace(l, `Déplacé vers « ${nomEtape('formation')} »`, 'etape', { etape: 'formation' }) });
}
export async function noterEnvoi(id) {
  if (!leads.some((l) => l.id === id)) await lire();
  const l = leads.find((x) => x.id === id), rang = (c) => ETAPES.findIndex(([y]) => y === c);
  if (!l || ['service', 'perdu'].includes(l.etape)) return;
  const champs = {};
  if (rang(l.etape) < rang('formation')) Object.assign(champs, { etape: 'formation', etape_depuis: new Date().toISOString(), historique: trace(l, `Déplacé vers « ${nomEtape('formation')} »`, 'etape', { etape: 'formation' }) });
  if (!l.relance_le || (l.activite === 'Relance' && l.relance_le <= localYmd())) Object.assign(champs, { activite: 'Relance', relance_le: ouvrable(localYmd(), 3), relance_heure: '' });
  if (Object.keys(champs).length) await enregistrer(id, champs);
}
