// Créer le compte d'une entreprise : une demande, un lien reçu par courriel, puis un mot de passe.
import { echapper as e } from './doc/texte.js';
import { $, appel, habiller } from './public.js';
import { baseSupabase } from './base.js';
import { noter } from './mesure.js';

// Le bouton « Confirmer » du courriel du code ouvre #code-… : on arrive sur la case du code
const ancre = location.hash.slice(1), demandeLien = ancre.startsWith('code-') ? ancre.slice(5) : '', jeton = demandeLien ? '' : ancre, arrivee = Date.now();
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
// Les conditions s'ouvrent dans une fenêtre, sans quitter le formulaire. Si leur page ne se lit pas, le lien l'ouvre à part.
function lireConditions(adresse) {
  const lien = document.querySelector('[data-conditions]'), case1 = $('cl-form').elements.consentement;
  let d = null;
  lien.addEventListener('click', async (ev) => {
    if (new URL(adresse, location.href).origin !== location.origin) return;
    ev.preventDefault();
    if (!d) {
      const texte = await fetch(adresse).then((r) => (r.ok ? r.text() : ''), () => ''), page = new DOMParser().parseFromString(texte, 'text/html').querySelector('[data-texte]');
      if (!page) { location.href = adresse; return; }
      if (d) return;
      d = document.createElement('dialog');
      d.className = 'cl-dialogue cl-conditions';
      d.setAttribute('aria-labelledby', 'cl-cond-titre');
      d.innerHTML = '<header><h2 id="cl-cond-titre">Conditions <span>d’utilisation</span></h2><button type="button" class="cl-fermer" aria-label="Fermer">×</button></header><div class="cl-cond-texte" tabindex="0"></div><footer><button type="button" class="cl-btn creux">Fermer</button><button type="button" class="cl-btn" data-accepter>J’accepte</button></footer>';
      d.querySelector('.cl-cond-texte').append(...page.childNodes);
      d.addEventListener('click', (x) => { if (x.target === d || x.target.closest('button')) { if (x.target.closest('[data-accepter]')) case1.checked = true; d.close(); } });
      document.body.append(d);
    }
    if (!d.open) d.showModal();
    d.querySelector('.cl-cond-texte').scrollTop = 0;
  });
}
habiller({ nom: 'Korpo CRM', logo: 'img/logo.png', couleur: '#242426', accent: '#ffd65a' });
// Un lien reçu (nouveau compte ou invitation d'un employé) s'ouvre toujours ; le serveur décide s'il est bon
const etat = jeton || demandeLien ? null : await appel({ action: 'inscription' });
function motDePasse(r, jeton) {
    carte(`<h1>${e(r.entreprise)}</h1><p class="cl-doux">${r.invitation ? 'Vous êtes invité à utiliser l’outil de votre entreprise.' : 'Dernière étape.'} Choisissez votre mot de passe. Votre courriel de connexion est ${e(r.courriel)}.</p><form id="cl-form" style="display:grid;gap:16px"><input type="hidden" autocomplete="username" value="${e(r.courriel)}">
      <label>Mot de passe (10 caractères ou plus)<input name="mdp" type="password" autocomplete="new-password" minlength="10" maxlength="72" required></label><label>Encore une fois<input name="deux" type="password" autocomplete="new-password" required></label><p class="cl-erreur" role="alert"></p><button class="cl-btn large">Ouvrir mon compte</button></form>`);
    surEnvoi((f, dire) => { if (f.elements.mdp.value !== f.elements.deux.value) { dire('Les deux mots de passe ne sont pas identiques.'); return null; } return { action: 'confirmer', jeton, mdp: f.elements.mdp.value }; },
      async (x, envoye) => { history.replaceState(null, '', location.pathname); try { localStorage.setItem('crm_nouvelle', r.entreprise); } catch { /* navigation privée : la première entreprise s'ouvrira */ }
        if (!x.existant) {
          noter('crm-compte', '/crm/inscription');
          try { await baseSupabase().connecter(x.courriel, envoye.mdp); location.replace('./'); return; } catch { /* la connexion se fait à la main */ }
        }
        fin('Votre compte est prêt.', x.existant ? 'Ce courriel avait déjà un compte : connectez-vous avec votre mot de passe habituel. Celui que vous venez d’inscrire n’est pas utilisé.' : `Connectez-vous avec ${e(x.courriel)}.`, '<a class="cl-btn" href="./">Me connecter</a>'); });
}
function saisirCode(demande, courriel) {
  carte(`<h1>Entrez votre code</h1><p class="cl-doux">${courriel ? `Un code à 6 chiffres vient de partir vers ${e(courriel)}.` : 'Entrez le code à 6 chiffres écrit dans le courriel.'} Il fonctionne pendant 24 heures.${courriel ? ' Vérifiez aussi vos courriels indésirables.' : ''}</p><form id="cl-form" style="display:grid;gap:16px"><label>Code à 6 chiffres<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label><p class="cl-erreur" role="alert"></p><button class="cl-btn large">Continuer</button></form><p class="cl-rang"><a class="cl-btn creux" href="inscription.html">Recommencer</a></p>`);
  surEnvoi((f) => ({ action: 'confirmer', demande, code: f.elements.code.value }), (r) => motDePasse(r, r.jeton));
}
if (jeton) {
  const r = await appel({ action: 'confirmer', jeton });
  if (!r.ok) fin('Ce lien ne fonctionne plus', `${e(r.erreur)} Employé : demandez une nouvelle invitation à votre patron. Nouvelle entreprise : recommencez l’inscription.`, '<a class="cl-btn creux" href="./">J’ai déjà un compte</a>');
  else motDePasse(r, jeton);
} else if (demandeLien) saisirCode(demandeLien, '');
else if (!etat.ok || !etat.ouvert) fin('Inscriptions fermées', etat.ok ? 'Les inscriptions en ligne ouvriront bientôt.' : e(etat.erreur));
else {
  carte(`<h1>Essayez le CRM ${etat.jours} jours, gratuitement</h1><p class="cl-doux">Aucune carte demandée. Votre compte s’ouvre dès que vous entrez le code reçu par courriel.</p><p class="cl-doux">Après l’essai, à partir de 149 $ par mois si vous continuez. Sinon, vos données restent lisibles et exportables.</p><form id="cl-form" style="display:grid;gap:16px">
    <label>Nom de l’entreprise<input name="entreprise" autocomplete="organization" maxlength="120" minlength="2" required></label>
    <label>Votre nom<input name="nom" autocomplete="name" maxlength="120" minlength="2" required></label><div class="cl-deux"><label>Courriel<input name="courriel" type="email" autocomplete="email" maxlength="160" required></label><label>Téléphone (facultatif)<input name="telephone" type="tel" autocomplete="tel" maxlength="30"></label></div>
    <label class="cl-piege" aria-hidden="true">Ne pas remplir<input name="site_web" tabindex="-1" autocomplete="off"></label>
    <label class="cl-coche"><input type="checkbox" name="consentement" required><span>J’accepte les <a href="${e(etat.conditions)}" target="_blank" rel="noopener" data-conditions>conditions d’utilisation</a>.</span></label><p class="cl-erreur" role="alert"></p><button class="cl-btn large">Recevoir mon code</button></form><p class="cl-rang"><a class="cl-btn creux" href="./">J’ai déjà un compte : me connecter</a></p>`);
  noter('visite', '/crm/inscription');
  lireConditions(etat.conditions);
  surEnvoi((f) => ({ action: 'inscrire', ...Object.fromEntries(new FormData(f)), consentement: f.elements.consentement.checked, duree: Date.now() - arrivee }), (r, c) => { noter('crm-demande', '/crm/inscription'); saisirCode(r.demande || '', c.courriel); });
}
addEventListener('hashchange', () => location.reload());
