// Créer le compte d'une entreprise : une demande, un lien reçu par courriel, puis un mot de passe.
import { echapper as e } from './doc/texte.js';
import { $, appel, habiller } from './public.js';
import { METIERS } from './metiers.js';

const jeton = location.hash.slice(1), arrivee = Date.now();
const carte = (html) => { $('cl-page').innerHTML = `<section class="cl-carte" tabindex="-1">${html}</section>`; };
const fin = (titre, texte, plus = '<a class="cl-btn creux" href="./">Retour à la connexion</a>') => { $('cl-page').innerHTML = `<section class="cl-carte cl-centre" tabindex="-1"><h1>${titre}</h1><p>${texte}</p><p class="cl-rang">${plus}</p></section>`; $('cl-page').firstElementChild.focus(); };
function surEnvoi(corps, apres) {
  const form = $('cl-form'), bouton = form.querySelector('button'), dire = (m) => { form.querySelector('.cl-erreur').textContent = m; };
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (bouton.disabled) return;
    const c = corps(form, dire);
    if (!c) return;
    bouton.disabled = true; dire('');
    const r = await appel(c);
    bouton.disabled = false;
    if (r.ok) apres(r, c); else dire(r.erreur);
  });
}
habiller({ nom: 'Korpo CRM', logo: 'img/logo.png', couleur: '#242426', accent: '#ffd65a' });
// Un lien reçu (nouveau compte ou invitation d'un employé) s'ouvre toujours ; le serveur décide s'il est bon
const etat = jeton ? null : await appel({ action: 'inscription' });
if (jeton) {
  const r = await appel({ action: 'confirmer', jeton });
  if (!r.ok) fin('Ce lien ne fonctionne plus', `${e(r.erreur)} Employé : demandez une nouvelle invitation à votre patron. Nouvelle entreprise : recommencez l’inscription.`, '<a class="cl-btn creux" href="./">J’ai déjà un compte</a>');
  else {
    carte(`<h1>${e(r.entreprise)}</h1><p class="cl-doux">${r.invitation ? 'Vous êtes invité à utiliser l’outil de votre entreprise.' : 'Dernière étape.'} Choisissez votre mot de passe. Votre courriel de connexion est ${e(r.courriel)}.</p><form id="cl-form" style="display:grid;gap:16px"><input type="hidden" autocomplete="username" value="${e(r.courriel)}">
      <label>Mot de passe (10 caractères ou plus)<input name="mdp" type="password" autocomplete="new-password" minlength="10" maxlength="72" required></label><label>Encore une fois<input name="deux" type="password" autocomplete="new-password" required></label><p class="cl-erreur" role="alert"></p><button class="cl-btn large">Ouvrir mon compte</button></form>`);
    surEnvoi((f, dire) => { if (f.elements.mdp.value !== f.elements.deux.value) { dire('Les deux mots de passe ne sont pas identiques.'); return null; } return { action: 'confirmer', jeton, mdp: f.elements.mdp.value }; },
      (x) => { history.replaceState(null, '', location.pathname); fin('Votre compte est prêt.', x.existant ? 'Ce courriel avait déjà un compte : connectez-vous avec votre mot de passe habituel. Celui que vous venez d’inscrire n’est pas utilisé.' : `Connectez-vous avec ${e(x.courriel)}.`, '<a class="cl-btn" href="./">Me connecter</a>'); });
  }
} else if (!etat.ok || !etat.ouvert) fin('Inscriptions fermées', etat.ok ? 'Les inscriptions en ligne ouvriront bientôt.' : e(etat.erreur));
else {
  carte(`<h1>Essayez le CRM ${etat.jours} jours, gratuitement</h1><p class="cl-doux">Aucune carte demandée. Votre compte s’ouvre dès que vous confirmez votre courriel.</p><form id="cl-form" style="display:grid;gap:16px">
    <label>Nom de l’entreprise<input name="entreprise" autocomplete="organization" maxlength="120" minlength="2" required></label>
    <fieldset class="cl-types"><legend>Quel type d’entrepreneur êtes-vous ?</legend><label><input type="radio" name="type" value="general" required><span><b>Entrepreneur général</b><small>Je gère tout le projet, souvent avec des sous-traitants.</small></span></label><label><input type="radio" name="type" value="specialise"><span><b>Entrepreneur spécialisé</b><small>Je fais surtout un métier : toiture, pavage, plomberie…</small></span></label></fieldset>
    <label id="i-metier" hidden>Votre métier<select name="metier">${Object.entries(METIERS).filter(([v]) => v !== 'general').map(([v, m]) => `<option value="${v}">${m.nom}</option>`).join('')}</select></label><p class="cl-doux" id="i-depart" hidden>Vos services et des modèles de soumission seront déjà prêts. Vous pourrez tout changer.</p>
    <label>Votre nom<input name="nom" autocomplete="name" maxlength="120" minlength="2" required></label><div class="cl-deux"><label>Courriel<input name="courriel" type="email" autocomplete="email" maxlength="160" required></label><label>Téléphone (facultatif)<input name="telephone" type="tel" autocomplete="tel" maxlength="30"></label></div>
    <label class="cl-piege" aria-hidden="true">Ne pas remplir<input name="site_web" tabindex="-1" autocomplete="off"></label>
    <label class="cl-coche"><input type="checkbox" name="consentement" required><span>J’accepte les <a href="${e(etat.conditions)}" target="_blank" rel="noopener">conditions d’utilisation</a>.</span></label><p class="cl-erreur" role="alert"></p><button class="cl-btn large">Recevoir mon lien</button></form>`);
  $('cl-form').addEventListener('change', (ev) => { if (ev.target.name === 'type') { $('i-metier').hidden = ev.target.value === 'general'; $('i-depart').hidden = false; } });
  surEnvoi((f) => ({ action: 'inscrire', ...Object.fromEntries(new FormData(f)), metier: f.elements.type.value === 'general' ? 'general' : f.elements.metier.value, consentement: f.elements.consentement.checked, duree: Date.now() - arrivee }), (_r, c) => fin('Regardez vos courriels.', `Un lien vient de partir vers ${e(c.courriel)}. Il fonctionne pendant 24 heures. Vérifiez aussi vos courriels indésirables.`));
}
addEventListener('hashchange', () => location.reload());
