// Soumissions : liste, préparation avec le coûtant interne, envoi au client, suivi, vente.
import { erreurCourriel, erreurTelephone, cent, nombre, argent, argentCents, STATUTS, EN_ATTENTE, totauxSoumission, coutantSoumission, coutantPrevu, parSt, HEURES_JOUR, prixPourMarge, margeDe, pourcent, heuresTexte, somme, ymd, plusJours, dateCourte , sansNumeros, AVIS_SANS_TAXES } from './calcul.js';
import { soumissionHtml, lignesVues, decidee, STYLES } from './doc/documents.js';
import { $, e, dire, image, imageEnTexte, essayer, coordonneesBonnes, confirmer, formulaire, fenetre, enTete, champAdresse, choix, ico, kpi, legender, vide, boutonRetour } from './outils.js';
import { S, relire, garder, garderSi, retirer, creerNumerote, garderReglages, avecProduction, estVendeur, estPatron, planifie, leadDe, soumissionDe, equipesMaison, sousTraitants } from './donnees.js';
import { sousTraitant } from './equipe.js';
import { completer } from './descriptions.js';
import { aRelancer, blocSuivi, envoyer, lien, questionOuverte, resumeSuivi } from './envois.js';

export const tables = ['soumissions', 'suivis', 'articles', 'leads', 'equipes', 'employes', 'taux', 'chantiers', 'factures', 'paiements'];
// s : la copie en cours ; lue : la version de la base dont elle vient ; cochees : options essayées dans l'aperçu
let outils = {}, s = null, lue = '', cochees = [], modifie = false, vue = 'editeur', depart = {}, filtre = 'toutes', recherche = '';
const zone = $('p-soumissions');
const attend = (x) => EN_ATTENTE.includes(x.statut), perdue = (x) => ['annulee', 'refusee'].includes(x.statut);
const FILTRES = [['toutes', 'Toutes', () => true], ['brouillon', 'À envoyer', (x) => x.statut === 'brouillon'], ['attente', 'Chez le client', attend], ['relancer', 'À relancer', aRelancer], ['vendue', 'Vendues', decidee], ['perdue', 'Perdues', perdue]];
const TEINTE = { acceptee: 'bon', vendue: 'bon', refusee: 'grave', annulee: 'grave', envoyee: 'attention', ouverte: 'attention', lue: 'attention' };
const pastille = (x) => `<span class="etat ${TEINTE[x.statut] || ''}">${STATUTS[x.statut] || e(x.statut)}</span>`;
const fige = () => s.statut !== 'brouillon', chantierLie = () => S.chantiers.find((c) => c.soumission_id === s.id);
const incluses = () => lignesVues(s, cochees), totaux = () => { if (!s.statut || s.statut === 'brouillon') s.sans_taxes = sansNumeros(S.reglages); return totauxSoumission(s, incluses()); };
const change = () => { modifie = true; dessinerEnregistrer(); if (!fige()) dessinerApercu(); };
export const quitter = async () => !modifie || ((await confirmer('Quitter sans enregistrer ?', 'Les changements faits à cette soumission seront perdus.', 'Quitter')) && !(modifie = false));

const GABARIT = `<div id="soum-liste">
    <div class="tete"><div><h1>Soumissions</h1><p id="soum-resume"></p></div><div class="kx-pipe-avenir"><button type="button" class="ui-btn ui-btn-outline" data-page="p-reglages" data-id="mes-services">Mes modèles et prix</button></div></div>
    <div class="kx-kpis" id="soum-kpis"></div>
    <div class="filtres"><div id="soum-filtres" class="pastilles"></div><input id="soum-chercher" type="search" class="ui-input" placeholder="Chercher un client ou un numéro" aria-label="Chercher une soumission"></div><div id="soumissions" class="ui-card"></div></div>
  <div id="soum-fiche" hidden>
    <div class="kx-pipe-entete no-print" id="soum-tete"></div>
    <div class="deux-colonnes">
      <div class="pile">
        <div class="kx-segments no-print" id="soum-vues" role="tablist"><button type="button" role="tab" data-vue="editeur"></button><button type="button" role="tab" data-vue="apercu">Vue du client</button></div>
        <div id="editeur" class="pile">
          <details class="ui-card pli" id="soum-client"><summary><h2 class="ui-title">Client</h2><span id="soum-client-nom"></span></summary><div class="champs"><div class="rang-champs"><label>Nom<input id="nom" maxlength="160" list="soum-connus" autocomplete="off"><datalist id="soum-connus"></datalist></label><label>Courriel<input id="courriel" type="email" maxlength="160"></label><label>Téléphone<input id="telephone" type="tel" maxlength="40"></label></div><div id="soum-adresse"></div></div></details>
          <section class="ui-card champs"><div class="titre-ligne"><h2 class="ui-title">Travaux</h2><div class="kx-pipe-avenir"><select class="ui-input" id="ajout-modele" aria-label="Ajouter un modèle" hidden></select><button type="button" class="ui-btn ui-btn-outline" id="vierge">+ Ligne</button></div></div><div id="lignes"></div></section>
          <section class="ui-card champs" id="soum-articles"><h2 class="ui-title">Mes services et articles</h2><input id="chercher" type="search" class="ui-input" placeholder="Chercher un article" aria-label="Chercher un article"><div id="articles"></div></section>
          <section class="ui-card champs" id="soum-style"></section>
      <section class="ui-card champs" id="soum-equipe" hidden></section>
          <section class="ui-card champs"><h2 class="ui-title">Conditions</h2><label class="case"><input type="checkbox" id="avec-depot"> Demander un dépôt à la signature</label><div class="rang-champs"><label id="pct-depot">Dépôt (% du total)<input id="depot" type="number" min="0" max="100" step="any" inputmode="decimal"></label><label>Rabais ($)<input id="rabais" type="number" min="0" step="any" inputmode="decimal"></label></div><div class="rang-champs" id="soum-dates"></div><details class="plus-loin" id="soum-textes"><summary>Note et conditions générales</summary><label>Note au client<textarea id="note" rows="3" maxlength="2000"></textarea></label><label>Conditions générales<textarea id="conditions" rows="5" maxlength="6000" placeholder="Garantie, accès au terrain, imprévus, annulation…"></textarea></label></details></section>
        </div>
        <div id="document"></div>
      </div>
      <aside class="pile colle no-print">
        <section class="ui-card nuit" id="totaux"></section>
        <div id="soum-envoi"></div>
        <div id="soum-suivi"></div>
        <section class="ui-card champs" id="coutant" hidden></section>
        <section class="ui-card champs" id="soum-direct"><h2 class="ui-title">Aperçu du client</h2><div id="apercu-direct" inert></div></section>
      </aside>
    </div>
    <section class="ui-card soum-fin no-print" id="soum-fin" hidden></section>
    <div class="actions-soum no-print" id="soum-actions"></div>
  </div>`;

