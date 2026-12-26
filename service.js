// La fiche d'un service : sa description, ses matériaux, ses heures et son prix.
// Elle est gardée avec les articles, que l'équipe de chantier ne lit pas ; la soumission calcule la marge à partir d'elle.
import { argent, argentCents, heuresTexte, pourcent, nombre, cent, somme, tauxMoyen, prixPourMarge, margeDe } from './calcul.js';
import { e, dire, formulaire } from './outils.js';
import { S, garder, garderReglages, avecProduction, estPatron } from './donnees.js';

export const ficheService = (cle) => S.articles.find((a) => a.service === cle);
const coutDe = (m) => somme(m, (x) => nombre(x.quantite) * nombre(x.prix));
// Un matériau déjà inscrit dans un autre service revient avec son prix
const connus = () => new Map(S.articles.flatMap((a) => a.materiaux || []).map((m) => [m.nom.toLowerCase(), m]));
export function resumeService(cle) {
  const a = ficheService(cle);
  if (!a) return 'Ajoutez la description, les matériaux et le prix';
  return [nombre(a.prix) ? argentCents(a.prix) : 'prix à inscrire', avecProduction() && nombre(a.cout) ? `matériaux ${argentCents(a.cout)}` : '', avecProduction() && nombre(a.heures) ? heuresTexte(nombre(a.heures)) : ''].filter(Boolean).join(' · ');
}

const rang = (m = {}) => `<div class="ligne-mat"><input data-m="nom" list="materiaux-connus" maxlength="120" placeholder="Matériau" aria-label="Matériau" value="${e(m.nom || '')}"><label>Quantité<input data-m="quantite" type="number" min="0" step="any" inputmode="decimal" value="${e(m.quantite ?? 1)}"></label><label>Prix ($)<input data-m="prix" type="number" min="0" step="any" inputmode="decimal" value="${e(m.prix ?? '')}"></label><b></b><button type="button" data-moins aria-label="Retirer ce matériau">✕</button></div>`;

