// La soumission une question à la fois : client, travaux, prix, équipe, puis on vérifie. Elle remplit la soumission habituelle.
import { nombre, cent, argentCents, totauxSoumission, coutantPrevu, margeDe, pourcent, parSt, erreurCourriel, erreurTelephone } from './calcul.js';
import { e, fenetre, enTete, champAdresse, ico, coordonneesBonnes } from './outils.js';
import { S, avecProduction, planifie, equipesMaison } from './donnees.js';

const prixDe = (lignes) => cent(lignes.filter((l) => !l.optionnel).reduce((t, l) => t + nombre(l.quantite) * nombre(l.prix), 0));

// Un seul prix : les étapes deviennent la description ; matériaux, heures et sous-traitants restent comptés dans la marge
export function enUnPrix(nom, lignes, prix) {
  const incluses = lignes.filter((l) => !l.optionnel), somme = (c) => cent(incluses.reduce((t, l) => t + nombre(l.quantite) * nombre(c(l)), 0));
  const description = (incluses.length > 1 ? incluses.map((l) => `• ${l.nom}`).join('\n') : incluses[0]?.description || '').slice(0, 2000);
  const couts = planifie() ? { cout: somme((l) => (parSt(l) ? l.cout_st : l.cout)), heures: somme((l) => (parSt(l) ? 0 : l.heures)) } : {};
  return [{ nom: nom.slice(0, 160), description, quantite: 1, prix: cent(prix), optionnel: false, ...couts }, ...lignes.filter((l) => l.optionnel)];
}

