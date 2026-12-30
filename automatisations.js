// Page « Automatisations » : ce que le CRM envoie tout seul, un interrupteur par envoi.
import { e, dire, essayer, onglets } from './outils.js';
import { S, garderReglages, avecProduction } from './donnees.js';
import { TEXTOS } from './doc/messages.js';
import { servicesHtml, lireServices, demarrerServices, marquer, formulaireWeb } from './services.js';

const zone = document.getElementById('p-automatisations');
let onglet = 'envois';
const montrer = () => {
  zone.querySelectorAll('[data-volet]').forEach((v) => { v.hidden = v.dataset.volet !== onglet; });
  zone.querySelectorAll('[data-onglet]').forEach((b) => b.setAttribute('aria-selected', b.dataset.onglet === onglet));
};
export function ouvrir(id) { onglet = ['comptes', 'formulaire'].includes(id) ? id : 'envois'; montrer(); }
const COURRIEL = 'Part par courriel, de votre adresse. Reliez votre courriel dans « Mes comptes ».';
const TEXTO = 'Part par texto. Demande votre ligne d’affaires, branchée dans « Mes comptes ».';

const textos = () => S.reglages.textos || {};
// Caché tant qu’on ne sait pas si le compte est branché (services.js le montre ou le cache)
const pasActif = (besoin) => `<p class="aide mal" data-besoin="${besoin}" hidden><b>Pas encore actif : branchez votre ${besoin === 'gmail' ? 'courriel' : 'ligne de texto'}.</b> <button type="button" class="ui-btn ui-btn-outline" data-aller="${besoin}">Brancher</button></p>`;
function interrupteur(nom, titre, quand, note, actif, plus = '') {
  return `<div class="ui-card champs"><label class="case"><input type="checkbox" name="${nom}"${actif ? ' checked' : ''}> <b>${titre}</b></label><p class="aide">${quand} ${note}</p>${pasActif(note === TEXTO ? 'ligne' : 'gmail')}${plus}</div>`;
}
const texto = (cle, titre, quand) => interrupteur(cle, titre, quand, TEXTO, textos()[cle],
  `<details><summary>Voir le texte envoyé</summary><textarea name="${cle}_texte" rows="3" maxlength="480" aria-label="Texte : ${titre}">${e(textos()[`${cle}_texte`] || TEXTOS[cle])}</textarea></details>`);

export function rendre() {
  if (zone.contains(document.activeElement) && document.activeElement.matches('input, textarea, select')) return;
  const r = S.reglages, prod = avecProduction();
  zone.innerHTML = `<div class="tete"><div><h1>Automatisations</h1><p>Cochez ce que le CRM fait à votre place.</p></div></div>
    ${onglets([['envois', 'Envois'], ['comptes', 'Mes comptes'], ['formulaire', 'Formulaire']], onglet, 'data-onglet')}
    <div data-volet="envois"><form data-auto class="champs">
      <h2 class="ui-title">Nouveaux clients</h2>
      ${texto('manque', 'Répondre à un appel manqué', 'Dès qu’un appel est manqué.')}
      ${texto('demande', 'Confirmer une demande web', 'Dès qu’une demande arrive.')}
      ${texto('creneaux', 'Proposer deux heures de visite', 'Après une demande web.')}
      ${texto('rappel', 'Rappeler la visite', 'La veille.')}
      <h2 class="ui-title">Soumissions</h2>
      ${interrupteur('relance_auto', 'Relancer une soumission sans réponse', 'Après 3 jours, puis 5 jours plus tard.', COURRIEL, r.relance_auto)}
      ${interrupteur('reprise_auto', 'Reprendre les vieilles soumissions', 'Après 30 jours, puis une dernière fois après 90 jours.', COURRIEL, r.reprise_auto)}
      ${prod ? `<h2 class="ui-title">Après les travaux</h2>
      ${interrupteur('avis_auto', 'Demander un avis Google', '2 jours après la fin du chantier.', COURRIEL, r.avis_auto,
    `<label>Votre lien d’avis Google<input type="url" name="avis_lien" value="${e(r.avis_lien || '')}" placeholder="https://g.page/r/…"></label>`)}` : ''}
      <p class="aide">Gardez « ARRET » dans chaque texto : vos clients doivent pouvoir se désabonner. Si un client répond STOP, « ne pas appeler » se coche sur sa fiche et les envois arrêtent.</p>
      <button type="submit" class="ui-btn ui-btn-primary">Enregistrer</button>
    </form></div>
    <div data-volet="comptes">${servicesHtml()}</div>
    <div data-volet="formulaire">${formulaireWeb()}</div>`;
  montrer();
  lireServices(zone);
}

export function demarrer(outils) {
  zone.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-onglet]'), a = ev.target.closest('[data-aller]');
    if (t || a) { onglet = t ? t.dataset.onglet : 'comptes'; montrer(); }
    const o = a && zone.querySelector(`[data-option="${a.dataset.aller}"]`);
    if (o) { const g = o.parentElement.closest('details'); if (g) g.open = true; o.open = true; o.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  });
  demarrerServices(outils, zone);
  zone.addEventListener('change', marquer);
  zone.addEventListener('submit', async (ev) => {
    if (!('auto' in ev.target.dataset)) return;
    ev.preventDefault();
    const d = new FormData(ev.target), t = { ...textos() };
    for (const k of ['manque', 'demande', 'creneaux', 'rappel']) {
      t[k] = d.has(k); t[`${k}_texte`] = d.get(`${k}_texte`).trim();
      if (t[k] && !/ARR[EÊ]T/i.test(t[`${k}_texte`])) return dire('Gardez « ARRET » dans chaque texto envoyé.', 'error');
    }
    const champs = { textos: t, relance_auto: d.has('relance_auto'), reprise_auto: d.has('reprise_auto') };
    if (d.has('avis_lien')) {
      const lien = d.get('avis_lien').trim();
      if (lien && !lien.startsWith('https://')) return dire('Le lien d’avis doit commencer par https://', 'error');
      if (d.has('avis_auto') && !lien) return dire('Ajoutez votre lien d’avis Google.', 'error');
      Object.assign(champs, { avis_auto: d.has('avis_auto'), avis_lien: lien });
    }
    if (await essayer(() => garderReglages(champs))) dire('Réglages enregistrés.');
  });
}