// ---------- La liste ----------
function dessinerListe() {
  const net = (l) => somme(l, (x) => totauxSoumission(x).net), chez = S.soumissions.filter(attend), relances = S.soumissions.filter(aRelancer), depuis = plusJours(ymd(), -90);
  const recentes = S.soumissions.filter((x) => x.cree_le && ymd(new Date(x.cree_le)) >= depuis), gagnees = recentes.filter(decidee), reglees = gagnees.length + recentes.filter(perdue).length;
  // Aucune soumission : ni chiffres à zéro, ni filtres
  for (const x of [$('soum-kpis'), $('soum-chercher').parentElement]) x.style.display = S.soumissions.length ? '' : 'none';
  $('soum-resume').textContent = 'De la préparation à la signature, avec le suivi de chaque client.';
  $('soum-kpis').innerHTML = kpi('Chez le client', argent(net(chez)), `${chez.length} soumission${chez.length > 1 ? 's' : ''}, avant taxes`, 'nuit') + kpi('À relancer', relances.length, relances.length ? `${argent(net(relances))} sans nouvelles depuis 3 jours` : 'Tout est suivi')
    + kpi('Vendues, 90 jours', argent(net(gagnees)), `${gagnees.length} soumission${gagnees.length > 1 ? 's' : ''}`) + kpi('Taux d’acceptation', reglees ? pourcent((gagnees.length / reglees) * 100) : '—', reglees ? `${gagnees.length} sur ${reglees} avec réponse, 90 jours` : 'Aucune réponse en 90 jours');
  $('soum-filtres').innerHTML = FILTRES.map(([c, n, f]) => `<button type="button" data-filtre="${c}" aria-pressed="${c === filtre}">${n} (${S.soumissions.filter(f).length})</button>`).join('');
  const q = recherche.toLowerCase(), garde = FILTRES.find(([c]) => c === filtre)[2];
  const vues = S.soumissions.filter((x) => garde(x) && (!q || `${x.numero} ${x.client?.nom} ${x.client?.adresse}`.toLowerCase().includes(q))).sort((a, b) => b.numero - a.numero);
  $('soumissions').innerHTML = vues.length ? `<div class="table-tour"><table class="ui-table"><thead><tr><th>Client</th><th>N°</th><th>Avant taxes</th><th>État</th><th>Dernière nouvelle</th></tr></thead><tbody>${vues.map((x) => `<tr data-ouvrir="${e(x.id)}" tabindex="0"><td><b>${e(x.client?.nom || 'Sans nom')}</b>${x.client?.adresse ? `<small class="sous">${e(x.client.adresse)}</small>` : ''}</td><td>${e(x.numero)}<small class="sous">${x.cree_le ? dateCourte(ymd(new Date(x.cree_le))) : ''}</small></td><td>${argent(totauxSoumission(x).net)}</td><td>${pastille(x)}</td><td>${questionOuverte('soumission', x.id) ? '<b>À répondre</b>' : ''}<small class="sous">${e(resumeSuivi('soumission', x)) || 'Pas encore envoyée'}</small></td></tr>`).join('')}</tbody></table></div>`
    : vide(S.soumissions.length ? 'Aucune soumission ne correspond.' : 'Aucune soumission pour le moment. Ouvrez la fiche d’un client, puis « Préparer une soumission ».');
  legender($('soumissions'));
}

// ---------- Une soumission ----------
const CHAMPS = { nom: 'nom', courriel: 'courriel', telephone: 'telephone' }, CONDITIONS = { rabais: 'rabais', depot: 'depot_pct', note: 'note', conditions: 'conditions' };
function charger(x, garderVue = false) {
  s = structuredClone(x); lue = JSON.stringify(x);
  s.lignes ||= []; s.client ||= {}; s.rabais = Number(s.rabais) || 0; s.depot_pct = Number(s.depot_pct) || 0;
  cochees = []; modifie = false;
  if (!garderVue) vue = fige() ? 'apercu' : 'editeur';
  for (const [id, k] of Object.entries(CHAMPS)) $(id).value = s.client[k] || '';
  for (const [id, k] of Object.entries(CONDITIONS)) $(id).value = s[k] ?? '';
  $('avec-depot').checked = s.depot_pct > 0; $('pct-depot').hidden = !(s.depot_pct > 0);
  $('soum-adresse').innerHTML = champAdresse(s.client);
  $('soum-dates').innerHTML = choix('date', 'valide_jusqua', 'Valide jusqu’au', s.valide_jusqua, true) + choix('date', 'debut_prevu', 'Début prévu', s.debut_prevu, true);
  $('soum-client').open = !s.client.nom; $('soum-client-nom').textContent = s.client.nom || ''; $('soum-textes').open = fige();
  dessinerEquipe(); dessinerLignes(); dessinerArticles();
  $('editeur').querySelectorAll('input, textarea, select, #vierge, .kx-periode-btn').forEach((el) => { el.disabled = fige(); });
}
function dessinerFiche() {
  const editeur = vue === 'editeur';
  $('soum-fiche').classList.toggle('fige', fige());
  $('editeur').hidden = !editeur; $('document').hidden = editeur; $('soum-articles').hidden = !editeur || fige();
  zone.querySelectorAll('[data-vue]').forEach((b) => b.setAttribute('aria-selected', b.dataset.vue === vue));
  zone.querySelector('[data-vue="editeur"]').textContent = fige() ? 'Détails' : 'Préparer';
  $('soum-suivi').innerHTML = s.id ? blocSuivi('soumission', s) : '';
  $('soum-suivi').hidden = !$('soum-suivi').innerHTML;
  const choix = fige() ? [] : modeles();
  $('ajout-modele').hidden = !choix.length;
  $('ajout-modele').innerHTML = `<option value="">Ajouter un modèle</option>${choix.map((m, k) => `<option value="${k}">${e(m.nom)}</option>`).join('')}`;
  $('soum-direct').hidden = !editeur || fige();
  $('soum-envoi').innerHTML = !editeur || fige() ? '' : bouton('envoyer', 'Envoyer au client', 'ui-btn-primary');
  dessinerTete(); calculer(); dessinerStyle();
  if (!editeur) dessinerDocument();
}
export function dessiner() {
  const frais = s?.id && soumissionDe(s.id);
  // Le client ou un collègue a changé la soumission : on montre la nouvelle version, sauf si une saisie est en cours
  if (s?.id && !frais) { s = null; modifie = false; } else if (frais && !modifie && JSON.stringify(frais) !== lue) charger(frais, frais.statut === s.statut);
  $('soum-liste').hidden = Boolean(s); $('soum-fiche').hidden = !s;
  if (s) dessinerFiche(); else dessinerListe();
}
export async function ouvrir(id) {
  if (!id) { s = null; modifie = false; return; }
  if (id === 'nouvelle') {
    charger({ numero: null, client: {}, lignes: [], rabais: 0, depot_pct: Number(S.reglages.depot ?? 15), valide_jusqua: plusJours(ymd(), Number(S.reglages.validite) || 30), style: S.reglages.style_soumission || 'detaillee', photos: [], debut_prevu: null, note: '', conditions: S.reglages.conditions || '', statut: 'brouillon', ...depart });
    if (depart.lignes) change();
    depart = {};
    return;
  }
  if (!soumissionDe(id)) await relire('soumissions');
  if (soumissionDe(id)) charger(soumissionDe(id)); else { s = null; dire('Cette soumission n’existe plus.', 'error'); }
}
const nouvelle = (plus = {}) => { depart = plus; return outils.aller('p-soumissions', 'nouvelle'); };
const modeles = () => (S.reglages.modeles || []).filter((m) => m.nom && m.lignes?.length);
// Une soumission part d'un modèle ou d'une page vide : la question ne se pose que s'il y a des modèles
function commencer(plus = {}, services = []) {
  const l = [...modeles()].sort((a, b) => services.includes(b.service) - services.includes(a.service));
  // Un service déjà décrit arrive avec son prix, ses matériaux et ses heures ; ceux que le client a demandés passent en premier
  const fiches = S.articles.filter((a) => a.service && (a.description || nombre(a.prix) || nombre(a.cout))).sort((a, b) => services.includes(b.service) - services.includes(a.service) || a.nom.localeCompare(b.nom, 'fr'));
  if (!l.length && !fiches.length) return nouvelle(plus);
  const f = fenetre(`<div class="kx-pipe-fiche choix-modele">${enTete('Nouvelle soumission')}${fiches.length ? `<p>Partez d’un service : la description, le prix et la marge sont déjà là.</p>${fiches.map((a, k) => `<button type="button" class="doc-lien" data-service-k="${k}"><b>${e(a.nom)}</b><small>${nombre(a.prix) ? argentCents(a.prix) : 'Prix à inscrire'}</small></button>`).join('')}` : ''}${l.length ? `<p>${fiches.length ? 'Ou d’un modèle' : 'Partez d’un modèle'} : les étapes sont déjà écrites, il reste à mettre vos prix.</p>` : ''}${l.map((m, k) => `<button type="button" class="doc-lien" data-modele="${k}"><b>${e(m.nom)}</b><small>${e(m.lignes.slice(0, 4).map((x) => x.nom).join(', '))}${m.lignes.length > 4 ? '…' : ''}</small></button>`).join('')}<button type="button" class="autre" data-modele="">Partir d’une page vide</button></div>`);
  f.addEventListener('click', (ev) => { const q = ev.target.closest('[data-service-k]'); if (q) { f.close(); return nouvelle({ ...plus, lignes: [ligneDe(fiches[q.dataset.serviceK])] }); } const b = ev.target.closest('[data-modele]'); if (!b) return; f.close(); nouvelle(b.dataset.modele === '' ? plus : { ...plus, lignes: completer(l[b.dataset.modele], planifie()) }); });
}
const ligneDe = (a) => ({ nom: a.nom, description: a.description, quantite: Number(a.quantite), prix: Number(a.prix), optionnel: false, ...(a.src ? { src: a.src } : {}), ...(planifie() ? { cout: Number(a.cout) || 0, heures: Number(a.heures) || 0 } : {}) });
// Une soumission naît dans la fiche d'un client : d'ailleurs, on y mène
export const preparerSoumission = (l) => {
  if (l) return commencer({ lead_id: l.id, client: { nom: l.entreprise, courriel: l.courriel, telephone: l.telephone, adresse: l.adresse || '', lat: l.lat ?? null, lng: l.lng ?? null } }, l.services || []);
  outils.aller('tab-pipeline');
  dire('Ouvrez la fiche du client, puis « Préparer une soumission ».');
};

