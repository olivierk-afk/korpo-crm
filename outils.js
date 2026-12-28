// Outils communs à toutes les pages : icônes, messages, fenêtres, formulaires, dates.
import { ymd, midi, plusJours, heureTexte, ferme, conge, erreurCourriel, erreurTelephone } from './calcul.js';

export const $ = (id) => document.getElementById(id);
export const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const image = (u) => (/^(https:\/\/|blob:|data:image\/(png|jpeg|webp);base64,)/.test(u || '') ? u : '');
// Redessine sans perdre la position des zones qui défilent
// Sur téléphone, chaque rangée d'un tableau devient une fiche : ses cellules portent le nom de leur colonne
export function legender(zone) {
  for (const t of zone.querySelectorAll('.ui-table')) {
    const noms = [...t.querySelectorAll('thead th')].map((x) => x.textContent.replace(/[↑↓]/g, '').trim());
    for (const r of t.querySelectorAll(':is(tbody, tfoot) tr')) { let i = 0; for (const c of r.children) { c.dataset.nom = noms[i] || ''; i += c.colSpan; } }
  }
}
export function peindre(zone, html) {
  const avant = [...zone.querySelectorAll('[data-defile]')].map((x) => [x.dataset.defile, x.scrollLeft, x.scrollTop]);
  zone.innerHTML = html;
  legender(zone);
  for (const [nom, gauche, haut] of avant) { const x = zone.querySelector(`[data-defile="${nom}"]`); if (x) x.scrollTo(gauche, haut); }
}
// Quelqu’un écrit ou choisit : on ne redessine pas sous ses doigts
export const enSaisie = () => Boolean(document.querySelector('dialog[open], .kx-choix :popover-open')) || (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'search');
export const initiales = (nom) => String(nom || '?').trim().split(/\s+/).map((m) => m[0]).slice(0, 2).join('').toUpperCase();
export const tel = (n) => String(n || '').replace(/[^\d+]/g, '');

// Changer de page : la fonction vient de app.js
// Le retour dit où il mène : la fiche d'où l'on vient, sinon la liste
const FICHES = { 'tab-pipeline': 'Fiche du client', 'p-soumissions': 'Soumission', 'p-chantiers': 'Chantier', 'p-factures': 'Facture' };
export const boutonRetour = (liste) => `<button type="button" data-retour>← ${FICHES[history.state?.de] || liste}</button>`;
export let aller = () => {};
export const brancherNavigation = (f) => { aller = f; };

