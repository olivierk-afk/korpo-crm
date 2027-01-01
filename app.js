// Coque du CRM : connexion, navigation, recherche, alertes. Chaque page a son module.
import { baseSupabase } from './base.js';
import { encre, contraste, argent, totauxSoumission, STATUTS, ymd, dateCourte } from './calcul.js';
import { $, e, ico, image, initiales, dire, essayer, formulaire, fenetre, enTete, brancherNavigation, brancherAdresses, enSaisie } from './outils.js';
import { S, ouvrirDonnees, relire, toutRelire, estEquipe, estVendeur, planifie, avecProduction, nomChantier, nomStatut, equipeDe, envoyerFile, enAttente, garderInstantane, lireInstantane, effacerInstantane, ouvrirInstantane, sansReponse } from './donnees.js';
import { demarrerPipeline, renderPipeline, nouveauLead, ouvrirLead, ecrireAu, preparerCourriel, modelesPrets, fermerLead, noterVente, annulerVente, noterEnvoi, noterSoumission, noterLead, coordonnerLead, voirClients } from './pipeline.js';
import * as importer from './importer.js';
import { styleDocument, marque } from './doc/documents.js';
import { demarrerEnvois } from './envois.js';
import * as soumissions from './soumissions.js';
import * as tableau from './tableau.js';
import * as chantiers from './chantiers.js';
import * as calendrier from './calendrier.js';
import * as carte from './carte.js';
import * as heures from './heures.js';
import * as rentabilite from './rentabilite.js';
import * as factures from './factures.js';
import * as courriels from './courriels.js';
import * as depot from './depot.js';
import * as equipe from './equipe.js';
import * as automatisations from './automatisations.js';
import * as reglages from './reglages.js';
import { alertes } from './alertes.js';
import * as telephone from './telephone.js';
import { demarrerQb, qbBranche, suivreQb } from './quickbooks.js';

// Les pages d'essai (dossier tests) fournissent une fausse base : rien n'est envoyé.
const base = (() => { try { return window.parent !== window && window.parent.CRM_ESSAI; } catch { return null; } })() || baseSupabase();
const couleur = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);

// Un navigateur en anglais ignore la virgule dans un nombre : « 12,50 » deviendrait 1250. On en fait un point.
// Suivie de trois chiffres, c'est plutôt « 2,500 » pour 2500.
const virgule = new WeakSet();
document.addEventListener('beforeinput', (ev) => {
  if (ev.data !== ',' || ev.target.type !== 'number' || /^fr/i.test(navigator.language)) return;
  ev.preventDefault();
  if (document.execCommand('insertText', false, '.')) virgule.add(ev.target);
}, true);
document.addEventListener('input', (ev) => { if (virgule.has(ev.target) && /^\d{1,3}\.\d{3}$/.test(ev.target.value)) { virgule.delete(ev.target); ev.target.value = ev.target.value.replace('.', ''); } }, true);

// ---------- Pages : pour qui, et avec quoi ----------
const PAGES = {
  'p-tableau': { nom: 'Tableau de bord', court: 'Tableau', icone: 'barres', module: tableau },
  'p-journee': { nom: 'Ma journée', court: 'Journée', icone: 'maison', module: heures.journee, equipe: 'seule', production: true },
  'tab-pipeline': { nom: 'Clients', icone: 'pipeline', module: { rendre: () => renderPipeline(), ouvrir: (id) => { if (!id) fermerLead(); else return ouvrirLead(id); } } },
  'p-soumissions': { nom: 'Soumissions', icone: 'fichier', module: soumissions },
  'p-chantiers': { nom: 'Chantiers', icone: 'casque', module: chantiers, production: true, equipe: true },
  'p-calendrier': { nom: 'Calendrier', icone: 'calendrier', module: calendrier, production: true, equipe: 'aussi' },
  'p-carte': { nom: 'Carte des équipes', court: 'Carte', icone: 'epingle', module: carte, production: true, equipe: 'aussi' },
  'p-heures': { nom: 'Heures', icone: 'horloge', module: heures, production: true, equipe: 'aussi' },
  'p-rentabilite': { nom: 'Rentabilité', icone: 'courbe', module: rentabilite, production: true },
  'p-courriels': { nom: 'Courriel', icone: 'courriel', module: courriels },
  'p-factures': { nom: 'Factures', icone: 'dollar', module: factures, production: true },
  'p-equipe': { nom: 'Équipe', icone: 'personnes', module: equipe, production: true },
  'p-automatisations': { nom: 'Automatisations', court: 'Auto', icone: 'eclair', module: automatisations },
  'p-reglages': { nom: 'Réglages', icone: 'reglages', module: reglages }
};
const SANS_RESEAU = ['p-journee', 'p-heures', 'p-calendrier'];
const POUR_VENDEUR = ['tab-pipeline', 'p-soumissions', 'p-courriels', 'p-calendrier'];
const permise = (p) => PAGES[p] && (!estVendeur() || POUR_VENDEUR.includes(p)) && (!S.horsLigne || SANS_RESEAU.includes(p)) && (!PAGES[p].production || avecProduction()) && (estEquipe() ? Boolean(PAGES[p].equipe) : PAGES[p].equipe !== 'seule');
const accueil = () => (estEquipe() ? 'p-journee' : estVendeur() ? (S.horsLigne ? 'p-calendrier' : 'tab-pipeline') : S.horsLigne ? 'p-heures' : 'p-tableau');
let page = null;
history.scrollRestoration = 'manual';