// Une ligne montre l'article, la quantité et le prix ; le reste s'ouvre au besoin et reste ouvert tant qu'on y travaille
const depliees = new WeakSet();
const resumeLigne = (l) => [parSt(l) ? sousTraitants().find((q) => q.id === l.st_id)?.nom || 'sous-traitant' : '', nombre(l.cout) && !parSt(l) ? `matériaux ${argent(l.cout * nombre(l.quantite))}` : '', nombre(l.heures) && !parSt(l) ? heuresTexte(l.heures * nombre(l.quantite)) : '', l.optionnel ? 'optionnel' : ''].filter(Boolean).join(' · ');
function dessinerLignes() {
  const bloque = fige() ? ' disabled' : '', interne = planifie();
  $('lignes').innerHTML = s.lignes.map((l, k) => `<div class="ligne-soum" data-k="${k}">
    <div class="haut"><label>Article<input data-c="nom" maxlength="160" value="${e(l.nom)}"${bloque}></label><label>Quantité<input data-c="quantite" type="number" min="0" step="any" inputmode="decimal" value="${e(l.quantite)}"${bloque}></label><label>Prix unitaire<input data-c="prix" type="number" min="0" step="any" inputmode="decimal" value="${e(l.prix)}"${bloque}></label><b></b></div>
    <details class="plus-loin"${depliees.has(l) ? ' open' : ''}><summary>${interne ? 'Description, coûts et options' : 'Description et options'} <small>${e(resumeLigne(l))}</small></summary><label>Description visible par le client<textarea data-c="description" rows="2" maxlength="2000"${bloque}>${e(l.description)}</textarea></label>
    ${interne ? interneHtml(l, k, bloque) : ''}
    <div class="bas"><label class="case"><input type="checkbox" data-c="optionnel"${l.optionnel ? ' checked' : ''}${bloque}> Optionnel : le client coche s’il le veut</label>${fige() ? '' : `${estVendeur() ? '' : `<button type="button" class="garde">${ico('etoile')} Enregistrer cet article</button>`}<button type="button" class="x">Retirer</button>`}</div></details></div>`).join('') || '<p class="aide">Ajoutez une ligne, ou choisissez un article enregistré.</p>';
}
// Ce que la ligne vous coûte : votre équipe (matériaux et heures) ou un sous-traitant (son prix et votre majoration)
function interneHtml(l, k, bloque) {
  const n = (c, titre, v) => `<label><span data-titre="${titre}">${titre}</span><input data-c="${c}" type="number" min="0" step="any" inputmode="decimal" value="${e(v || '')}"${bloque}></label>`;
  return `<div class="interne"><div class="qui-fait" role="radiogroup" aria-label="Qui fait ce travail">${[['', 'Mon équipe'], ['st', 'Sous-traitant']].map(([v, t]) => `<label><input type="radio" name="qui-${k}" data-c="qui" value="${v}"${(l.qui || '') === v ? ' checked' : ''}${bloque}><span>${t}</span></label>`).join('')}</div>
      ${parSt(l) ? `<label class="large">Lequel<select data-c="st_id"${bloque}><option value="">À choisir plus tard</option>${sousTraitants().map((q) => `<option value="${e(q.id)}"${q.id === l.st_id ? ' selected' : ''}>${e(q.nom)}</option>`).join('')}<option value="+">+ Ajouter un sous-traitant…</option></select></label>${n('cout_st', 'Son prix', l.cout_st)}${n('majoration', 'Ma majoration (%)', l.majoration)}` : `${n('cout', 'Matériaux', l.cout)}${n('heures', 'Heures de travail', l.heures)}`}<em></em><p class="aide par-unite" hidden></p></div>`;
}
// Qui fait le travail, et combien de jours : la main-d'œuvre se calcule avec les vrais taux des employés choisis
function dessinerEquipe() {
  const l = equipesMaison(), boite = $('soum-equipe');
  boite.hidden = !avecProduction();
  if (boite.hidden) return;
  boite.innerHTML = `<h2 class="ui-title">Votre équipe sur ce chantier</h2>${l.length || s.equipe_id ? `<div class="rang-champs"><label>Équipe<select id="soum-qui"><option value="">À choisir plus tard</option>${S.equipes.filter((q) => l.includes(q) || q.id === s.equipe_id).map((q) => `<option value="${e(q.id)}"${q.id === s.equipe_id ? ' selected' : ''}>${e(q.nom)}</option>`).join('')}</select></label><label>Jours de travail<input id="soum-jours" type="number" min="0" max="260" step="0.5" inputmode="decimal" value="${e(nombre(s.jours) || '')}"></label></div><p class="cout-reel" id="soum-main" aria-live="polite"></p>` : '<p class="aide">Créez une équipe dans la page « Équipe » : le coût de la main-d’œuvre se calculera ici tout seul.</p>'}<p class="aide">Votre client ne voit jamais cette partie.</p>`;
}
const prevu = (lignes = incluses()) => coutantPrevu(s, lignes, S.employes, S.taux);
function phraseEquipe(c) {
  const h = (n) => heuresTexte(n), nb = (n, mot) => `${n.toLocaleString('fr-CA')} ${mot}${n >= 2 ? 's' : ''}`;
  if (c.vides.length) return '<span class="mal">Cette équipe n’a aucun membre : ajoutez-les dans la page « Équipe ».</span>';
  const manque = c.manque.length ? `<br><span class="mal">Sans taux horaire : ${e(c.manque.join(', '))}. Inscrivez-le dans la page « Équipe » pour un calcul juste.</span>` : '';
  if (c.compte) return `${nb(c.compte.gens, 'employé')} × ${nb(c.compte.jours, 'jour')} × ${HEURES_JOUR} h = ${h(c.heures)}, à ${argentCents(c.taux)} l’heure en moyenne : <b>${argent(c.main_oeuvre)}</b>${c.lignes && Math.abs(c.lignes - c.heures) >= 1 ? `<br>${c.lignes > c.heures ? `<span class="mal">Vos lignes prévoient ${h(c.lignes)}, soit ${h(c.lignes - c.heures)} de plus. Ajoutez des jours, sinon ce coût manque dans votre marge.</span>` : `Vos lignes prévoient ${h(c.lignes)}.`}` : ''}${manque}`;
  if (c.lignes) return `${h(c.lignes)} dans vos lignes, à ${argentCents(c.taux)} l’heure${c.moyenne ? ' (moyenne du personnel)' : ''} : <b>${argent(c.main_oeuvre)}</b>${manque}`;
  return `Choisissez une équipe et un nombre de jours : le coût se calcule avec le salaire de chacun.${manque}`;
}
function calculer() {
  const p = prevu(), horaire = p.taux, com = nombre(S.reglages.commission);
  if ($('soum-main')) $('soum-main').innerHTML = estVendeur() ? 'Le temps de l’équipe compte dans votre rentabilité.' : phraseEquipe(p);
  [...$('lignes').querySelectorAll('.ligne-soum')].forEach((el, k) => {
    const l = s.lignes[k], prix = cent(l.quantite * l.prix), c = coutantSoumission([l], horaire), m = el.querySelector('.interne em');
    el.querySelector('.haut b').textContent = argentCents(prix);
    el.querySelector('summary small').textContent = resumeLigne(l);
    // Une quantité de 2 200 pi² multiplie les coûts : on le dit dans le titre du champ et on montre le total
    const plusieurs = nombre(l.quantite) !== 1, aide = el.querySelector('.par-unite');
    el.querySelectorAll('[data-titre]').forEach((t) => { const h = t.dataset.titre === 'Heures de travail'; t.textContent = `${t.dataset.titre}${plusieurs ? ' par unité' : ''}${h ? '' : ' ($)'}`; });
    if (aide) {
      const q = nombre(l.quantite), x = parSt(l) ? [nombre(l.cout_st) && `sous-traitant ${argent(q * l.cout_st)}`] : [nombre(l.cout) && `matériaux ${argent(q * l.cout)}`, nombre(l.heures) && heuresTexte(q * l.heures)];
      aide.hidden = !(plusieurs && x.some(Boolean)); aide.textContent = `Pour ${q.toLocaleString('fr-CA')} unités : ${x.filter(Boolean).join(' et ')}.`;
    }
    // Avec une équipe et des jours, une ligne sans heures n'a pas sa part de main-d'œuvre : pas de marge trompeuse
    if (m) m.textContent = c.total && prix && !(p.compte && !parSt(l) && !nombre(l.heures)) ? `Marge ${pourcent(margeDe(prix, c.total + prix * com / 100))}` : '';
  });
  const t = totaux(), rang = (a, b, c = '') => `<div class="rang ${c}"><span>${a}</span><b>${b}</b></div>`;
  $('totaux').innerHTML = `${!decidee(s) && s.lignes.some((l) => l.optionnel) ? `<p>${cochees.length ? 'Avec les options cochées dans l’aperçu' : 'Sans les options'}</p>` : ''}${rang('Sous-total', argentCents(t.sous))}${t.rabais ? rang('Rabais', '− ' + argentCents(t.rabais)) : ''}${s.sans_taxes ? '' : rang('TPS (5 %)', argentCents(t.tps)) + rang('TVQ (9,975 %)', argentCents(t.tvq))}${rang('Total', argentCents(t.total), 'gros')}${t.depot ? rang('Dépôt à la signature', argentCents(t.depot)) : ''}${s.sans_taxes ? `<p>${AVIS_SANS_TAXES}</p>` : ''}`;
  if ($('fin-total')) $('fin-total').textContent = `${s.sans_taxes ? 'Total sans taxes' : 'Total avec taxes'} : ${argentCents(t.total)}${t.depot ? `, dépôt de ${argentCents(t.depot)} à la signature` : ''}`;
  dessinerCoutant(t, p, rang);
  dessinerApercu();
}
// La marge avant de vendre : c'est ici qu'elle se décide
function dessinerCoutant(t, c, rang) {
  const boite = $('coutant'), horaire = c.taux;
  boite.hidden = !avecProduction();
  if (boite.hidden) return;
  if (estVendeur()) return demanderPourcent();
  if (!c.total) { boite.innerHTML = '<h2 class="ui-title">Rentabilité prévue</h2><p class="aide">Choisissez votre équipe et inscrivez vos matériaux pour voir votre marge avant de vendre. Votre client ne voit jamais ces chiffres.</p>'; return; }
  const pct = nombre(S.reglages.commission), commission = cent(t.net * pct / 100), cout = cent(c.total + commission), cible = nombre(S.reglages.marge_cible), mini = nombre(S.reglages.marge_minimum), marge = margeDe(t.net, cout), sous = cible && marge !== null && marge < cible;
  boite.innerHTML = `<h2 class="ui-title">Rentabilité prévue</h2>${c.materiaux ? rang('Matériaux', argent(c.materiaux)) : ''}${c.sous_traitance ? rang('Sous-traitants', argent(c.sous_traitance)) : ''}${rang(`Main-d’œuvre (${c.heures.toLocaleString('fr-CA', { maximumFractionDigits: 1 })} h × ${horaire ? argentCents(horaire) : '?'})`, argent(c.main_oeuvre))}${commission ? rang(`Commission de vente (${pourcent(pct, 1)})`, argent(commission)) : ''}${rang('Marge brute', `${argent(t.net - cout)} · <span class="${sous ? 'mal' : 'bien'}">${pourcent(marge)}</span>`, 'fort')}
    ${mini && marge !== null && marge < mini ? `<p class="aide mal">Sous votre minimum de ${pourcent(mini, 1)}.</p>` : ''}${!horaire && c.heures ? '<p class="aide mal">Aucun taux horaire dans « Équipe » : la main-d’œuvre n’est pas comptée.</p>' : ''}${sous ? `<p class="aide">Pour votre cible de ${pourcent(cible)}, il faudrait ${argent(prixPourMarge(c.total, cible, pct))} avant taxes.</p>` : ''}<p class="aide">Visible par vous seulement.</p>`;
}
// Le vendeur ne reçoit aucun coût : le serveur calcule et ne répond que le pourcentage. L'envoi n'est jamais bloqué
let demande = 0, attenteDemande = null, demandee = '', reponse = null;
function demanderPourcent() {
  const corps = { action: 'rentabilite_vente', compagnie: S.compagnie.id, lignes: incluses().map(({ nom, quantite, prix, src }) => ({ nom, quantite, prix, src })), rabais: s.rabais, equipe_id: s.equipe_id || null, jours: s.jours || null, debut_prevu: s.debut_prevu || null }, cle = JSON.stringify(corps);
  if (cle === demandee) return montrerPourcent();
  demandee = cle; reponse = null; montrerPourcent();
  clearTimeout(attenteDemande);
  const n = demande += 1;
  attenteDemande = setTimeout(async () => { const r = await outils.base.appelClient(corps).catch(() => null); if (n !== demande) return; reponse = r?.ok ? r : { erreur: true }; if (reponse.erreur) demandee = ''; montrerPourcent(); }, 450);
}
function montrerPourcent() {
  const r = reponse, vide = !incluses().some((l) => nombre(l.prix) * nombre(l.quantite) > 0);
  $('coutant').innerHTML = `<h2 class="ui-title">Rentabilité</h2><div aria-live="polite">${vide ? '<p class="aide">Ajoutez un service avec son prix pour voir votre pourcentage.</p>' : !r ? '<p class="aide">Calcul en cours…</p>' : r.erreur ? '<p class="aide mal">Le calcul n’a pas répondu. Vérifiez votre connexion.</p>'
    : r.pct === null ? '<p class="aide">Aucun coût n’est enregistré pour ces travaux. Partez d’un service de votre liste, ou choisissez une équipe et des jours.</p>'
      : `<p class="pct-vente ${r.sous ? 'mal' : 'bien'}">${pourcent(r.pct, 1)}</p>${r.minimum ? `<p class="${r.sous ? 'bandeau' : 'aide'}">${r.sous ? `Sous le minimum de ${pourcent(r.minimum, 1)}. Augmentez le prix ou réduisez le rabais avant d’envoyer.` : `Minimum à respecter : ${pourcent(r.minimum, 1)}`}</p>` : ''}${r.inconnues.length ? `<p class="aide mal">Coût inconnu pour : ${e(r.inconnues.join(', '))}. Le vrai pourcentage est plus bas.</p>` : ''}${r.salaires ? '<p class="aide mal">Un salaire manque : le vrai pourcentage est plus bas.</p>' : ''}`}</div>`;
}
const bouton = (id, texte, classe = 'ui-btn-outline') => `<button type="button" class="ui-btn ${classe}" data-action="${id}">${texte}</button>`;
function dessinerTete() {
  const lie = chantierLie(), or = 'ui-btn-primary', depot = outils.depotAttendu(s) > 0;
  const principal = !fige() ? '<button type="button" class="ui-btn ui-btn-outline" id="enregistrer" data-action="enregistrer"></button>' + bouton('envoyer', 'Envoyer au client', or)
    : attend(s) ? (questionOuverte('soumission', s.id) ? bouton('repondre', 'Répondre', or) : bouton('relancer', 'Relancer', or))
      : s.statut === 'refusee' ? bouton('brouillon', 'Modifier et renvoyer', or) : decidee(s) && estVendeur() ? (depot ? bouton('depot', 'Demander le dépôt', or) : '') : decidee(s) && avecProduction() ? (lie ? bouton('chantier', 'Ouvrir le chantier', depot ? undefined : or) : bouton('creer-chantier', 'Planifier le chantier', depot ? undefined : or)) + (depot ? bouton('depot', 'Demander le dépôt', or) : '') : '';
  $('soum-tete').innerHTML = `${boutonRetour('Soumissions')}<div><h2>${s.numero ? `Soumission n° ${e(s.numero)}` : 'Nouvelle soumission'}</h2><p>${e(s.client.nom || 'Client à inscrire')}</p></div>${pastille(s)}${principal}`;
  // Une soumission se termine en bas, après la dernière ligne : c'est là qu'on l'envoie ou qu'on la fait signer
  $('soum-fin').hidden = fige();
  $('soum-fin').innerHTML = fige() ? '' : `<div><h2 class="ui-title">Votre soumission est prête ?</h2><p id="fin-total"></p></div><div class="fin-boutons">${bouton('enregistrer', '')}${bouton('sur-place', 'Faire signer sur place')}${bouton('envoyer', 'Envoyer au client', or)}</div>`;
  dessinerEnregistrer();
  $('soum-actions').innerHTML = [s.lead_id && leadDe(s.lead_id) && ['lead', 'Fiche du client'], ['imprimer', 'Imprimer ou PDF'], ...(!s.id ? [] : [
    attend(s) && ['sur-place', 'Faire signer sur place'], !fige() && ['lien', 'Obtenir un lien'], attend(s) && ['lien', 'Copier le lien du client'], !fige() && ['remise', 'Déjà remise au client'], (!fige() || attend(s)) && ['vendre', 'Le client a dit oui'],
    (attend(s) || (s.statut === 'vendue' && !lie)) && ['brouillon', 'Remettre en préparation'], ['dupliquer', 'Dupliquer'], !estVendeur() && ['modele', 'Enregistrer comme modèle'], attend(s) && ['annuler', 'Annuler la soumission', 'ui-btn-ghost'], !fige() && ['retirer', 'Supprimer', 'ui-btn-ghost']])].filter(Boolean).map((b) => bouton(...b)).join('');
}
function dessinerEnregistrer() { const neuf = modifie || !s.id; for (const b of $('soum-fiche').querySelectorAll('[data-action=enregistrer]')) { b.disabled = !neuf; b.textContent = neuf ? 'Enregistrer' : 'Enregistré'; } }
function dessinerArticles() {
  const q = $('chercher').value.trim().toLowerCase();
  $('articles').innerHTML = S.articles.filter((a) => !q || `${a.nom} ${a.description}`.toLowerCase().includes(q)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
    .map((a) => `<div class="article" data-id="${e(a.id)}"><div><b>${e(a.nom)}</b><small>${e(a.description)}</small><em>${argentCents(a.prix)}</em></div><button type="button" class="plus" aria-label="Ajouter ${e(a.nom)}">+</button>${estVendeur() ? '' : `<button type="button" class="x" aria-label="Supprimer l’article ${e(a.nom)}">✕</button>`}</div>`).join('')
    || '<p class="aide">Aucun article. Remplissez une ligne, puis « Enregistrer cet article ».</p>';
}
// Le document exact que le client reçoit ; la preuve de signature en plus, pour l'entreprise seulement
function dessinerStyle() {
  $('soum-style').hidden = fige();
  const style = s.style || 'detaillee';
  $('soum-style').innerHTML = `<label>Style de cette soumission<select id="soum-style-choix">${STYLES.map(([k, n]) => `<option value="${k}"${k === style ? ' selected' : ''}>${n}</option>`).join('')}</select><small>${style === 'choix' ? 'La base est le niveau « Bon ». Marquez « optionnelle » la ligne qui fait « Mieux », puis celle qui fait « Meilleur ».' : STYLES.find(([k]) => k === style)[2]}</small></label>${style === 'photos' ? `<div class="soum-photos">${(s.photos || []).map((p, k) => `<span><img src="${e(image(p))}" alt=""><button type="button" data-photo="${k}" aria-label="Retirer la photo">✕</button></span>`).join('')}</div>${(s.photos || []).length < 4 ? '<label>Ajouter une photo<input type="file" id="soum-photo" accept="image/png,image/jpeg,image/webp"></label>' : ''}` : ''}`;
}
const extrasDe = (s) => { const ch = s.id && S.chantiers.find((c) => c.soumission_id === s.id); return ch ? S.extras.filter((x) => x.chantier_id === ch.id && x.statut === 'accepte') : []; };
// L'aperçu à côté des lignes suit la saisie ; il ne sert qu'à voir, les options se cochent dans « Vue du client »
let apercuPrevu = 0;
function dessinerApercu() {
  clearTimeout(apercuPrevu);
  apercuPrevu = setTimeout(() => { if (s && !fige()) $('apercu-direct').innerHTML = soumissionHtml({ ...s, extras: extrasDe(s) }, S.compagnie, { cochees, interac: S.reglages.interac_courriel }).replace(/ name="/g, ' data-n="'); }, 150);
}
const dessinerDocument = () => { $('document').innerHTML = soumissionHtml({ ...s, extras: extrasDe(s) }, S.compagnie, { cochees, preuve: true, interac: S.reglages.interac_courriel }); };

// ---------- Enregistrer, vendre, changer d'état ----------
// Sans nombre de jours, la base attend « rien » et refuse 0
async function enregistrer() {
  if (!String(s.client.nom || '').trim()) { vue = 'editeur'; dessinerFiche(); dire('Inscrivez le nom du client.', 'error'); $('soum-client').open = true; $('nom').focus(); return false; }
  if (erreurCourriel(s.client.courriel) || erreurTelephone(s.client.telephone)) { vue = 'editeur'; dessinerFiche(); $('soum-client').open = true; coordonneesBonnes($('courriel'), $('telephone')); return false; }
  const b = $('enregistrer');
  if (b.disabled) return !modifie;
  b.disabled = true;
  const { client, lignes, rabais, depot_pct, valide_jusqua, debut_prevu, note, conditions } = s, contenu = { client, lignes, rabais, depot_pct: Math.min(100, nombre(depot_pct)), valide_jusqua, debut_prevu, note, conditions, style: s.style || 'detaillee', photos: s.photos || [], ...(avecProduction() ? { equipe_id: s.equipe_id || null, jours: Math.min(260, nombre(s.jours)) || null } : {}) };
  let recu = null;
  await essayer(async () => {
    if (!s.id) recu = await creerNumerote('soumissions', { ...contenu, statut: 'brouillon', lead_id: s.lead_id || null }, 1000);
    else if (!(recu = await garderSi('soumissions', s.id, contenu, s.maj_le))) {
      // Un collègue a écrit entre-temps : rien n'est écrasé sans le dire
      const autre = soumissionDe(s.id);
      if (autre?.statut !== 'brouillon') dire('Cette soumission vient d’être envoyée ou retirée par quelqu’un d’autre. Vos changements ne peuvent plus être enregistrés.', 'error');
      else if (await confirmer('Quelqu’un d’autre a modifié cette soumission', 'Enregistrer votre version remplacera la sienne.', 'Enregistrer ma version')) recu = await garderSi('soumissions', s.id, contenu, autre.maj_le);
    }
  });
  if (!recu) { dessinerEnregistrer(); return false; }
  const neuve = !s.id;
  charger(recu, true); dessiner();
  if (neuve) outils.adresse('p-soumissions', s.id);
  // Le client qui a sa soumission passe dans la colonne « Soumission », même avant l'envoi
  if (recu.lead_id && outils.noterSoumission) await essayer(() => outils.noterSoumission(recu.lead_id));
  dire('Soumission enregistrée.');
  return true;
}
// Un changement d'état ne passe que si le client n'a pas répondu entre-temps
async function passer(champs, fait) {
  return essayer(async () => {
    const recu = await garderSi('soumissions', s.id, champs, s.maj_le);
    modifie = false;
    if (!recu) { dessiner(); return dire('Cette soumission vient de changer. Vérifiez la version à jour, puis recommencez.', 'error'); }
    charger(recu); dessiner(); dire(fait);
  });
}
// Appelée quand son lead est gagné : la vente se confirme, puis le chantier se planifie
export async function vendreSoumission(id, sans) { await outils.aller('p-soumissions', id); if (s?.id === id) vendre(sans); }
function vendre(sans) {
  const options = s.lignes.map((l, k) => [k, l]).filter(([, l]) => l.optionnel);
  formulaire({
    titre: 'Le client a dit oui', bouton: 'Confirmer la vente', autre: sans && ['Planifier sans cette soumission', sans], aide: 'Pour un accord obtenu hors ligne : signature papier, courriel ou poignée de main. La soumission ne se modifie plus ensuite.',
    champs: options.length ? [{ type: 'pastilles', nom: 'options', titre: 'Options prises par le client', plusieurs: true, valeur: [], options: options.map(([k, l]) => [String(k), `${l.nom} (+ ${argent(l.quantite * l.prix)})`]) }] : [],
    envoyer: async (v) => {
      const recu = await garderSi('soumissions', s.id, { statut: 'vendue', options_choisies: (v.options || []).map(Number), vendue_le: new Date().toISOString() }, s.maj_le);
      if (!recu) { dessiner(); dire('Cette soumission vient de changer. Vérifiez la version à jour, puis recommencez.', 'error'); return; }
      const net = totauxSoumission(recu).net;
      if (leadDe(recu.lead_id)) await outils.noterVente(recu.lead_id, net, `Soumission n° ${recu.numero} vendue : ${argent(net)} avant taxes`, recu.id);
      charger(recu); dessiner(); dire('Vente enregistrée.');
      if (avecProduction()) setTimeout(() => essayer(() => outils.creerChantier(recu)));
    }
  });
}
const pret = async () => (!modifie && s.id) || enregistrer();
const sansPrix = () => { vue = 'editeur'; dessinerFiche(); dire('Ajoutez au moins un article avec un prix.', 'error'); $('lignes').closest('section').scrollIntoView({ block: 'center' }); };
const ACTIONS = {
  enregistrer,
  envoyer: async () => { if (totaux().net <= 0) return sansPrix(); const sans = incluses().filter((l) => !l.inclus && !cent(l.quantite * l.prix)); if (sans.length && !(await confirmer('Des lignes sont à 0 $', `Votre client verra 0 $ pour : ${sans.map((l) => l.nom || 'ligne sans nom').join(', ')}.`, 'Envoyer quand même'))) return; if (await pret()) envoyer('soumission', s.id); },
  relancer: () => envoyer('soumission', s.id, 'relance'), repondre: () => envoyer('soumission', s.id, 'reponse'),
  lien: async () => { if (fige() || ((await pret()) && (await confirmer('Obtenir un lien ?', 'La soumission sera marquée comme envoyée : elle ne se modifie plus, à moins de la remettre en préparation.', 'Obtenir le lien')))) await essayer(() => lien('soumission', s.id)); },
  remise: async () => { if ((await pret()) && (await confirmer('Marquer comme envoyée ?', 'Pour une soumission remise en main propre ou envoyée autrement. Aucun courriel ne part.', 'Déjà remise au client')) && (await passer({ statut: 'envoyee', envoyee_le: new Date().toISOString() }, 'Soumission marquée comme envoyée.')) && s.lead_id) await outils.noterEnvoi(s.lead_id); },
  'sur-place': async () => { if (totaux().net <= 0) return sansPrix(); if ((fige() || (await pret())) && (await confirmer('Faire signer sur place ?', 'La soumission s’ouvre comme votre client la voit. Donnez-lui l’appareil : il lit, signe avec le doigt, puis vous le remet.', 'Ouvrir pour le client'))) await essayer(() => outils.signerSurPlace(s)); },
  depot: () => outils.demanderDepot({ soumission: s }),
  vendre: async () => { if (await pret()) vendre(); },
  chantier: () => outils.ouvrirChantier(chantierLie().id), 'creer-chantier': () => essayer(() => outils.creerChantier(s)), lead: () => outils.ouvrir('lead', s.lead_id),
  brouillon: async () => { if (!attend(s) || (await confirmer('Remettre en préparation ?', 'Le client ne pourra plus l’accepter tant que vous ne l’aurez pas renvoyée.', 'Remettre en préparation'))) { const { id, lead_id, numero } = s, vendue = decidee(s); if ((await passer({ statut: 'brouillon', options_choisies: null, vendue_le: null }, 'Soumission remise en préparation.')) && vendue && s.statut === 'brouillon' && leadDe(lead_id)) await outils.annulerVente(lead_id, id, `Soumission n° ${numero} remise en préparation : sa vente ne compte plus`); } },
  annuler: async () => { if (await confirmer('Annuler cette soumission ?', 'Le lien du client cessera de fonctionner.', 'Annuler la soumission')) await passer({ statut: 'annulee' }, 'Soumission annulée.'); },
  modele: () => formulaire({ titre: 'Enregistrer comme modèle', bouton: 'Enregistrer le modèle', aide: 'Vos prochaines soumissions de ce genre partiront de ces lignes, avec les mêmes prix.', champs: [{ nom: 'nom', titre: 'Nom du modèle', requis: true, max: 60, valeur: '', exemple: 'Salle de bain complète' }],
    envoyer: async (v) => { const l = modeles().filter((m) => m.nom.toLowerCase() !== v.nom.toLowerCase()); await garderReglages({ modeles: [...l, { cle: `m_${Date.now().toString(36)}`, nom: v.nom, service: leadDe(s.lead_id)?.services?.[0] || '', lignes: s.lignes.map(({ st_id, ...x }) => x) }] }); dire('Modèle enregistré.'); } }),
  dupliquer: async () => { const { client, lignes, rabais, depot_pct, note, conditions, lead_id, equipe_id, jours } = s; await nouvelle({ client, lignes, rabais, depot_pct, note, conditions, lead_id, equipe_id, jours }); dire('Copie prête : vérifiez, puis enregistrez.'); },
  retirer: async () => { if (await confirmer('Supprimer cette soumission ?', `La soumission n° ${s.numero} sera supprimée pour de bon.`)) await essayer(async () => { await retirer('soumissions', s.id); s = null; modifie = false; await outils.aller('p-soumissions'); dire('Soumission supprimée.'); }, 'Rien n’a été supprimé.'); },
  imprimer: () => { vue = 'apercu'; dessinerFiche(); setTimeout(() => print(), 50); }
};

export function demarrer(fournis) {
  outils = fournis;
  zone.innerHTML = GABARIT;
  for (const [id, k] of Object.entries(CHAMPS)) $(id).addEventListener('input', () => { s.client[k] = $(id).value; change(); });
  // Un client déjà inscrit se choisit dans la liste : ses coordonnées se remplissent et la soumission lui est liée
  let choisiDansListe = false;
  $('nom').addEventListener('focus', () => { $('soum-connus').innerHTML = S.leads.map((l) => `<option value="${e(l.entreprise)}">${e(l.telephone || l.courriel || '')}</option>`).join(''); });
  $('nom').addEventListener('change', () => {
    if (s.id) return;
    const l = S.leads.find((x) => x.entreprise === $('nom').value);
    if (!l) { if (choisiDansListe) { s.lead_id = null; choisiDansListe = false; } return; }
    choisiDansListe = true; s.lead_id = l.id;
    Object.assign(s.client, { nom: l.entreprise, courriel: l.courriel || '', telephone: l.telephone || '', adresse: l.adresse || '', lat: l.lat ?? null, lng: l.lng ?? null });
    for (const [id, k] of Object.entries(CHAMPS)) $(id).value = s.client[k] || '';
    $('soum-adresse').innerHTML = champAdresse(s.client); $('soum-client-nom').textContent = l.entreprise;
    change(); dessinerTete();
  });
  for (const [id, k] of Object.entries(CONDITIONS)) $(id).addEventListener('input', () => { s[k] = ['note', 'conditions'].includes(id) ? $(id).value : nombre($(id).value); change(); calculer(); });
  $('avec-depot').addEventListener('change', (ev) => { s.depot_pct = ev.target.checked ? nombre(S.reglages.depot) || 15 : 0; $('depot').value = s.depot_pct; $('pct-depot').hidden = !ev.target.checked; change(); calculer(); });
  const adresse = () => { const b = $('soum-adresse'), n = (c) => b.querySelector(`[name=${c}]`).value; Object.assign(s.client, { adresse: n('adresse'), lat: n('lat') ? Number(n('lat')) : null, lng: n('lng') ? Number(n('lng')) : null }); change(); };
  $('soum-adresse').addEventListener('input', adresse);
  $('soum-adresse').addEventListener('click', (ev) => { if (ev.target.closest('.suggestions button')) setTimeout(adresse); });
  $('soum-dates').addEventListener('change', (ev) => { s[ev.target.name] = ev.target.value || null; change(); });
  $('chercher').addEventListener('input', dessinerArticles);
  $('ajout-modele').addEventListener('change', (ev) => {
    const m = modeles()[ev.target.value];
    ev.target.value = '';
    if (!m) return;
    s.lignes.push(...completer(m, planifie()));
    change(); dessinerLignes(); calculer(); dire(`Ajouté : ${m.nom}`);
  });
  $('soum-chercher').addEventListener('input', () => { recherche = $('soum-chercher').value.trim(); dessinerListe(); });
  $('lignes').addEventListener('toggle', (ev) => { const l = s?.lignes[ev.target.closest('.ligne-soum')?.dataset.k]; if (l) depliees[ev.target.open ? 'add' : 'delete'](l); }, true);
  $('lignes').addEventListener('input', (ev) => {
    const boite = ev.target.closest('.ligne-soum'), l = s.lignes[boite.dataset.k], c = ev.target.dataset.c;
    if (c === 'st_id' && ev.target.value === '+') { ev.target.value = l.st_id || ''; return sousTraitant(null, (q) => { l.st_id = q.id; change(); dessinerLignes(); calculer(); }); }
    l[c] = c === 'optionnel' ? ev.target.checked : ['quantite', 'prix', 'cout', 'heures', 'cout_st', 'majoration'].includes(c) ? nombre(ev.target.value) : ev.target.value;
    if (c === 'optionnel') cochees = [];
    // Le prix au client suit le prix du sous-traitant et la majoration ; il reste modifiable à la main
    if (['cout_st', 'majoration'].includes(c) && nombre(l.cout_st)) { l.prix = cent(l.cout_st * (1 + nombre(l.majoration) / 100)); boite.querySelector('[data-c=prix]').value = l.prix; }
    change(); if (c === 'qui') dessinerLignes(); calculer();
  });
  $('soum-style').addEventListener('change', async (ev) => {
    if (ev.target.id === 'soum-style-choix') { s.style = ev.target.value; cochees = []; }
    else if (ev.target.files?.[0]) { try { s.photos = [...(s.photos || []), await imageEnTexte(ev.target.files[0], 900, 700)]; } catch { return dire('Cette image ne peut pas être lue. Choisissez un PNG ou un JPG.', 'error'); } }
    change(); dessinerStyle(); if (vue !== 'editeur') dessinerDocument();
  });
  $('soum-style').addEventListener('click', (ev) => { const b = ev.target.closest('[data-photo]'); if (!b) return; ev.stopPropagation(); s.photos = s.photos.filter((x, k) => k !== Number(b.dataset.photo)); change(); dessinerStyle(); });
  $('soum-equipe').addEventListener('input', (ev) => { if (ev.target.id === 'soum-qui') s.equipe_id = ev.target.value || null; else s.jours = nombre(ev.target.value); change(); calculer(); });
  $('document').addEventListener('change', (ev) => { const k = Number(ev.target.value), haut = scrollY; if (s.style === 'choix') cochees = k >= 0 ? [k] : []; else cochees = ev.target.checked ? [...cochees, k].sort((a, b) => a - b) : cochees.filter((x) => x !== k); calculer(); dessinerDocument(); scrollTo(0, haut); });
  zone.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('[data-ouvrir]')) ev.target.click(); });
  zone.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button, [data-ouvrir]');
    if (!b) return;
    if ('retour' in b.dataset) return outils.revenir('p-soumissions');
    if (b.dataset.vue) { vue = b.dataset.vue; return dessinerFiche(); }
    if (b.dataset.filtre) { filtre = b.dataset.filtre; return dessinerListe(); }
    if (b.dataset.ouvrir) return outils.aller('p-soumissions', b.dataset.ouvrir);
    if (b.dataset.action) return ACTIONS[b.dataset.action]();
    if (b.id === 'nouvelle') return commencer(); // le choix du départ, sans client : sert aux essais
    if (b.id === 'vierge') { s.lignes.push({ nom: '', description: '', quantite: 1, prix: 0, optionnel: false }); change(); dessinerLignes(); calculer(); return $('lignes').lastElementChild.querySelector('input').focus(); }
    const ligne = b.closest('.ligne-soum'), article = b.closest('.article');
    if (ligne && b.matches('.x')) { s.lignes.splice(ligne.dataset.k, 1); cochees = []; change(); dessinerLignes(); return calculer(); }
    if (ligne && b.matches('.garde')) {
      const l = s.lignes[ligne.dataset.k];
      if (!l.nom.trim()) return dire('Donnez d’abord un nom à l’article.', 'error');
      return essayer(async () => { await outils.base.enregistrerArticle({ compagnie_id: S.compagnie.id, nom: l.nom.trim(), description: l.description, quantite: l.quantite, prix: l.prix, ...(avecProduction() && estPatron() ? { cout: parSt(l) ? 0 : nombre(l.cout), heures: parSt(l) ? 0 : nombre(l.heures) } : {}) }); await relire('articles'); dessinerArticles(); b.innerHTML = `${ico('etoile')} Enregistré`; });
    }
    if (!article) return;
    const a = S.articles.find((x) => x.id === article.dataset.id);
    if (b.matches('.plus')) {
      s.lignes.push(ligneDe(a));
      change(); dessinerLignes(); calculer(); return dire(`Ajouté : ${a.nom}`);
    }
    if (await confirmer('Supprimer cet article ?', `« ${a.nom} » ne sera plus proposé. Les soumissions déjà faites ne changent pas.`)) essayer(async () => { await retirer('articles', a.id); dessinerArticles(); }, 'Rien n’a été supprimé.');
  });
  addEventListener('beforeunload', (ev) => { if (modifie) ev.preventDefault(); });
}