// ---------- Icônes au trait, les mêmes que le portail ----------
const T = {
  maison: '<path d="M3 11.5 12 4l9 7.5M6 10v10h12V10"/>',
  dollar: '<path d="M12 3v18M16.5 7.5c-.8-1.3-2.4-2-4.5-2-2.6 0-4.3 1.2-4.3 3.1 0 4.4 9 2.2 9 6.6 0 2-1.9 3.3-4.7 3.3-2.3 0-4.1-.9-4.9-2.4"/>',
  barres: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
  courbe: '<path d="m3 17 6-6 4 4 8-8M15 7h6v6"/>',
  grille: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  bulle: '<path d="M21 11.5c0 4.1-4 7.5-9 7.5-1.2 0-2.4-.2-3.4-.6L4 20l1.3-3.6C3.9 15 3 13.3 3 11.5 3 7.4 7 4 12 4s9 3.400 9 7.500Z"/>',
  sablier: '<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>',
  coche: '<circle cx="12" cy="12" r="9"/><path d="m8 12.500 3 3 5-6"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
  poubelle: '<path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  telephone: '<path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  boussole: '<circle cx="12" cy="12" r="9"/><path d="m15.500 8.500-2 5-5 2 2-5Z"/>',
  cloche: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0"/>',
  photo: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
  alerte: '<path d="M12 4 2.500 20h19ZM12 10v4M12 17h.01"/>',
  liste: '<path d="M8 5h8v3H8zM8 6.500H5V21h14V6.500h-3M9 12h6M9 16h6"/>',
  courriel: '<path d="M3 6h18v12H3zM3 7l9 7 9-7"/>',
  cible: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  fichier: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6"/>',
  calendrier: '<path d="M4 6h16v15H4zM4 10h16M8 3v5M16 3v5"/>',
  crayon: '<path d="M4 20l1-4L16 5l3 3L8 19ZM14 7l3 3"/>',
  eclair: '<path d="M13 3 5 14h6l-1 7 8-11h-6Z"/>',
  bouclier: '<path d="M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6Z"/>',
  reglages: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>',
  personne: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.500-4 4.500-6 8-6s6.500 2 8 6"/>',
  personnes: '<circle cx="9" cy="8" r="3.500"/><path d="M3 20c1-3.500 3.500-5 6-5s5 1.500 6 5M16 5a3.500 3.500 0 0 1 0 7M17 15c2 .5 3.500 2 4 5"/>',
  lune: '<path d="M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500Z"/>',
  soleil: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500 19 19M5 19l1.500-1.500M17.500 6.500 19 5"/>',
  envoi: '<path d="M12 15V4M8 8l4-4 4 4M4 15v5h16v-5"/>',
  reception: '<path d="M12 4v11M8 11l4 4 4-4M4 15v5h16v-5"/>',
  tourner: '<path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5"/>',
  etoile: '<path d="m12 3 2.700 5.700 6.300.8-4.600 4.300 1.200 6.200-5.600-3.100-5.600 3.100 1.200-6.200L3 9.500l6.300-.8Z"/>',
  immeuble: '<path d="M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3"/>',
  loupe: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.500-3.500"/>',
  horloge: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  carte: '<path d="M3 6h18v12H3zM3 10h18M7 15h4"/>',
  lien: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  sortie: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  boite: '<path d="M3 8l9-4 9 4v9l-9 4-9-4ZM3 8l9 4 9-4M12 12v9"/>',
  pipeline: '<path d="M4 4h4v16H4zM10 4h4v11h-4zM16 4h4v7h-4z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  casque: '<path d="M3 18h18M5 18v-3a7 7 0 0 1 14 0v3M9.500 8.500V5h5v3.500M9.500 8.500V13M14.500 8.500V13"/>',
  epingle: '<path d="M12 21s7-6.500 7-11.500a7 7 0 0 0-14 0C5 14.500 12 21 12 21Z"/><circle cx="12" cy="9.500" r="2.500"/>',
  equilibre: '<path d="M12 4v16M7 20h10M5 7h14M5 7l-3 7a3.500 3.500 0 0 0 6 0ZM19 7l-3 7a3.500 3.500 0 0 0 6 0Z"/>',
  pluie: '<path d="M7 15a4.500 4.500 0 0 1 .5-9 5.500 5.500 0 0 1 10.500 2A3.500 3.500 0 0 1 17.500 15M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  neige: '<path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9"/>',
  nuage: '<path d="M7 18a4.500 4.500 0 0 1 .5-9 5.500 5.500 0 0 1 10.500 2A3.500 3.500 0 0 1 17.500 18Z"/>',
  gauche: '<path d="m15 5-7 7 7 7"/>',
  droite: '<path d="m9 5 7 7-7 7"/>',
  arret: '<path d="M7 7h10v10H7z"/>',
  jouer: '<path d="M8 5l11 7-11 7Z"/>'
};
export const ico = (nom, classe = 'kx-ico') => `<svg class="${classe}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${classe === 'kx-rail-ico' ? 1.9 : 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${T[nom] || ''}</svg>`;