// travaux : [{ nom, detail, lignes }] ; finir(soumission, suite) reçoit « envoyer » ou « voir » ; autrement() ouvre la page habituelle
export function poserQuestions({ plus, travaux, finir, autrement }) {
  const r = { client: { nom: '', courriel: '', telephone: '', adresse: '', lat: null, lng: null, ...plus.client }, lead_id: plus.lead_id || null, choix: null, prix: '', equipe_id: null, jours: '' };
  const etapes = [...(r.lead_id ? [] : ['client']), 'travaux', 'prix', ...(avecProduction() && equipesMaison().length ? ['equipe'] : []), 'verifier'];
  let rang = 0;
  const f = fenetre('', 'questions');
  const lignes = () => {
    const c = r.choix, prix = nombre(r.prix);
    // Un modèle déjà chiffré et un prix inchangé : le détail par ligne est gardé
    return c.lignes.length && prixDe(c.lignes) === cent(prix) ? structuredClone(c.lignes) : enUnPrix(c.nom, c.lignes, prix);
  };
  const soumission = () => ({ client: r.client, lead_id: r.lead_id, lignes: lignes(), equipe_id: r.equipe_id, jours: nombre(r.jours) || null });
  const suivant = (titre = 'Continuer') => `<button type="submit" class="ui-btn ui-btn-primary">${titre}</button>`;
  const champ = (nom, titre, valeur, plusLoin = '') => `<label>${titre}<input name="${nom}" value="${e(valeur)}"${plusLoin}></label>`;
  const VUES = {
    client: () => ['C’est pour qui ?', `${champ('nom', 'Nom du client', r.client.nom, ' maxlength="160" list="q-connus" autocomplete="off"')}<datalist id="q-connus">${S.leads.map((l) => `<option value="${e(l.entreprise)}">${e(l.telephone || l.courriel || '')}</option>`).join('')}</datalist>
      ${champ('courriel', 'Courriel', r.client.courriel, ' type="email" maxlength="160"')}${champ('telephone', 'Téléphone', r.client.telephone, ' type="tel" maxlength="40"')}<div class="q-adresse">${champAdresse(r.client)}</div>${suivant()}<button type="button" class="q-lien" data-q="autrement">Remplir moi-même la page complète</button>`],
    travaux: () => ['Quels travaux ?', `${travaux.map((t, k) => `<button type="button" class="doc-lien" data-travaux="${k}"><b>${e(t.nom)}</b><small>${e(t.detail)}</small></button>`).join('')}${champ('autre', travaux.length ? 'Autre chose' : 'Décrivez les travaux en quelques mots', r.choix && !r.choix.connu ? r.choix.nom : '', ' maxlength="160"')}${suivant()}${r.lead_id ? '<button type="button" class="q-lien" data-q="autrement">Remplir moi-même la page complète</button>' : ''}`],
    prix: () => ['Quel est votre prix ?', `${champ('prix', 'Avant taxes ($)', r.prix, ' type="number" min="0" step="any" inputmode="decimal" class="q-grand"')}<p class="aide" data-taxes></p>${suivant()}`],
    equipe: () => ['Qui fait les travaux ?', `<label>Équipe<select name="equipe"><option value="">À choisir plus tard</option>${equipesMaison().map((q) => `<option value="${e(q.id)}"${q.id === r.equipe_id ? ' selected' : ''}>${e(q.nom)}</option>`).join('')}</select></label>${champ('jours', 'Combien de jours', r.jours, ' type="number" min="0" max="260" step="0.5" inputmode="decimal"')}${suivant()}`],
    verifier: () => {
      const s = soumission(), t = totauxSoumission({ ...s, rabais: 0 }), c = coutantPrevu(s, s.lignes.filter((l) => !l.optionnel), S.employes, S.taux);
      const marge = avecProduction() && c.total ? margeDe(t.net, c.total + cent(t.net * nombre(S.reglages.commission) / 100)) : null;
      const rangee = (a, b, gros = '') => `<div class="rang ${gros}"><span>${a}</span><b>${b}</b></div>`;
      return ['Tout est bon ?', `${rangee('Client', e(r.client.nom))}${rangee('Travaux', e(r.choix.nom))}${r.equipe_id ? rangee('Équipe', e(equipesMaison().find((q) => q.id === r.equipe_id)?.nom || '')) : ''}${rangee('Avant taxes', argentCents(t.net))}${rangee('Total avec taxes', argentCents(t.total), 'gros')}${marge === null ? '' : rangee('Marge prévue', pourcent(marge, 1))}${suivant('Envoyer au client')}<button type="button" class="ui-btn ui-btn-outline" data-q="voir">Voir ou modifier le document</button>`];
    }
  };
  function dessiner() {
    const [titre, corps] = VUES[etapes[rang]]();
    f.innerHTML = `<div class="kx-pipe-fiche">${enTete('Nouvelle soumission')}<div class="q-pas">${rang ? `<button type="button" data-q="retour" aria-label="Question précédente">${ico('gauche')}</button>` : ''}<small>Question ${rang + 1} sur ${etapes.length}</small></div><form novalidate><h4>${titre}</h4>${corps}<p class="q-erreur mal" aria-live="polite"></p></form></div>`;
    taxes();
  }
  function taxes() {
    const p = f.querySelector('[data-taxes]'), v = nombre(f.querySelector('[name=prix]')?.value);
    if (p) p.textContent = v ? `Avec les taxes : ${argentCents(totauxSoumission({ lignes: [{ quantite: 1, prix: v }], rabais: 0, depot_pct: 0 }).total)}` : '';
  }
  const erreur = (texte) => { f.querySelector('.q-erreur').textContent = texte; };
  const avancer = () => { rang += 1; dessiner(); };
  function choisir(c) { r.choix = c; r.prix = prixDe(c.lignes) || ''; avancer(); }
  function terminer(suite) { const s = soumission(); f.close(); finir(s, suite); }
  f.addEventListener('input', (ev) => {
    if (ev.target.name === 'prix') taxes();
    // Un client déjà inscrit : ses coordonnées se remplissent et la soumission lui est liée
    if (ev.target.name === 'nom') {
      const l = S.leads.find((x) => x.entreprise === ev.target.value);
      if (l) { r.lead_id = l.id; r.client = { nom: l.entreprise, courriel: l.courriel || '', telephone: l.telephone || '', adresse: l.adresse || '', lat: l.lat ?? null, lng: l.lng ?? null }; dessiner(); } else r.lead_id = null;
    }
  });
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const d = new FormData(ev.target), v = (n) => String(d.get(n) || '').trim(), etape = etapes[rang];
    if (etape === 'client') {
      if (!v('nom')) return erreur('Inscrivez le nom du client.');
      if (erreurCourriel(v('courriel')) || erreurTelephone(v('telephone'))) return coordonneesBonnes(f.querySelector('[name=courriel]'), f.querySelector('[name=telephone]'));
      Object.assign(r.client, { nom: v('nom'), courriel: v('courriel'), telephone: v('telephone'), adresse: v('adresse'), lat: v('lat') ? Number(v('lat')) : null, lng: v('lng') ? Number(v('lng')) : null });
    }
    if (etape === 'travaux') {
      if (!v('autre')) return erreur(travaux.length ? 'Touchez un choix, ou écrivez les travaux.' : 'Écrivez les travaux.');
      return choisir({ nom: v('autre'), lignes: [], connu: false });
    }
    if (etape === 'prix') { if (!(nombre(v('prix')) > 0)) return erreur('Inscrivez un prix.'); r.prix = v('prix'); }
    if (etape === 'equipe') { r.equipe_id = v('equipe') || null; r.jours = v('jours'); }
    if (etape === 'verifier') return terminer('envoyer');
    avancer();
  });
  f.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.travaux) return choisir({ ...travaux[b.dataset.travaux], connu: true });
    if (b.dataset.q === 'retour') { rang -= 1; return dessiner(); }
    if (b.dataset.q === 'voir') return terminer('voir');
    if (b.dataset.q === 'autrement') { f.close(); autrement({ ...plus, client: r.client, lead_id: r.lead_id }); }
  });
  dessiner();
}