async function rendre(id) {
  const m = PAGES[page].module, ici = page;
  if (id !== undefined) await m.ouvrir?.(id);
  if (m.dessiner) {
    m.dessiner(); // tout de suite, avec ce qui est en mémoire
    if (S.horsLigne || navigator.onLine === false) return;
    await relire(...m.tables);
    if (ici === page && !enSaisie()) m.dessiner();
  } else await m.rendre();
}
async function montrer(vers, id = null) {
  const cible = permise(vers) ? vers : accueil();
  page = cible;
  for (const s of $('pages').children) s.hidden = s.id !== cible;
  document.querySelectorAll('[data-page]').forEach((b) => { const ici = b.dataset.page === cible; b.classList.toggle('on', ici); if (ici) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  // Une page absente de la barre du téléphone se trouve dans « Menu »
  $('barre-bas').querySelector('[data-menu]')?.classList.toggle('on', !$('barre-bas').querySelector('[data-page].on'));
  placerGlisse();
  scrollTo(0, 0);
  await essayer(() => rendre(id), 'Cette page n’a pas pu être relue. Vérifiez votre connexion.');
  dessinerAlertes();
}
// Après un enregistrement : la page ouverte se redessine sans bouger
function rafraichir() { const m = PAGES[page].module; if (m.dessiner) m.dessiner(); else m.rendre(); dessinerAlertes(); marquerCourriels(); }
// Le bouton « Précédent » du navigateur et du téléphone revient à la page d'avant
const enAdresse = (vers, id) => `#/${vers.replace(/^(p|tab)-/, '')}${id ? `/${id}` : ''}`;
let ici = null; // l'adresse affichée : elle revient si la personne choisit de ne pas quitter une saisie
const peutQuitter = async () => (await PAGES[page]?.module.quitter?.()) !== false;
async function aller(vers, id = null) {
  if (!(await peutQuitter())) return;
  empiler(vers, id);
  return montrer(vers, id);
}
// « de » : la fiche d'où l'on vient. Le bouton de retour y ramène, au lieu d'ouvrir la liste
function empiler(vers, id) {
  const de = id && ici?.[1] && ici[0] !== vers ? ici[0] : undefined;
  if (location.hash !== enAdresse(vers, id)) history.pushState({ vers, id, de }, '', enAdresse(vers, id));
  ici = [vers, id];
}
const revenir = (liste) => (history.state?.de ? history.back() : aller(liste));
// Même page, nouvelle adresse : une soumission qui vient de recevoir son numéro
function adresse(vers, id) { ici = [vers, id]; history.replaceState({ vers, id, de: id ? history.state?.de : undefined }, '', enAdresse(vers, id)); }
addEventListener('popstate', async (ev) => {
  if (!S.compagnie) return;
  if (!(await peutQuitter())) { if (ici) history.pushState({ vers: ici[0], id: ici[1] }, '', enAdresse(...ici)); return; }
  ici = ev.state ? [ev.state.vers, ev.state.id] : lireAdresse();
  montrer(...ici);
});
// « #/carte » : avec la barre, le navigateur ne cherche pas un élément du même nom pour y défiler
function lireAdresse() {
  const [nom, id = null] = location.hash.replace(/^#\/?/, '').split('/');
  return [['p-', 'tab-'].map((x) => x + nom).find((p) => PAGES[p]) || accueil(), id];
}
brancherNavigation(aller);

// ---------- Menus ----------
const GROUPES = [['', ['p-tableau', 'p-journee']], ['Ventes', ['tab-pipeline', 'p-soumissions', 'p-courriels']], ['Chantiers', ['p-chantiers', 'p-calendrier', 'p-carte', 'p-heures', 'p-equipe']], ['Argent', ['p-factures', 'p-rentabilite']], [' ', ['p-automatisations', 'p-reglages']]];
const listePages = () => GROUPES.map(([nom, l]) => [nom, l.filter(permise)]).filter(([, l]) => l.length).map(([nom, l]) => `${nom && !estEquipe() ? `<h2 class="kx-groupe"><span>${nom}</span></h2>` : ''}${l.map((p) => `<button type="button" class="kx-rb" data-page="${p}" aria-label="${PAGES[p].nom}">${ico(PAGES[p].icone, 'kx-rail-ico')}<span>${PAGES[p].nom}</span></button>`).join('')}`).join('');
function dessinerMenus() {
  $('desktop-sidebar-nav').innerHTML = `<div class="kx-liste"><b class="kx-glisse" hidden></b>${listePages()}</div>`;
  const bas = estEquipe() ? ['p-journee', 'p-calendrier', '+', 'p-carte'] : estVendeur() ? ['tab-pipeline', 'p-soumissions', '+', 'p-calendrier'] : ['p-tableau', 'tab-pipeline', '+', avecProduction() ? 'p-chantiers' : 'p-soumissions'];
  $('barre-bas').innerHTML = bas.map((p) => (p === '+' ? `<button type="button" class="kx-plus" data-creer aria-label="${estEquipe() ? 'Pointer' : 'Créer'}">${ico(estEquipe() ? 'horloge' : 'plus')}</button>` : `<button type="button" data-page="${p}">${ico(PAGES[p].icone)}${PAGES[p].court || PAGES[p].nom}</button>`)).join('') + `<button type="button" data-menu>${ico('menu')}Menu</button>`;
  $('b-chercher').innerHTML = `${ico('loupe')}<span>Rechercher</span><kbd>Ctrl K</kbd>`;
  marquerCourriels();
  $('b-relire').innerHTML = ico('tourner');
  $('b-creer').hidden = $('b-chercher').hidden = $('b-alertes').hidden = estEquipe();
}
// Les réponses de clients pas encore lues, sur le bouton Courriel du menu
function marquerCourriels() {
  const n = courriels.nonLus();
  for (const b of document.querySelectorAll('[data-page="p-courriels"]')) {
    b.querySelector('.pastille')?.remove();
    if (n) b.insertAdjacentHTML('beforeend', `<span class="pastille">${n > 99 ? '99+' : n}</span>`);
  }
}
function placerGlisse() {
  const glisse = document.querySelector('.kx-glisse'), actif = document.querySelector('#desktop-sidebar-nav .on');
  if (!glisse) return;
  glisse.hidden = !actif;
  if (actif) glisse.style.transform = `translateY(${actif.offsetTop}px)`;
}
addEventListener('resize', placerGlisse);
// Une rÃ©ponse de client se voit sans recharger la page
setInterval(() => { if (S.compagnie && !S.horsLigne && !estEquipe() && document.visibilityState === 'visible') relire('courriels').then(marquerCourriels, () => {}); }, 60000);
function feuille(titre, choix) {
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete(titre)}</div><div class="feuille">${choix.map(([, nom, icone], k) => `<button type="button" data-k="${k}">${ico(icone)}${nom}</button>`).join('')}</div>`);
  f.addEventListener('click', (ev) => { const b = ev.target.closest('[data-k]'); if (b) { f.close(); choix[b.dataset.k][0](); } });
}
const creer = () => (estEquipe() ? heures.ouvrirPointage() : feuille('Que voulez-vous ajouter ?', [
  [() => nouveauLead(), 'Un client', 'personne'],
  ...(planifie() ? [[() => chantiers.nouveauChantier(), 'Un chantier', 'casque'], [() => factures.nouvelleFacture(), 'Une facture', 'dollar'], [() => chantiers.nouvelleDepense(), 'Une dépense', 'carte'], [() => heures.ouvrirPointage(), 'Des heures de travail', 'horloge']] : [])
]));
// Téléphone : le même menu, qui glisse de la gauche
function menuComplet() {
  const f = fenetre(`<header><b>${e(S.compagnie.nom)}</b><button type="button" data-fermer aria-label="Fermer">✕</button></header><nav class="kx-liste" aria-label="Pages">${listePages()}</nav><button type="button" class="kx-rb" data-moi>${ico('personne', 'kx-rail-ico')}<span>Mon compte</span></button>`, 'tiroir');
  f.querySelector(`[data-page="${page}"]`)?.classList.add('on');
  // La fenêtre vit hors de « app » : elle change de page elle-même
  f.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-page], [data-moi]');
    if (b || ev.target === f) f.close();
    if (b?.dataset.page) aller(b.dataset.page); else if (b) $('menu-compte').showPopover();
  });
}

function dessinerCompte() {
  document.querySelectorAll('[data-initiales]').forEach((x) => { x.textContent = initiales(S.profil.nom); });
  document.querySelectorAll('[data-nom]').forEach((x) => { x.textContent = S.profil.nom; });
  document.querySelectorAll('[data-courriel]').forEach((x) => { x.textContent = S.profil.courriel; });
  $('menu-compte').innerHTML = `<header><b>${e(S.profil.nom)}</b><small>${e(S.profil.courriel)}<br>${e(S.compagnie.nom)}</small></header><hr>
    ${compagnies.length > 1 ? compagnies.filter((c) => c.id !== S.compagnie.id).map((c) => `<button type="button" data-compagnie="${e(c.id)}">${ico('immeuble')}Ouvrir ${e(c.nom)}</button>`).join('') + '<hr>' : ''}
    <button type="button" data-theme-bouton>${ico(document.documentElement.classList.contains('dark') ? 'soleil' : 'lune')}${document.documentElement.classList.contains('dark') ? 'Mode clair' : 'Mode sombre'}</button>
    ${estVendeur() && S.branchements?.gmail?.outlook ? `<button type="button" data-compte="outlook">${ico('envoi')}${S.branchements.gmail.actif && S.branchements.gmail.fournisseur === 'outlook' ? `Outlook : ${e(S.branchements.gmail.adresse)}` : 'Brancher mon Outlook'}</button>` : ''}
    ${estVendeur() && S.branchements?.gmail?.offert ? `<button type="button" data-compte="gmail">${ico('envoi')}${S.branchements.gmail.actif ? `Gmail : ${e(S.branchements.gmail.adresse)}` : 'Envoyer avec mon Gmail'}</button>` : ''}
    ${estEquipe() ? '' : `<button type="button" data-compte="telephone">${ico('cloche')}Alertes sur cet appareil</button>`}
    <button type="button" data-compte="mdp">${ico('bouclier')}Changer mon mot de passe</button>
    <button type="button" data-compte="sortir">${ico('sortie')}Se déconnecter</button>`;
}
$('menu-compte').addEventListener('click', async (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  $('menu-compte').hidePopover();
  if (b.dataset.compagnie) { localStorage.setItem('crm_compagnie', b.dataset.compagnie); location.hash = ''; return location.reload(); }
  if (b.dataset.compte === 'outlook') return essayer(async () => { const r = await base.appelClient({ action: 'outlook_relier', compagnie: S.compagnie.id }); if (r.ok) location.assign(r.url); else dire(r.erreur, 'error'); });
  if (b.dataset.compte === 'gmail') return essayer(async () => { const r = await base.appelClient({ action: 'gmail_relier', compagnie: S.compagnie.id }); if (r.ok) location.assign(r.url); else dire(r.erreur, 'error'); });
  if (b.dataset.compte === 'telephone') return telephone.ouvrirTelephone();
  if (b.dataset.compte === 'mdp') return nouveauMotDePasse();
  if (b.dataset.compte === 'sortir' && (await peutQuitter())) {
    if (enAttente().length) { await envoyerFile(); if (enAttente().length) return dire('Des pointages attendent le réseau. Déconnectez-vous une fois qu’ils sont envoyés.', 'error'); }
    effacerInstantane();
    await telephone.quitter();
    await base.deconnecter(); location.hash = ''; location.reload(); }
});

// Tout ce dont la cloche a besoin, relu quelle que soit la page ouverte
const CLOCHE = ['leads', 'soumissions', 'suivis', 'extras', 'factures', 'paiements', 'virements', 'chantiers', 'affectations', 'equipes', 'employes', 'heures', 'quickbooks'];
let connues = null, relu = 0, enRelecture = false;
const cleAlerte = (a) => `${a.titre}|${a.vers.join()}|${a.nouvelle || ''}`;
// Le nombre sur la cloche ne compte que ce qui n'a pas encore été vu sur cet appareil. Aucun nom n'y est gardé, seulement une empreinte.
const cleVues = () => `crm_cloche:${S.compagnie.id}:${S.profil?.courriel || ''}`;
const empreinteAlerte = (a) => { const t = `${a.titre.replace(/ de \d+ j$/, '')}|${a.vers.join()}|${a.nouvelle || ''}|${a.vers[0] === 'lead' ? S.leads.find((x) => x.id === a.vers[1])?.relance_le || '' : ''}`; let h = 5381, g = 52711; for (const c of t) { const n = c.codePointAt(0); h = Math.imul(h, 33) ^ n; g = Math.imul(g, 31) ^ n; } return `${(h >>> 0).toString(36)}${(g >>> 0).toString(36)}`; };
let vuesIci = [];
const lireVues = () => { try { return JSON.parse(localStorage.getItem(cleVues())) || []; } catch { return vuesIci; } };
function noterVues(liste) { vuesIci = liste.map(empreinteAlerte); try { localStorage.setItem(cleVues(), JSON.stringify(vuesIci)); } catch { /* stockage refusé */ } }
$('menu-alertes').addEventListener('toggle', (ev) => { if (ev.newState === 'open' && S.compagnie) { noterVues(alertes()); $('b-alertes').querySelector('.pastille')?.remove(); } });
function dessinerAlertes(annoncer = false) {
  if (!S.compagnie || estEquipe()) return;
  const liste = alertes(), neuves = annoncer && connues ? liste.filter((a) => a.nouvelle && !connues.has(cleAlerte(a))) : [];
  connues = new Set(liste.map(cleAlerte));
  if (neuves.length) dire(neuves.length === 1 ? neuves[0].titre : `${neuves.length} nouvelles alertes : ouvrez la cloche`);
  if ($('menu-alertes').matches(':popover-open')) noterVues(liste);
  const vues = new Set(lireVues()), nombre = liste.filter((a) => !vues.has(empreinteAlerte(a))).length;
  $('b-alertes').innerHTML = `${ico('cloche')}${nombre ? `<span class="pastille">${nombre > 99 ? '99+' : nombre}</span>` : ''}`;
  $('menu-alertes').innerHTML = `<header><b>À faire et alertes</b><small>${liste.length ? `${liste.length} à regarder` : 'Rien ne presse.'}</small></header><hr><ul>${liste.map((a, k) => `<li><button type="button" data-k="${k}">${ico(a.icone, `kx-ico ${a.niveau === 'grave' ? 'mal' : ''}`)}<span>${e(a.titre)}<small>${e(a.detail)}${a.depuis ? ` · depuis le ${dateCourte(String(a.depuis).length > 10 ? ymd(new Date(a.depuis)) : a.depuis)}` : ''}</small></span></button></li>`).join('')}</ul>`;
  $('menu-alertes').onclick = (ev) => { const b = ev.target.closest('[data-k]'); if (b) { $('menu-alertes').hidePopover(); ouvrir(...liste[b.dataset.k].vers); } };
}
export const ouvrir = (genre, id) => (genre === 'nouveau-client' ? nouveauLead() : genre === 'importer-clients' ? importer.importerClients() : genre === 'nouvelle-soumission' ? soumissions.preparerSoumission() : genre === 'nouvelle-facture' ? factures.nouvelleFacture() : genre === 'lead' ? aller('tab-pipeline', id) : genre === 'soumission' ? aller('p-soumissions', id) : genre === 'chantier' ? aller('p-chantiers', id) : genre === 'facture' ? aller('p-factures', id) : genre === 'vente' ? essayer(() => chantiers.chantierDepuisSoumission(S.soumissions.find((x) => x.id === id))) : genre === 'gagne' ? essayer(() => chantiers.planifierLead(id)) : aller(genre, id));

// ---------- Recherche partout (Ctrl K) ----------
function chercher() {
  if (estEquipe() || document.querySelector('dialog[open]')) return;
  const f = fenetre(`<div class="ck-head">${ico('loupe')}<input type="search" placeholder="Client, chantier, soumission, facture…" aria-label="Rechercher partout"><button type="button" data-fermer aria-label="Fermer">✕</button></div><div class="ck-list"></div>`, 'chercheur');
  const champ = f.querySelector('input'), liste = f.querySelector('.ck-list');
  const plat = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const dessiner = () => {
    const q = plat(champ.value.trim()), a = (...t) => !q || plat(t.join(' ')).includes(q);
    const groupes = [
      ['Pages', Object.keys(PAGES).filter(permise).filter((p) => q && a(PAGES[p].nom)).map((p) => [PAGES[p].nom, '', p])],
      ['Clients', S.leads.filter((l) => a(l.entreprise, l.contact, l.telephone, l.courriel, l.adresse)).map((l) => [l.entreprise, l.telephone, 'lead', l.id])],
      ['Chantiers', estVendeur() ? [] : S.chantiers.filter((c) => a(c.numero, nomChantier(c), c.adresse, c.client?.nom, c.client?.telephone)).map((c) => [nomChantier(c), nomStatut(c.statut), 'chantier', c.id])],
      ['Soumissions', S.soumissions.filter((x) => a(x.numero, x.client?.nom, x.client?.adresse)).map((x) => [`N° ${x.numero} · ${x.client?.nom || 'Sans nom'}`, `${argent(totauxSoumission(x).net)} · ${STATUTS[x.statut] || ''}`, 'soumission', x.id])],
      ['Factures', S.factures.filter((x) => a(x.numero, x.client?.nom)).map((x) => [`Facture n° ${x.numero} · ${x.client?.nom || ''}`, '', 'facture', x.id])],
      ['Personnel', S.employes.filter((x) => q && a(x.nom, x.telephone, x.metier)).map((x) => [x.nom, equipeDe(x.equipe_id)?.nom || '', 'p-equipe']).filter(() => !estVendeur())]
    ].filter(([, l]) => l.length);
    liste.innerHTML = groupes.map(([n, l]) => `<p class="ck-group">${n}</p>${l.slice(0, 6).map(([t, d, genre, id]) => `<button type="button" class="ck-item" data-genre="${genre}" data-id="${e(id || '')}">${e(t)}<small>${e(d)}</small></button>`).join('')}`).join('') || '<p class="vide">Rien ne correspond.</p>';
    liste.querySelector('.ck-item')?.classList.add('is-sel');
  };
  champ.oninput = dessiner;
  champ.onkeydown = (ev) => {
    const tous = [...liste.querySelectorAll('.ck-item')], i = tous.findIndex((x) => x.matches('.is-sel'));
    if (ev.key === 'Enter') { ev.preventDefault(); tous[i]?.click(); }
    if (!['ArrowDown', 'ArrowUp'].includes(ev.key) || !tous.length) return;
    ev.preventDefault();
    tous[i]?.classList.remove('is-sel');
    const n = tous[(i + (ev.key === 'ArrowDown' ? 1 : -1) + tous.length) % tous.length];
    n.classList.add('is-sel'); n.scrollIntoView({ block: 'nearest' });
  };
  liste.onclick = (ev) => { const b = ev.target.closest('.ck-item'); if (b) { f.close(); ouvrir(b.dataset.genre, b.dataset.id || null); } };
  dessiner(); champ.focus();
}
addEventListener('keydown', (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k' && S.compagnie) { ev.preventDefault(); chercher(); } });

// ---------- Aux couleurs de l'entreprise ----------
function habiller() {
  const c = S.compagnie, fonce = couleur(c.couleur, '#242426'), accent = couleur(c.accent, '#ffd65a'), defaut = accent.toLowerCase() === '#ffd65a';
  $('couleurs')?.remove();
  document.head.insertAdjacentHTML('beforeend', `<style id="couleurs">${styleDocument(fonce, accent, c.ecriture || encre(fonce), encre(accent))}
    :root{--or:${accent};--fonce:${fonce};--sur-or:${encre(accent)};--sur-fonce:${c.ecriture || encre(fonce)}${(c.ecriture || encre(fonce)) === '#ffffff' ? '' : ';--nuit-bien:#14603a;--nuit-mal:#a1261b'};--or-nuit:${contraste(accent, fonce) >= 3 ? accent : encre(fonce)};--barre-actif:${contraste(accent, '#242426') >= 3 ? accent : '#fff'}${defaut ? '' : `;--fond-fin:color-mix(in srgb, ${accent} 26%, #f6f4ee)`}}
    ${defaut ? '' : `html:not(.dark){--accent:color-mix(in srgb, ${accent} 65%, #000)}`}</style>`);
  const logo = image(c.logo);
  $('b-nom').innerHTML = logo ? `${marque(c)}<span>${e(c.nom)}</span>` : marque(c);
  $('rail-marque').innerHTML = logo ? `<img src="${e(logo)}" alt="">` : e(initiales(c.nom).slice(0, 1));
  $('rail-nom').textContent = c.nom;
  document.title = `${c.nom} · CRM`;
}

let compagnies = [];
const bandeauHaut = (html) => { $('avis-haut').hidden = !html; $('avis-haut').innerHTML = html; };
// Le réseau revient : la file part, puis le CRM se rouvre au complet
async function reseauRevenu() {
  if (!S.compagnie) return;
  const avant = enAttente().length;
  await envoyerFile();
  if (enAttente().length) return;
  if (S.horsLigne) { if (!enSaisie()) location.reload(); return; }
  if (avant) { rafraichir(); dire('Le réseau est revenu : vos pointages sont envoyés.'); }
}
addEventListener('online', reseauRevenu);
setInterval(() => { if (S.compagnie && (S.horsLigne || enAttente().length) && navigator.onLine !== false) reseauRevenu(); }, 45000);

async function demarrer() {
  try { await demarrerEnLigne(); } catch (x) {
    // Sans réponse du serveur : on ouvre le pointage avec ce que l'appareil a gardé
    const garde = lireInstantane();
    if (!garde || !sansReponse(x) || S.compagnie) throw x;
    console.warn(x);
    await ouvrirApplication(garde.compagnie, garde.profil, () => ouvrirInstantane(garde));
    bandeauHaut('Pas de réseau. Vous pouvez pointer : tout partira au retour du réseau. <button type="button" class="recharger">Réessayer</button>'); document.querySelector('.recharger').onclick = () => location.reload();
  }
}
async function demarrerEnLigne() {
  const session = await base.session();
  $('ecran-connexion').hidden = Boolean(session);
  if (!session) return;
  // Propriétaire avec la double vérification activée : le code de l'application est exigé avant d'entrer
  const aal = await base.aal();
  if (aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { $('ecran-connexion').hidden = false; return mfaChallengeUI(); }
  compagnies = await base.compagnies();
  // Une alerte touchée ouvre l'entreprise qu'elle concerne
  const voulue = new URLSearchParams(location.search).get('entreprise');
  if (voulue) { if (compagnies.some((c) => c.id === voulue)) localStorage.setItem('crm_compagnie', voulue); history.replaceState(history.state, '', location.pathname + location.hash); }
  // Au retour d'une inscription, c'est la nouvelle entreprise qui s'ouvre, même si la personne en avait déjà une
  const neuve = localStorage.getItem('crm_nouvelle'), venue = neuve && compagnies.findLast((c) => c.nom === neuve);
  if (venue) localStorage.setItem('crm_compagnie', venue.id);
  localStorage.removeItem('crm_nouvelle');
  const compagnie = compagnies.find((c) => c.id === localStorage.getItem('crm_compagnie')) || compagnies[0];
  if (!compagnie) { await base.deconnecter(); $('ecran-connexion').hidden = false; return dire('Ce compte n’est relié à aucune entreprise.', 'error'); }
  const profil = await base.profil(compagnie.id, session.user.email);
  // Obligatoire pour un propriétaire : ce compte protège toute l'entreprise
  if (profil.role === 'proprietaire' && !(await base.mfaFactors()).totp.some((f) => f.status === 'verified')) { $('ecran-connexion').hidden = false; return forcerMfa(); }
  await ouvrirApplication(compagnie, profil, async () => { await toutRelire(); garderInstantane(); });
  envoyerFile().then(() => { if (page && !enSaisie()) rafraichir(); });
  if (!estEquipe()) { await apresOuverture(); depot.auRetour(); }
}
async function ouvrirApplication(compagnie, profil, charger) {
  ouvrirDonnees(base, compagnie, profil);
  brancherAdresses(base.chercherAdresse);
  const outils = { base, compagnie, profil: S.profil, aller, adresse, empiler, revenir, ouvrir, noterVente, annulerVente, noterEnvoi, noterSoumission, noterLead, coordonnerLead, nouveauLead, ouvrirSoumission: (id) => aller('p-soumissions', id), preparerSoumission: soumissions.preparerSoumission, habiller,
    creerChantier: chantiers.chantierDepuisSoumission, modelesPrets, planifierLead: chantiers.planifierLead, chantierDuLead: chantiers.chantierDuLead, vendreSoumission: soumissions.vendreSoumission, ouvrirChantier: (id) => aller('p-chantiers', id), rafraichir, ecrireAu, preparerCourriel, apresMessage: () => { if (page === 'p-courriels') courriels.rendre(); }, ouvrirClient: (id) => { aller('tab-pipeline'); return ouvrirLead(id); }, menus: () => dessinerMenus(), ouvrirFacture: (id) => { factures.ouvrir(id); aller('p-factures'); }, nouvelleFacture: factures.nouvelleFacture, finirChantier: chantiers.finirChantier, ligneFacture: factures.ligneFacture, demanderDepot: depot.demanderDepot, depotAttendu: depot.depotAttendu, etatDemande: depot.etatDemande, signerSurPlace: depot.signerSurPlace, ouvrirPointage: heures.ouvrirPointage, corrigerHeure: heures.corrigerHeure, suivreQb };
  // Un vendeur signe la vente ; le bureau planifie, facture et ouvre les chantiers
  if (estVendeur()) { const bureau = async () => dire('Bravo pour la vente. Le bureau planifie la suite.'); Object.assign(outils, { creerChantier: bureau, planifierLead: bureau, chantierDuLead: () => null, ouvrirChantier: () => {} }); }
  document.body.classList.toggle('vendeur', estVendeur());
  habiller(); dessinerMenus(); dessinerCompte();
  courriels.demarrer(outils); telephone.demarrer(outils); demarrerEnvois(outils); demarrerQb(outils); demarrerPipeline(outils); depot.demarrer(outils); importer.demarrer({ ...outils, voirClients: (anciens) => { voirClients(anciens); return aller('tab-pipeline'); } });
  for (const m of [tableau, soumissions, chantiers, calendrier, carte, heures, rentabilite, factures, equipe, reglages, automatisations]) m.demarrer(outils);
  await charger();
  $('app').hidden = false;
  ici = lireAdresse();
  await montrer(...ici);
}
// Au retour de Stripe, de Facebook ou de QuickBooks, puis l'état de l'abonnement
async function apresOuverture() {
  const q = new URLSearchParams(location.search), appeler = (corps) => base.appelClient({ compagnie: S.compagnie.id, ...corps });
  if (['retour', 'code', 'state', 'error', 'realmId'].some((k) => q.has(k))) history.replaceState(history.state, '', location.pathname + location.hash);
  if (q.get('retour') === 'stripe') { const r = await appeler({ action: 'stripe_verifier' }); dire(r.actif ? 'Le paiement en ligne est activé.' : 'Stripe n’a pas fini de vérifier votre compte. Revenez dans les réglages pour continuer.', r.actif ? undefined : 'error'); }
  if (q.get('retour') === 'abonnement') dire('Merci. Votre abonnement s’active dans quelques instants.');
  try { const r = await appeler({ action: 'branchements' }); if (r.ok) S.branchements = r; } catch (x) { console.warn(x); }
  telephone.rappeler();
  if (q.get('state')?.startsWith('qb-')) await reglages.finirQb(q.get('code'), q.get('state'), q.get('realmId')); else if (q.get('state')?.startsWith('gm-')) await reglages.finirGmail(q.get('code'), q.get('state')); else if (q.get('state')?.startsWith('ms-')) await reglages.finirOutlook(q.get('code'), q.get('state')); else if (q.has('code') && q.has('state')) await reglages.finirMeta(q.get('code'), q.get('state'));
  if (q.has('state')) aller('automatisations', 'comptes');
  if (estVendeur()) { dessinerCompte(); if (!enSaisie()) rafraichir(); return; }
  if (qbBranche() && !enSaisie()) rafraichir();
  const a = S.compagnie.abonnement, reste = S.compagnie.essai_fin ? Math.round((new Date(`${S.compagnie.essai_fin}T12:00:00`) - new Date().setHours(12, 0, 0, 0)) / 864e5) : 0, bouton = '<button type="button" data-page="p-reglages" data-id="abonnement">Voir l’abonnement</button>';
  const aVerifier = S.branchements?.verification?.requise && S.profil.role === 'proprietaire';
  document.body.classList.toggle('essai-non-verifie', Boolean(S.branchements?.verification?.requise));
  bandeauHaut(aVerifier && a !== 'fini' && !(a === 'essai' && reste < 0) ? 'Vérifiez votre entreprise pour écrire à vos clients. <button type="button" data-page="p-reglages" data-id="entreprise">Vérifier</button>' : a === 'fini' || (a === 'essai' && reste < 0) ? `Votre ${a === 'fini' ? 'abonnement' : 'essai'} est terminé. Vos données restent lisibles et exportables, mais rien ne peut être ajouté. ${bouton}` : a === 'retard' ? `Le dernier paiement de votre abonnement n’a pas passé. ${bouton}` : a === 'essai' ? `${reste ? `Essai gratuit : encore ${reste} jour${reste > 1 ? 's' : ''}.` : 'Dernier jour de l’essai gratuit.'} ${bouton}` : '');
}

$('app').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-page], [data-creer], [data-menu], [data-telephone], #b-creer, #b-chercher, #b-relire');
  if (!b) return;
  if (b.dataset.page) return aller(b.dataset.page, b.dataset.id);
  if ('menu' in b.dataset) return menuComplet();
  if ('telephone' in b.dataset) return telephone.ouvrirTelephone();
  if (b.id === 'b-chercher') return chercher();
  if (b.id !== 'b-relire') return creer();
  b.classList.add('tourne');
  essayer(async () => { await toutRelire(); await rendre(); dessinerAlertes(); marquerCourriels(); }, 'Les données n’ont pas pu être relues.').then((ok) => { b.classList.remove('tourne'); if (ok) dire('À jour.'); });
});
document.addEventListener('click', (ev) => {
  if (!ev.target.closest('[data-theme-bouton]')) return;
  const sombre = document.documentElement.classList.toggle('dark');
  try { localStorage.setItem('crm_theme', sombre ? 'sombre' : 'clair'); } catch { /* stockage refusé */ }
  if (S.compagnie) { dessinerCompte(); if (page) PAGES[page].module.dessiner?.(); }
});
// Relu chaque minute, et tout de suite au retour dans l'application : un client, un collègue ou une équipe a pu écrire. Jamais pendant une saisie.
async function relireSeul() {
  const m = page && PAGES[page].module;
  if (!m || !S.compagnie || enRelecture || document.hidden || S.horsLigne || navigator.onLine === false || enSaisie()) return;
  enRelecture = true;
  try {
    await relire(...new Set([...(m.fixe ? [] : m.tables || []), ...(estEquipe() ? [] : CLOCHE)]));
    relu = Date.now();
    if (m.tables && !m.fixe && !enSaisie() && PAGES[page].module === m) m.dessiner();
    dessinerAlertes(true); garderInstantane();
  } catch { /* réseau perdu : au prochain tour */ } finally { enRelecture = false; }
}
setInterval(relireSeul, 60000);
for (const [cible, quand] of [[document, 'visibilitychange'], [window, 'focus']]) cible.addEventListener(quand, () => { if (Date.now() - relu > 5000) relireSeul(); });
// Une alerte touchée pendant que le CRM est ouvert
navigator.serviceWorker?.addEventListener('message', async (ev) => {
  const { chemin, compagnie: id } = ev.data?.alerte || {};
  if (!chemin || !S.compagnie) return;
  if (id !== S.compagnie.id && compagnies.some((c) => c.id === id)) { if (await peutQuitter()) location.assign(`/?entreprise=${encodeURIComponent(id)}${chemin.slice(1)}`); return; }
  location.hash = chemin.replace(/^\/#?/, '#');
});
// L'application s'ouvre même sans réseau (sauf pendant les essais)
if (location.protocol === 'https:' && window.parent === window) navigator.serviceWorker?.register('sw.js').catch(console.warn);

// ---------- Connexion ----------
const souvenir = 'crm_courriel';
try { $('c-courriel').value = localStorage.getItem(souvenir) || ''; } catch { /* stockage refusé */ }
$('connexion').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const bouton = ev.target.querySelector('.lg-submit'), courriel = $('c-courriel').value.trim();
  if (bouton.disabled) return;
  bouton.disabled = true;
  const mdp = $('c-mdp').value;
  try {
    await base.connecter(courriel, mdp);
    try { if ($('c-souvenir').checked) localStorage.setItem(souvenir, courriel); else localStorage.removeItem(souvenir); } catch { /* stockage refusé */ }
    // Au plus 3 appareils à la fois : celui-ci vient d'ouvrir une session, on vérifie avant d'entrer
    const v = await base.appelClient({ action: 'appareil_verifier' });
    if (!v.ok) {
      await base.deconnecter();
      if (v.refuseAppareil) tropDAppareils(courriel, mdp); else dire(v.erreur || 'La connexion a échoué.', 'error');
    } else {
      $('c-mdp').value = '';
      await essayer(demarrer, 'Vos données n’ont pas pu être lues. Vérifiez votre connexion et réessayez.');
    }
  } catch { dire('Courriel ou mot de passe incorrect.', 'error'); }
  bouton.disabled = false;
});
// Sortie si quelqu'un se retrouve enfermé : un code au courriel du compte déconnecte tous ses appareils
function tropDAppareils(courriel, mdp) {
  formulaire({ titre: 'Trop d’appareils à la fois', aide: 'Ce compte est déjà ouvert sur 3 appareils. Fermez-en un, ou déconnectez-les tous : un code part par courriel pour confirmer que c’est bien vous.', champs: [],
    bouton: 'Déconnecter tous mes appareils',
    envoyer: async () => {
      const r = await base.appelClient({ action: 'appareils_code_envoyer', courriel, mdp });
      if (!r.ok) { dire(r.erreur, 'error'); return false; }
      saisirCodeAppareils(courriel, mdp);
    } });
}
function saisirCodeAppareils(courriel, mdp) {
  formulaire({ titre: 'Entrez le code reçu par courriel', aide: `Un code à 6 chiffres vient de partir vers ${courriel}. Il fonctionne 15 minutes.`,
    champs: [{ nom: 'code', titre: 'Code à 6 chiffres', requis: true }], bouton: 'Confirmer',
    envoyer: async (v) => {
      const r = await base.appelClient({ action: 'appareils_code_confirmer', courriel, code: v.code });
      if (!r.ok) { dire(r.erreur, 'error'); return false; }
      dire('Vos appareils sont déconnectés. Reconnexion…');
      await essayer(async () => { await base.connecter(courriel, mdp); location.reload(); }, 'Reconnectez-vous à la main.');
    } });
}
// Double vérification (propriétaires) : le code de l'application, exigé à chaque connexion une fois activée
function mfaChallengeUI() {
  formulaire({ titre: 'Double vérification', aide: 'Entrez le code à 6 chiffres de votre application d’authentification.',
    champs: [{ nom: 'code', titre: 'Code à 6 chiffres', requis: true }], bouton: 'Confirmer',
    autre: ['J’ai perdu mon téléphone', () => { mfaRecuperer(); }],
    envoyer: async (v) => {
      const f = (await base.mfaFactors()).totp.find((x) => x.status === 'verified');
      if (!f) { dire('Aucune double vérification active. Reconnectez-vous.', 'error'); return false; }
      try { const ch = await base.mfaChallenge(f.id); await base.mfaVerifier(f.id, ch.id, v.code.replace(/\D/g, '')); }
      catch { dire('Ce code n’est pas le bon.', 'error'); return false; }
      await essayer(demarrer, 'Vos données n’ont pas pu être lues. Vérifiez votre connexion et réessayez.');
    } });
}
// Téléphone perdu : un code de récupération retire la double vérification (une neuve s'active tout de suite après)
function mfaRecuperer() {
  formulaire({ titre: 'Perdu votre téléphone ?', aide: 'Un de vos codes de récupération retire la double vérification de ce compte. On vous fera tout de suite en activer une nouvelle.',
    champs: [{ nom: 'courriel', titre: 'Courriel', type: 'email', requis: true, valeur: $('c-courriel').value },
      { nom: 'mdp', titre: 'Mot de passe', type: 'password', requis: true },
      { nom: 'code', titre: 'Code de récupération', requis: true }], bouton: 'Retirer la double vérification',
    envoyer: async (v) => {
      const r = await base.appelClient({ action: 'mfa_recup_utiliser', courriel: v.courriel, mdp: v.mdp, code: v.code });
      if (!r.ok) { dire(r.erreur, 'error'); return false; }
      dire('Double vérification retirée. Reconnexion…');
      await essayer(async () => { await base.connecter(v.courriel, v.mdp); location.reload(); }, 'Reconnectez-vous à la main.');
    } });
}
// Obligatoire pour un propriétaire : pas de bouton pour fermer, seule l'activation fait entrer dans le CRM
async function forcerMfa() {
  let insc;
  try { insc = await base.mfaEnroler(); } catch { dire('L’activation n’a pas pu démarrer. Vérifiez votre connexion et reconnectez-vous.', 'error'); return; }
  const f = formulaire({ titre: 'Double vérification obligatoire', aide: 'Ce compte protège toute l’entreprise : scannez ce code avec une application comme Google Authenticator ou 1Password, puis entrez le code à 6 chiffres qu’elle affiche.',
    champs: [{ html: `<img src="${e(insc.totp.qr_code)}" alt="Code QR" width="200" height="200">` },
      { html: `<p>Impossible de scanner ? Entrez ce code dans l’application : <strong>${e(insc.totp.secret)}</strong></p>` },
      { nom: 'code', titre: 'Code à 6 chiffres', requis: true }], bouton: 'Activer',
    envoyer: async (v) => {
      try { await base.mfaInscrire(insc.id, v.code.replace(/\D/g, '')); } catch { dire('Ce code n’est pas le bon.', 'error'); return false; }
      const r = await base.appelClient({ action: 'mfa_recup_generer' });
      if (!r.ok) dire('La double vérification est activée, mais les codes de récupération n’ont pas pu être créés. Écrivez-nous si vous perdez votre téléphone.', 'error');
      montrerCodesRecup(r.ok ? r.codes : []);
    } });
  f.addEventListener('cancel', (ev) => ev.preventDefault());
  f.querySelector('[data-fermer]')?.remove();
}
// Les 8 codes ne sont montrés qu'une fois : sans eux, un téléphone perdu enfermerait dehors pour de bon
function montrerCodesRecup(codes) {
  const f = fenetre(`${enTete('Notez vos codes de récupération')}<p>Chacun ne sert qu'une fois, pour retirer la double vérification si vous perdez votre téléphone. Gardez-les en lieu sûr : ils ne seront plus jamais affichés.</p><ul class="mfa-codes">${codes.map((c) => `<li>${e(c)}</li>`).join('')}</ul><button type="button" class="mfa-note">Je les ai notés</button>`, 'mfa-codes-fenetre');
  f.querySelector('[data-fermer]')?.remove();
  f.addEventListener('cancel', (ev) => ev.preventDefault());
  f.querySelector('.mfa-note').onclick = async () => { f.close(); await essayer(demarrer, 'Vos données n’ont pas pu être lues. Vérifiez votre connexion et réessayez.'); };
}
// Mot de passe oublié : le lien reçu par courriel ramène ici. Même réponse que le compte existe ou non.
$('c-oublie').addEventListener('click', async () => {
  const courriel = $('c-courriel').value.trim();
  if (!courriel) { $('c-courriel').focus(); return dire('Inscrivez d’abord votre courriel.', 'error'); }
  try { await base.motDePasseOublie(courriel); } catch (x) { console.error(x); }
  dire('Si ce courriel a un compte, un lien vient d’y être envoyé.');
});
$('c-oeil').addEventListener('click', () => { $('c-mdp').type = $('c-mdp').type === 'text' ? 'password' : 'text'; });
function nouveauMotDePasse() {
  formulaire({ titre: 'Nouveau mot de passe', champs: [{ nom: 'un', titre: 'Nouveau mot de passe', type: 'password', requis: true }, { nom: 'deux', titre: 'Encore une fois', type: 'password', requis: true }],
    envoyer: async (v) => {
      if (v.un !== v.deux) { dire('Les deux mots de passe ne sont pas identiques.', 'error'); return false; }
      try { await base.changerMotDePasse(v.un); } catch (x) { console.error(x); dire('Ce mot de passe est refusé : choisissez-en un plus long ou différent de l’ancien.', 'error'); return false; }
      dire('Mot de passe enregistré.');
    } });
}
base.surRecuperation(nouveauMotDePasse);
// « Créer un compte » n'apparaît que si les inscriptions sont ouvertes
if (navigator.onLine !== false) base.appelClient({ action: 'inscription' }).then((r) => { $('c-inscription').hidden = !r?.ouvert; }, () => {});

essayer(demarrer, 'Le CRM ne répond pas. Vérifiez votre connexion et rechargez la page.');