// ---------- Messages : au plus trois, un même message ne se répète pas ----------
export function dire(message, type = 'success') {
  const zone = $('toast-container'), erreur = type === 'error', el = document.createElement('div');
  el.className = `sn-toast sn-${erreur ? 'error' : 'success'}`;
  el.setAttribute('role', erreur ? 'alert' : 'status');
  el.innerHTML = `<span class="sn-ico" aria-hidden="true">${erreur ? '!' : '✓'}</span><span class="sn-msg">${e(String(message).replace(/\s*✓\s*$/, ''))}</span><button type="button" class="sn-x" aria-label="Fermer">✕</button>`;
  const fermer = () => { el.classList.add('sn-out'); setTimeout(() => el.remove(), 250); };
  el.querySelector('.sn-x').onclick = fermer;
  [...zone.children].filter((x) => x.querySelector('.sn-msg').textContent === el.querySelector('.sn-msg').textContent).forEach((x) => x.remove());
  zone.append(el);
  while (zone.children.length > 3) zone.firstElementChild.remove();
  // Une fenêtre ouverte couvre toute la page : la liste repasse devant elle
  try { zone.hidePopover(); } catch { /* pas encore ouverte */ }
  zone.showPopover();
  setTimeout(fermer, erreur ? 6000 : 3800);
}

// Un refus de la base s'explique ; rien n'est annoncé comme enregistré avant sa réponse
// La base a répondu, mais refuse une valeur : ce n'est pas la connexion
const REFUSEES = ['23514', '23502', '22003', '22P02', '22007', '22008'];
export async function essayer(quoi, texte = 'Rien n’a été enregistré. Vérifiez votre connexion et réessayez.') {
  try { await quoi(); return true; } catch (x) {
    console.error(x);
    dire(x?.code === '42501' ? 'Votre accès ne permet pas cette action.' : x?.code === 'P0001' ? x.message : REFUSEES.includes(x?.code) ? 'Rien n’a été enregistré : un nombre ou une date n’est pas accepté. Vérifiez vos champs, puis réessayez.' : texte, 'error');
    return false;
  }
}

// ---------- Fenêtres ----------
export function fenetre(html, classe = '') {
  const f = document.createElement('dialog');
  f.className = `fenetre ${classe}`;
  f.innerHTML = html;
  // Seuls ✕, « Annuler » et Échap ferment : un clic à côté ne doit pas effacer la saisie
  f.addEventListener('click', (ev) => { if (ev.target.closest('[data-fermer]')) f.close(); });
  f.addEventListener('close', () => f.remove());
  document.body.append(f);
  f.showModal();
  return f;
}
export const enTete = (titre) => `<header><h3>${e(titre)}</h3><button type="button" data-fermer aria-label="Fermer">✕</button></header>`;

// Des listes déroulantes pour trier une liste : une seule valeur permise ne se propose pas
export const listesFiltre = (choisis, listes) => listes.map(([cle, tout, valeurs]) => (valeurs.length > 1 || choisis[cle] ? `<select class="ui-input" data-tri="${cle}" aria-label="${e(tout)}"><option value="">${e(tout)}</option>${valeurs.map(([v, n]) => `<option value="${e(v)}"${choisis[cle] === v ? ' selected' : ''}>${e(n)}</option>`).join('')}</select>` : '')).join('');
export const confirmer = (titre, texte, bouton = 'Supprimer') => new Promise((repondre) => {
  const f = fenetre(`<form method="dialog" class="kx-pipe-fiche">${enTete(titre)}<p>${e(texte)}</p><button type="submit" class="danger">${e(bouton)}</button><button type="button" data-fermer class="plus-tard">Annuler</button></form>`, 'petite');
  f.querySelector('form').onsubmit = () => repondre(true);
  f.addEventListener('close', () => repondre(false)); // sans effet si la réponse est déjà donnée
});

// ---------- Date et heure : le même bouton et le même panneau partout ----------
let serie = 0;
const libelle = (genre, v) => (genre === 'heure' ? (v ? heureTexte(v) : 'Aucune heure')
  : v ? midi(v).toLocaleDateString('fr-CA', { weekday: 'short', day: 'numeric', month: 'short', ...(v.slice(0, 4) === ymd().slice(0, 4) ? {} : { year: 'numeric' }) }) : 'Choisir une date');

