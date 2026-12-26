// L'image de marque de l'entreprise, lue sur son site : elle choisit, puis tout le CRM, ses soumissions et ses factures la portent.
import { encre, contraste } from './calcul.js';
import { e, dire, fenetre, enTete } from './outils.js';

const image = (src) => new Promise((ok, non) => { const i = new Image(); i.onload = () => ok(i); i.onerror = non; i.src = src; });
// Le logo devient une petite image : un fichier SVG n'est jamais gardé tel quel
async function reduire(src) {
  const i = await image(src), l = i.naturalWidth || 480, h = i.naturalHeight || 240, k = Math.min(/^data:image\/svg/.test(src) ? Infinity : 1, 480 / l, 240 / h), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(l * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.9);
}
const fonce = (c) => contraste(c, '#ffffff');

export function ouvrirMarque({ appeler, site, actuel, choisir }) {
  const f = fenetre(`<form class="kx-pipe-fiche marque-site" novalidate>${enTete('Votre image de marque')}<p>Inscrivez l’adresse de votre site : le CRM y cherche votre logo et vos couleurs. Rien ne change avant votre accord.</p>
    <label>Votre site web<input name="adresse" inputmode="url" autocapitalize="none" autocomplete="url" maxlength="300" placeholder="monentreprise.ca" value="${e(site)}"></label><button type="submit">Lire mon site</button><div class="trouve" aria-live="polite"></div></form>`, 'marque');
  const form = f.querySelector('form'), boite = f.querySelector('.trouve'), lancer = f.querySelector('[type=submit]');
  let v = null;
  const dessiner = (r) => {
    const pastilles = (nom, liste) => `<fieldset class="nuancier"><legend>${nom === 'couleur' ? 'Couleur principale' : 'Couleur des boutons'}</legend>${liste.map((c) => `<label><input type="radio" name="${nom}" value="${c}"${c === v[nom] ? ' checked' : ''} aria-label="${c}"><span style="background:${c}"></span></label>`).join('')}</fieldset>`;
    const toutes = (c) => [...new Set([...r.couleurs, c])];
    boite.innerHTML = `${r.logos.length ? `<fieldset class="logos"><legend>Votre logo</legend>${r.logos.map((l, k) => `<label><input type="radio" name="logo" value="${k}"${k === v.logo ? ' checked' : ''}><span><img src="${e(l)}" alt="Logo ${k + 1}"></span></label>`).join('')}<label class="aucun"><input type="radio" name="logo" value=""${v.logo === '' ? ' checked' : ''}><span>Garder le mien</span></label></fieldset>` : '<p>Aucun logo trouvé : ajoutez-le vous-même dans « Entreprise ».</p>'}
      ${r.couleurs.length ? pastilles('couleur', toutes(v.couleur)) + pastilles('accent', toutes(v.accent)) : '<p>Aucune couleur claire trouvée : choisissez-les dans « Entreprise ».</p>'}<div class="apercu-marque"></div><button type="button" class="adopter">Utiliser cette image de marque</button>`;
    montrer(r);
  };
  const montrer = (r) => {
    const logo = v.logo === '' ? actuel.logo : r.logos[v.logo];
    boite.querySelector('.apercu-marque').innerHTML = `<small>Vos soumissions et votre CRM</small><div style="background:${v.couleur};color:${encre(v.couleur)}">${logo ? `<img src="${e(logo)}" alt="">` : `<b>${e(actuel.nom)}</b>`}<span style="background:${v.accent};color:${encre(v.accent)}">Accepter</span></div>${contraste(v.couleur, v.accent) < 1.6 ? '<p class="mal">Ces deux couleurs se ressemblent trop : vos boutons se verront mal.</p>' : ''}`;
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (lancer.disabled) return;
    const adresse = form.elements.adresse.value.trim();
    if (!adresse) return dire('Inscrivez l’adresse de votre site.', 'error');
    lancer.disabled = true; lancer.textContent = 'Lecture de votre site…'; boite.innerHTML = '';
    const r = await appeler({ action: 'marque_lire', adresse }).catch(() => ({ ok: false, erreur: 'Votre site n’a pas pu être lu. Vérifiez votre connexion.' }));
    lancer.disabled = false; lancer.textContent = 'Lire de nouveau';
    if (!r.ok) return dire(r.erreur, 'error');
    // Une image abîmée n'est pas proposée
    r.logos = (await Promise.all(r.logos.map((l) => image(l).then(() => l, () => null)))).filter(Boolean);
    r.couleurs = r.couleurs.filter((c) => /^#[0-9a-f]{6}$/.test(c));
    // La plus foncée des premières sert de fond ; la première qui s'en détache sert aux boutons
    const tete = r.couleurs.slice(0, 5), couleur = [...tete].sort((a, b) => fonce(b) - fonce(a)).find((c) => fonce(c) >= 4.5) || r.couleurs.find((c) => fonce(c) >= 4.5) || (r.couleurs.length ? '#242426' : actuel.couleur);
    v = { logo: r.logos.length ? 0 : '', couleur, accent: r.couleurs.find((c) => c !== couleur && contraste(c, couleur) >= 1.6) || (contraste(actuel.accent, couleur) >= 1.6 ? actuel.accent : '#ffffff') };
    dessiner(r);
    boite.onchange = (x) => { v[x.target.name] = x.target.name === 'logo' && x.target.value !== '' ? Number(x.target.value) : x.target.value; montrer(r); };
    boite.querySelector('.adopter').onclick = async (x) => {
      x.target.disabled = true;
      const logo = v.logo === '' ? null : await reduire(r.logos[v.logo]).catch(() => null);
      f.close(); choisir({ site: adresse, couleur: v.couleur, accent: v.accent, logo });
    };
    boite.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  return f;
}
