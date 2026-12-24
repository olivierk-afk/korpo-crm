// Le formulaire de demande d'une entreprise : sur son site (cadre) ou au bout d'une publicité.
// Adresse : demande.html?c=<entreprise>&source=meta|google|reference|porte&service=<clé>&integre
import { echapper as e } from './doc/texte.js';
import { reduirePhoto } from './photo.js';
import { $, adresses, appel, appeler, ecrire, habiller, fermer } from './public.js';

const q = new URLSearchParams(location.search), compagnie = q.get('c') || '', arrivee = Date.now(), lieux = new Map();
document.body.classList.toggle('integre', q.has('integre'));

const r = await appel({ action: 'formulaire', compagnie });
if (r.ok) dessiner(r.compagnie, r.services, r.photos || 0); else fermer(r);

function dessiner(c, services, max) {
  const photos = []; // { b64, vue }
  habiller(c);
  document.title = `Demande de soumission · ${c.nom}`;
  $('cl-page').innerHTML = `<section class="cl-carte"><h1>Parlez-nous de votre projet</h1><p class="cl-doux">${e(c.nom)} vous rappelle pour en discuter. C’est gratuit et sans engagement.</p>
    <form id="cl-demande" style="display:grid;gap:16px">
      ${services.length ? `<fieldset class="cl-choix"><legend>De quoi avez-vous besoin ?</legend>${services.map((s) => `<label><input type="radio" name="service" value="${e(s.cle)}"${q.get('service') === s.cle || services.length === 1 ? ' checked' : ''}><span>${e(s.nom)}</span></label>`).join('')}</fieldset>` : ''}
      <label>Décrivez votre projet<textarea name="details" rows="4" maxlength="2000" placeholder="Ce qu’il faut faire, les dimensions, l’urgence…"></textarea></label>
      ${max ? `<div class="cl-photos"><label class="cl-btn creux">Ajouter des photos<input type="file" accept="image/*" multiple></label><small>Facultatif, ${max} au plus. Une vue d’ensemble et un gros plan aident beaucoup.</small><div id="cl-vues"></div></div>` : ''}
      <label>Votre nom<input name="nom" autocomplete="name" maxlength="120" minlength="2" required></label>
      <div class="cl-deux"><label>Téléphone<input name="telephone" type="tel" autocomplete="tel" maxlength="30" placeholder="450 555-0100"></label><label>Courriel<input name="courriel" type="email" autocomplete="email" maxlength="160"></label></div>
      <label>Adresse des travaux (facultatif)<input name="adresse" autocomplete="street-address" list="cl-lieux" maxlength="200"></label><datalist id="cl-lieux"></datalist>
      <label class="cl-piege" aria-hidden="true">Ne pas remplir<input name="site_web" tabindex="-1" autocomplete="off"></label>
      <label class="cl-coche"><input type="checkbox" name="consentement" required><span>J’accepte que ${e(c.nom)} me contacte au sujet de cette demande.</span></label>
      <p class="cl-erreur" role="alert"></p>
      <button class="cl-btn large">Envoyer ma demande</button>
    </form></section>`;
  const form = $('cl-demande');
  let attente;
  const vues = () => { $('cl-vues').innerHTML = photos.map((p, i) => `<span><img src="${p.vue}" alt="Photo ${i + 1}"><button type="button" data-oter="${i}" aria-label="Retirer la photo ${i + 1}">✕</button></span>`).join(''); };
  form.querySelector('[type=file]')?.addEventListener('change', async (ev) => {
    const choisies = [...ev.target.files], dire = (m) => { form.querySelector('.cl-erreur').textContent = m; };
    ev.target.value = '';
    dire('');
    for (const f of choisies) {
      if (photos.length >= max) { dire(`${max} photos au plus.`); break; }
      // Réduite dans le navigateur : l'envoi reste rapide, et la position cachée dans la photo disparaît
      try { const b = await reduirePhoto(f, 1280), vue = await new Promise((ok, non) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = non; l.readAsDataURL(b); }); photos.push({ vue, b64: vue.split(',')[1] }); vues(); } catch { dire('Une photo ne peut pas être lue. Essayez-en une autre.'); }
    }
  });
  form.addEventListener('click', (ev) => { const b = ev.target.closest('[data-oter]'); if (b) { photos.splice(Number(b.dataset.oter), 1); vues(); } });
  form.elements.adresse.addEventListener('input', (ev) => {
    clearTimeout(attente);
    const texte = ev.target.value.trim();
    if (texte.length < 5 || lieux.has(texte)) return;
    attente = setTimeout(async () => { try { for (const l of await adresses(texte)) lieux.set(l.nom, l); $('cl-lieux').innerHTML = [...lieux.keys()].map((n) => `<option value="${e(n)}">`).join(''); } catch { /* les suggestions sont une aide, pas une obligation */ } }, 350);
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const x = Object.fromEntries([...new FormData(form)].filter(([, v]) => typeof v === 'string')), bouton = form.querySelector('.cl-btn.large'), dire = (m) => { form.querySelector('.cl-erreur').textContent = m; };
    if (bouton.disabled) return;
    if (!x.telephone.trim() && !x.courriel.trim()) { dire('Laissez un téléphone ou un courriel pour qu’on puisse vous répondre.'); form.elements.telephone.focus(); return; }
    bouton.disabled = true;
    dire(''); bouton.textContent = 'Envoi…';
    const lieu = lieux.get(x.adresse.trim()), rep = await appel({ action: 'demande', compagnie, ...x, consentement: form.elements.consentement.checked, source: q.get('source') || '', lat: lieu?.lat, lng: lieu?.lng, duree: Date.now() - arrivee, photos: photos.map((p) => p.b64) });
    bouton.disabled = false; bouton.textContent = 'Envoyer ma demande';
    if (!rep.ok) return dire(rep.erreur);
    $('cl-page').innerHTML = `<section class="cl-carte cl-centre" tabindex="-1"><h1>Merci, c’est reçu.</h1><p>${e(c.nom)} vous rappelle bientôt.${c.telephone ? ' C’est urgent ? Appelez tout de suite.' : ''}</p><p class="cl-rang">${appeler(c, 'cl-btn')}${ecrire(c)}</p></section>`;
    $('cl-page').firstElementChild.focus();
  });
}