export function choix(genre, nom, titre, valeur = '', vide = false) {
  const id = `kx-choix-${++serie}`;
  return `<div class="kx-periode kx-choix" data-genre="${genre}"${vide ? ' data-vide' : ''}><span>${titre}</span><input type="hidden" name="${nom}" value="${e(valeur || '')}">
    <button type="button" class="kx-periode-btn" popovertarget="${id}">${libelle(genre, valeur)}</button><div id="${id}" class="kx-periode-menu" popover="auto"></div></div>`;
}
function contenuDate(valeur, mois, vide) {
  const premier = midi(mois + '-01'), nb = new Date(premier.getFullYear(), premier.getMonth() + 1, 0).getDate(), auj = ymd();
  const voisin = (n) => ymd(new Date(premier.getFullYear(), premier.getMonth() + n, 1, 12)).slice(0, 7);
  return `<div class="raccourcis">${[['Aujourd’hui', 0], ['Demain', 1], ['Dans 3 jours', 3], ['Dans 1 semaine', 7], ['Dans 2 semaines', 14]].map(([n, j]) => `<button type="button" data-valeur="${plusJours(auj, j)}">${n}</button>`).join('')}${vide ? '<button type="button" data-valeur="">Aucune date</button>' : ''}</div>
    <div class="mois"><button type="button" data-mois="${voisin(-1)}" aria-label="Mois précédent">‹</button><b>${premier.toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' })}</b><button type="button" data-mois="${voisin(1)}" aria-label="Mois suivant">›</button></div>
    <div class="jours">${['D', 'L', 'M', 'M', 'J', 'V', 'S'].map((j) => `<i>${j}</i>`).join('')}${'<i></i>'.repeat(premier.getDay())}${Array.from({ length: nb }, (_, i) => {
    const v = `${mois}-${String(i + 1).padStart(2, '0')}`;
    return `<button type="button" data-valeur="${v}" class="${v === valeur ? 'is-active' : v === auj ? 'auj' : ''}${ferme(v) ? ' ferme' : ''}"${conge(v) ? ` title="${e(conge(v))}"` : ''}>${i + 1}</button>`;
  }).join('')}</div>`;
}
const QUARTS = Array.from({ length: 73 }, (_, i) => `${String(5 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
const contenuHeure = (valeur, vide) => [...(vide ? [''] : []), ...new Set([...QUARTS, ...(valeur ? [valeur] : [])].sort())].map((h) => `<button type="button" data-valeur="${h}" class="${h === valeur ? 'is-active' : ''}">${libelle('heure', h)}</button>`).join('');

export function poserChoix(champ, valeur) { const bloc = champ.closest('.kx-choix'); champ.value = valeur; bloc.querySelector('.kx-periode-btn').textContent = libelle(bloc.dataset.genre, valeur); }
function placer(menu) {
  const r = menu.previousElementSibling.getBoundingClientRect();
  const haut = r.bottom + 6 + menu.offsetHeight > innerHeight ? Math.max(8, r.top - menu.offsetHeight - 6) : r.bottom + 6;
  Object.assign(menu.style, { left: `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`, top: `${haut}px` });
}
document.addEventListener('toggle', (ev) => {
  const bloc = ev.target.closest?.('.kx-choix');
  if (!bloc || ev.newState !== 'open') return;
  const valeur = bloc.querySelector('input').value, vide = 'vide' in bloc.dataset;
  ev.target.innerHTML = bloc.dataset.genre === 'date' ? contenuDate(valeur, (valeur || ymd()).slice(0, 7), vide) : contenuHeure(valeur, vide);
  placer(ev.target);
  (ev.target.querySelector('.is-active') || ev.target.querySelector('[data-valeur="07:00"]'))?.scrollIntoView({ block: 'nearest' });
}, true);
document.addEventListener('click', (ev) => {
  const b = ev.target.closest?.('.kx-choix .kx-periode-menu button');
  if (!b) return;
  const bloc = b.closest('.kx-choix'), menu = b.closest('.kx-periode-menu'), champ = bloc.querySelector('input');
  ev.preventDefault();
  if (b.dataset.mois) { menu.innerHTML = contenuDate(champ.value, b.dataset.mois, 'vide' in bloc.dataset); return placer(menu); }
  poserChoix(champ, b.dataset.valeur);
  menu.hidePopover();
  champ.dispatchEvent(new Event('change', { bubbles: true }));
}, true);

// ---------- Adresse avec suggestions : la position sert à la carte et à l'itinéraire ----------
let chercherAdresse = async () => [];
export const brancherAdresses = (f) => { chercherAdresse = f; };
export const champAdresse = (v = {}, titre = 'Adresse des travaux') => `<div class="champ-adresse"><label>${titre}<input name="adresse" maxlength="200" autocomplete="off" value="${e(v.adresse || '')}" placeholder="Numéro, rue, ville"></label>
  <input type="hidden" name="lat" value="${e(v.lat ?? '')}"><input type="hidden" name="lng" value="${e(v.lng ?? '')}"><div class="suggestions" hidden></div><small>${v.lat ? 'Placée sur la carte.' : 'Choisissez une suggestion pour la placer sur la carte.'}</small></div>`;
let attente;
document.addEventListener('input', (ev) => {
  const bloc = ev.target.name === 'adresse' && ev.target.closest('.champ-adresse');
  if (!bloc) return;
  bloc.querySelector('[name=lat]').value = bloc.querySelector('[name=lng]').value = '';
  bloc.querySelector('small').textContent = 'Choisissez une suggestion pour la placer sur la carte.';
  clearTimeout(attente);
  const q = ev.target.value.trim(), liste = bloc.querySelector('.suggestions');
  if (q.length < 5) { liste.hidden = true; return; }
  attente = setTimeout(async () => {
    let trouves = [];
    try { trouves = await chercherAdresse(q); } catch (x) { console.warn(x); }
    if (ev.target.value.trim() !== q) return;
    liste.innerHTML = trouves.map((a) => `<button type="button" data-lat="${Number(a.lat)}" data-lng="${Number(a.lng)}">${e(a.nom)}</button>`).join('');
    liste.hidden = !trouves.length;
  }, 300);
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest?.('.suggestions button');
  if (!b) return;
  const bloc = b.closest('.champ-adresse');
  bloc.querySelector('[name=adresse]').value = b.textContent;
  bloc.querySelector('[name=lat]').value = b.dataset.lat;
  bloc.querySelector('[name=lng]').value = b.dataset.lng;
  bloc.querySelector('small').textContent = 'Placée sur la carte.';
  b.parentElement.hidden = true;
});

// ---------- Formulaires décrits en données ----------
// champ : { nom, titre, type, valeur, options, requis, max, min, pas, aide, vide } ; un tableau de champs = une rangée
function champHtml(c) {
  if ('html' in c) return c.html;
  const v = c.valeur ?? '', requis = c.requis ? ' required' : '', aide = c.aide ? `<small>${e(c.aide)}</small>` : '';
  if (c.type === 'date' || c.type === 'heure') return choix(c.type, c.nom, c.titre, v, c.vide);
  if (c.type === 'adresse') return champAdresse(v || {}, c.titre);
  if (c.type === 'case') return `<label class="case"><input name="${c.nom}" type="checkbox"${v ? ' checked' : ''}> ${c.titre}</label>`;
  if (c.type === 'liste') return `<label>${c.titre}<select name="${c.nom}"${requis}>${c.vide ? `<option value="">${e(c.vide === true ? '—' : c.vide)}</option>` : ''}${c.options.map(([o, t]) => `<option value="${e(o)}"${String(o) === String(v) ? ' selected' : ''}>${e(t)}</option>`).join('')}</select>${aide}</label>`;
  if (c.type === 'pastilles') return `<fieldset class="kx-pipe-etapes"><legend>${c.titre}</legend>${c.options.map(([o, t]) => `<label><input type="${c.plusieurs ? 'checkbox' : 'radio'}" name="${c.nom}" value="${e(o)}"${(c.plusieurs ? (v || []).includes(o) : String(o) === String(v)) ? ' checked' : ''}><span>${e(t)}</span></label>`).join('')}</fieldset>`;
  if (c.type === 'couleurs') return `<fieldset class="couleurs"><legend>${c.titre}</legend>${c.options.map((o) => `<label style="--c:${o}"><input type="radio" name="${c.nom}" value="${o}"${o === v ? ' checked' : ''} aria-label="${o}"><span></span></label>`).join('')}</fieldset>`;
  if (c.type === 'texte') return `<label>${c.titre}<textarea name="${c.nom}" rows="${c.lignes || 3}" maxlength="${c.max || 2000}"${requis}${c.exemple ? ` placeholder="${e(c.exemple)}"` : ''}>${e(v)}</textarea>${aide}</label>`;
  if (c.type === 'nombre') return `<label>${c.titre}<input name="${c.nom}" type="number" inputmode="decimal" min="${c.min ?? 0}"${c.max !== undefined ? ` max="${c.max}"` : ''} step="${c.pas || 'any'}" value="${e(v)}"${requis}>${aide}</label>`;
  if (c.type === 'photo') return `<label class="photo">${c.titre}<input name="${c.nom}" type="file" accept="image/*"${c.appareil ? ' capture="environment"' : ''}${requis}>${aide}</label>`;
  return `<label>${c.titre}<input name="${c.nom}" type="${c.type || 'text'}" value="${e(v)}" maxlength="${c.max || 200}"${c.type === 'password' ? ' autocomplete="new-password"' : ''}${requis}${c.exemple ? ` placeholder="${e(c.exemple)}"` : ''}>${aide}</label>`;
}
const enRangees = (champs) => champs.filter(Boolean).map((c) => (Array.isArray(c) ? `<div>${c.filter(Boolean).map(champHtml).join('')}</div>` : champHtml(c))).join('');

// envoyer(valeurs) renvoie false pour garder la fenêtre ouverte ; une erreur de la base la garde ouverte aussi
const refusee = (type, v) => (type === 'email' ? erreurCourriel(v) : type === 'tel' ? erreurTelephone(v) : '');
// Les autres pages : dit ce qui ne va pas et y ramène ; vrai si tout est bon
export function coordonneesBonnes(courriel, telephone) {
  for (const [champ, m] of [[telephone, erreurTelephone(telephone?.value)], [courriel, erreurCourriel(courriel?.value)]]) if (m) { dire(m, 'error'); const pli = champ.closest('details'); if (pli) pli.open = true; champ.focus(); return false; }
  return true;
}
export function formulaire({ titre, aide, champs, bouton = 'Enregistrer', envoyer, retirer, retirerTexte = 'Supprimer', autre, classe = '', pret }) {
  const f = fenetre(`<form class="kx-pipe-fiche" autocomplete="off">${enTete(titre)}${aide ? `<p>${e(aide)}</p>` : ''}${enRangees(champs)}<button type="submit">${e(bouton)}</button>${autre ? `<button type="button" class="autre">${e(autre[0])}</button>` : ''}${retirer ? `<button type="button" class="retirer">${e(retirerTexte)}</button>` : ''}</form>`, classe);
  const form = f.querySelector('form'), submit = f.querySelector('[type=submit]'), plats = champs.flat().filter((c) => c && c.nom);
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (submit.disabled) return; // un double envoi ne crée pas deux fiches
    const d = new FormData(form), v = {};
    for (const c of plats) {
      if (c.type === 'case') v[c.nom] = d.has(c.nom);
      else if (c.type === 'nombre') v[c.nom] = d.get(c.nom) === '' ? null : Number(d.get(c.nom));
      else if (c.type === 'adresse') Object.assign(v, { adresse: String(d.get('adresse') || '').trim(), lat: d.get('lat') ? Number(d.get('lat')) : null, lng: d.get('lng') ? Number(d.get('lng')) : null });
      else if (c.type === 'photo') v[c.nom] = d.get(c.nom)?.size ? d.get(c.nom) : null;
      else if (c.plusieurs) v[c.nom] = d.getAll(c.nom);
      else v[c.nom] = c.type === 'password' ? String(d.get(c.nom) ?? '') : String(d.get(c.nom) ?? '').trim();
    }
    const manque = plats.find((c) => c.requis && (v[c.nom] === '' || v[c.nom] === null));
    if (manque) { dire(`À remplir : ${manque.titre.replace(/<[^>]*>/g, '')}`, 'error'); return form.elements[manque.nom]?.focus?.(); }
    const faux = plats.find((c) => refusee(c.type, v[c.nom]));
    if (faux) { dire(refusee(faux.type, v[faux.nom]), 'error'); return form.elements[faux.nom]?.focus?.(); }
    submit.disabled = true;
    let fermer = false;
    await essayer(async () => { fermer = (await envoyer(v)) !== false; });
    submit.disabled = false;
    if (fermer) f.close();
  };
  if (retirer) f.querySelector('.retirer').onclick = async () => { let garde = false; if (await essayer(async () => { garde = (await retirer()) === false; }, 'Rien n’a été supprimé.') && !garde) f.close(); };
  // Une autre façon de faire la même chose : [texte, action]
  if (autre) f.querySelector('.autre').onclick = async (ev) => { ev.target.disabled = true; let garde = false; const fait = await essayer(async () => { garde = (await autre[1]()) === false; }); ev.target.disabled = false; if (fait && !garde) f.close(); };
  pret?.(form);
  if (matchMedia('(hover: hover)').matches) form.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), textarea')?.focus();
  return f;
}

// ---------- Photos : ramenées à 1600 px et compressées avant l'envoi ----------
export { reduirePhoto } from './photo.js';

// Un logo reste en PNG s'il est léger : certaines boîtes de courriel n'affichent pas le WebP
export const logoEnTexte = (c) => { const png = c.toDataURL('image/png'); return png.length <= 200000 ? png : c.toDataURL('image/webp', 0.9); };
export async function imageEnTexte(fichier, large, haut, logo = false) {
  const source = await createImageBitmap(fichier), k = Math.min(1, large / source.width, haut / source.height), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(source.width * k)); c.height = Math.max(1, Math.round(source.height * k));
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  source.close();
  return logo ? logoEnTexte(c) : c.toDataURL('image/webp', 0.78);
}

// Les champs moins courants passent sous « Plus de détails » : la fenêtre s'ouvre sur l'essentiel
export function replier(form, noms, ouvert = false) {
  const d = document.createElement('details');
  d.className = 'plus-loin'; d.open = ouvert;
  d.innerHTML = '<summary>Plus de détails</summary>';
  for (const n of noms) { const x = form.elements[n], bloc = (x instanceof RadioNodeList ? x[0] : x)?.closest('fieldset, .kx-choix, label') || null; if (bloc) d.append(bloc.closest('[data-champ]') || bloc); }
  for (const x of form.querySelectorAll(':scope > div:empty')) x.remove();
  form.querySelector('[type=submit]').before(d);
}

// ---------- Petits morceaux d'interface ----------
export const barre = (part, texte = '', trop = false) => `<div class="jauge${trop ? ' trop' : ''}" role="img" aria-label="${e(texte || `${Math.round(part)} %`)}"><i style="width:${Math.max(0, Math.min(100, part || 0))}%"></i></div>`;
export const vide = (texte, bouton = '') => `<div class="vide"><p>${texte}</p>${bouton}</div>`;
export const kpi = (nom, valeur, detail = '', classe = '') => `<div class="kx-kpi ${classe}"><small>${nom}</small><strong>${valeur}</strong><span>${detail}</span></div>`;
export const onglets = (liste, choisi, attribut) => `<div class="kx-segments" role="tablist">${liste.map(([c, n]) => `<button type="button" role="tab" ${attribut}="${c}" aria-selected="${c === choisi}">${n}</button>`).join('')}</div>`;
export function telecharger(nom, contenu, type = 'text/csv;charset=utf-8') {
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(new Blob([contenu], { type }));
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
}
// Une cellule qui commence par = + - @ serait exécutée comme une formule par Excel
export const csv = (lignes) => '\ufeff' + lignes.map((l) => l.map((x) => `"${String(typeof x === 'number' ? String(x).replace('.', ',') : x ?? '').replace(/^(?=[\t\r\n]|\s*[=+@]|\s*-(?!\d+(?:[.,]\d+)?$))/, '\'').replace(/([,\t])(?=\s*[=+@])/g, '$1\'').replace(/"/g, '""')}"`).join(';')).join('\r\n');
