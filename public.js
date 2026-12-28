// Ce que les deux pages publiques partagent : parler au serveur sans compte, et porter les couleurs de l'entreprise.
import { URL_BASE, CLE, chercherAdresse } from './base.js';
import { echapper as e } from './doc/texte.js';
import { marque } from './doc/documents.js';
import { encre } from './calcul.js';

export const $ = (id) => document.getElementById(id);
// Pendant les essais, la page est dans un cadre du même site ; sur le site d'une entreprise, le navigateur refuse cet accès
const essai = (() => { try { return window.parent !== window && window.parent.CRM_ESSAI; } catch { return null; } })();
export async function appel(corps) {
  try {
    if (essai) return await essai.appelClient(corps);
    return await (await fetch(`${URL_BASE}/functions/v1/crm-client`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CLE }, body: JSON.stringify(corps) })).json();
  } catch { return { ok: false, erreur: 'Pas de connexion. Vérifiez votre réseau, puis réessayez.', reessayer: true }; }
}
export const adresses = (q) => (essai ? essai.chercherAdresse(q) : chercherAdresse(q));

export const appeler = (c, classe = 'cl-btn creux') => (c.telephone ? `<a class="${classe}" href="tel:${e(c.telephone.replace(/[^\d+]/g, ''))}">Appeler</a>` : '');
export const ecrire = (c) => (c.courriel ? `<a class="cl-btn creux" href="mailto:${e(c.courriel)}">Écrire un courriel</a>` : '');
export function habiller(c) {
  for (const [nom, couleur] of [['fonce', c.couleur], ['accent', c.accent]]) { document.documentElement.style.setProperty(`--${nom}`, couleur); document.documentElement.style.setProperty(`--sur-${nom}`, (nom === 'fonce' && c.ecriture) || encre(couleur)); }
  document.querySelector('meta[name="theme-color"]').content = c.couleur;
  $('cl-marque').innerHTML = marque(c);
}
// Lien échu, document annulé, réseau coupé : on dit quoi faire, avec le numéro de l'entreprise si on la connaît
export function fermer(r) {
  if (r.compagnie) habiller(r.compagnie);
  $('cl-page').innerHTML = `<section class="cl-carte cl-centre"><h1>${r.reessayer ? 'Pas de connexion' : 'Page non disponible'}</h1><p>${e(r.erreur)}</p><p class="cl-rang">${r.reessayer ? '<button type="button" class="cl-btn" data-recharger>Réessayer</button>' : ''}${r.compagnie ? appeler(r.compagnie, 'cl-btn') + ecrire(r.compagnie) : ''}</p></section>`;
  $('cl-page').querySelector('[data-recharger]')?.addEventListener('click', () => location.reload());
}