// services : la liste à l'écran des Réglages, pour ne pas perdre un nom changé mais pas encore enregistré
export function ouvrirService(services, s, apres) {
  const a = (s && ficheService(s.cle)) || {}, prod = avecProduction() && estPatron(), liste = a.materiaux?.length ? a.materiaux : nombre(a.cout) ? [{ nom: 'Matériaux', quantite: 1, prix: nombre(a.cout) }] : [{}];
  let form;
  const materiaux = () => (!prod ? a.materiaux || [] : [...form.querySelectorAll('.ligne-mat')].map((l) => { const v = (n) => l.querySelector(`[data-m=${n}]`).value; return { nom: v('nom').trim(), quantite: nombre(v('quantite')), prix: nombre(v('prix')) }; }).filter((m) => m.nom || m.prix));
  const calculer = () => {
    if (!prod) return;
    for (const l of form.querySelectorAll('.ligne-mat')) l.querySelector('b').textContent = argentCents(nombre(l.querySelector('[data-m=quantite]').value) * nombre(l.querySelector('[data-m=prix]').value));
    const mat = cent(coutDe(materiaux())), h = nombre(form.elements.heures.value), taux = tauxMoyen(S.employes, S.taux), main = cent(h * taux), cout = cent(mat + main), prix = nombre(form.elements.prix.value), com = nombre(S.reglages.commission), cible = nombre(S.reglages.marge_cible);
    const r = (n, v, c = '') => `<div class="rang ${c}"><span>${n}</span><b>${v}</b></div>`, marge = prix && cout ? margeDe(prix, cout + prix * com / 100) : null;
    form.querySelector('.calcul-service').innerHTML = !cout ? '<p>Inscrivez vos matériaux et vos heures : votre marge se calcule ici.</p>' : `${r('Matériaux', argentCents(mat))}${h ? r(`Main-d’œuvre (${heuresTexte(h)} × ${taux ? argentCents(taux) : '?'})`, argentCents(main)) : ''}${prix && com ? r(`Commission (${pourcent(com, 1)})`, argentCents(prix * com / 100)) : ''}${marge === null ? '' : r('Votre marge', `${argentCents(prix - cout - prix * com / 100)} · <span class="${cible && marge < cible ? 'mal' : 'bien'}">${pourcent(marge)}</span>`, 'gros')}${h && !taux ? '<p class="mal">Aucun taux horaire dans « Équipe » : la main-d’œuvre n’est pas comptée.</p>' : ''}${cible && (marge === null || marge < cible) ? `<p>Pour votre cible de ${pourcent(cible)}, demandez ${argentCents(prixPourMarge(cout, cible, com))}. <button type="button" data-cible>Utiliser ce prix</button></p>` : ''}`;
  };
  return formulaire({
    titre: s ? s.nom || 'Service' : 'Nouveau service', classe: 'service', bouton: 'Enregistrer le service',
    champs: [
      { nom: 'nom', titre: 'Nom du service', requis: true, max: 60, valeur: s?.nom, exemple: 'Toit en bardeaux' },
      { nom: 'description', titre: 'Description, visible par le client', type: 'texte', lignes: 3, max: 2000, valeur: a.description, exemple: 'Ce qui est compris dans le travail' },
      prod && { html: `<fieldset class="lignes-mat"><legend>Matériaux compris</legend><p>Vous vendez au pied carré ? Inscrivez ce qu’il faut pour 1 pi². Sinon, pour un projet habituel.</p>${liste.map(rang).join('')}<button type="button" data-plus>+ Matériau</button><datalist id="materiaux-connus">${[...connus().values()].map((m) => `<option value="${e(m.nom)}">${argentCents(m.prix)}</option>`).join('')}</datalist></fieldset>` },
      [prod && { type: 'nombre', nom: 'heures', titre: 'Heures de travail', min: 0, valeur: nombre(a.heures) || '' }, { type: 'nombre', nom: 'prix', titre: 'Prix au client ($)', min: 0, valeur: nombre(a.prix) || '' }].filter(Boolean),
      !prod && avecProduction() && { html: '<p>Les matériaux et les heures s’inscrivent par le propriétaire.</p>' },
      prod && { html: '<div class="resume-fin calcul-service" aria-live="polite"></div>' }
    ].filter(Boolean),
    pret: (f) => {
      form = f;
      for (const n of ['heures', 'prix']) if (f.elements[n]) { f.elements[n].step = 'any'; f.elements[n].min = 0; }
      f.addEventListener('input', (ev) => {
        if (ev.target.dataset.m === 'nom') { const m = connus().get(ev.target.value.trim().toLowerCase()), p = ev.target.closest('.ligne-mat').querySelector('[data-m=prix]'); if (m && !p.value) p.value = m.prix; }
        calculer();
      });
      f.addEventListener('click', (ev) => {
        const b = ev.target.closest('button');
        if (!b) return;
        if ('plus' in b.dataset) { b.insertAdjacentHTML('beforebegin', rang()); b.previousElementSibling.querySelector('input').focus(); } else if ('moins' in b.dataset) b.closest('.ligne-mat').remove();
        else if ('cible' in b.dataset) f.elements.prix.value = Math.ceil(prixPourMarge(cent(coutDe(materiaux()) + nombre(f.elements.heures.value) * tauxMoyen(S.employes, S.taux)), nombre(S.reglages.marge_cible), nombre(S.reglages.commission)) * 100) / 100;
        else return;
        calculer();
      });
      calculer();
    },
    envoyer: async (v) => {
      const m = materiaux(), propres = services.filter((x) => x.nom.trim()), memes = (x) => x.nom.trim().toLowerCase() === v.nom.toLowerCase();
      if (m.some((x) => !x.nom)) { dire('Donnez un nom à chaque matériau.', 'error'); return false; }
      if (propres.some((x) => memes(x) && x.cle !== s?.cle) || S.articles.some((x) => memes(x) && x.service && x.service !== s?.cle)) { dire('Vous avez déjà un service de ce nom.', 'error'); return false; }
      if ([v.prix, v.heures, ...m.flatMap((x) => [x.quantite, x.prix])].some((x) => nombre(x) < 0)) { dire('Un prix ou une quantité ne peut pas être négatif.', 'error'); return false; }
      const cle = s?.cle || `s_${Date.now().toString(36)}`, id = a.id || S.articles.find((x) => memes(x) && !x.service)?.id;
      const suite = s ? propres.map((x) => (x.cle === cle ? { ...x, nom: v.nom } : x)) : [...propres, { cle, nom: v.nom }];
      if (!suite.some((x) => x.cle === cle)) suite.push({ cle, nom: v.nom });
      await garder('articles', { ...(id ? { id } : { quantite: 1 }), nom: v.nom, description: v.description, prix: nombre(v.prix), service: cle, ...(prod ? { materiaux: m, cout: Math.round(coutDe(m) * 1e4) / 1e4, heures: nombre(v.heures) } : {}) });
      await garderReglages({ services: suite.map((x) => ({ ...x, nom: x.nom.trim() })) });
      dire(`Service enregistré : ${v.nom}. Il est prêt pour vos soumissions.`);
      apres();
    }
  });
}
