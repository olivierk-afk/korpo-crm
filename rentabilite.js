// Rentabilité : où va chaque dollar, quels travaux et quelles équipes rapportent, quel prix demander.
import { sousCible, ymd, plusJours, argent, argentCents, pourcent, heuresTexte, heuresDe, nombre, cent, somme, CATEGORIES, margeDe, partFrais, seuilMensuel, prixPourMarge, tauxEquipes, HEURES_JOUR, surChantier } from './calcul.js';
import { $, e, peindre, onglets, vide, telecharger, csv } from './outils.js';
import { S, bilan, completer, dans, equipeDe, employeDe, nomChantier, nomStatut, equipesMaison, membresDe } from './donnees.js';
import { equipesDe } from './chantiers.js';
import { barresCouchees } from './graphiques.js';

export const tables = ['chantiers', 'budgets', 'extras', 'depenses', 'heures', 'taux', 'employes', 'equipes', 'affectations'];
const zone = $('p-rentabilite');
const saisi = {};
let outils = {}, vue = 'resume', quels = 'tous', periode = 'annee', axe = 'service', tri = 'pire';
const PERIODES = { annee: ['Cette année', () => `${ymd().slice(0, 4)}-01-01`], '90': ['90 derniers jours', () => plusJours(ymd(), -90)], '365': ['12 derniers mois', () => plusJours(ymd(), -365)], tout: ['Depuis le début', () => '0000'] };
const fini = (c) => c.fin_reelle || ymd(new Date(c.maj_le));

// Chantiers commencés ou terminés, avec leur bilan ; la période ne filtre que les terminés
export function chantiersRentables(quoi = quels, de = PERIODES[periode][1]()) {
  return S.chantiers.filter((c) => (c.statut === 'termine' ? quoi !== 'cours' && fini(c) >= de : ['en_cours', 'en_pause'].includes(c.statut) && quoi !== 'termine')).map((c) => ({ c, b: bilan(c) })).filter((x) => x.b.revenu > 0 || x.b.couts.reel > 0);
}
export function totaliser(liste) {
  const revenu = cent(somme(liste, (x) => x.b.revenu)), couts = CATEGORIES.map(([k, n]) => [n, cent(somme(liste, (x) => x.b.projete[k]))]), commission = cent(somme(liste, (x) => x.b.commission)), frais = cent(somme(liste, (x) => x.b.fraisGeneraux)), marge = cent(somme(liste, (x) => x.b.marge.projetee));
  return { revenu, couts: [...couts, ['Commissions', commission]], frais, marge, pct: margeDe(revenu, revenu - marge), profit: cent(marge - frais), heures: somme(liste, (x) => x.b.heuresProjetees) };
}
// Une équipe reçoit la part du chantier qui correspond à ses heures
function parts(x, selon) {
  if (selon === 'service') return [[(S.reglages.services || []).find((s) => s.cle === x.c.service)?.nom || 'Sans service', 1]];
  if (selon === 'mois') return [[x.c.statut === 'termine' ? fini(x.c).slice(0, 7) : 'En cours', 1]];
  const l = dans('heures', 'chantier_id', x.c.id), total = somme(l, heuresDe);
  if (!total) { const q = equipesDe(x.c).filter((y) => !y.sous_traitant); return q.length ? q.map((y) => [y.nom, 1 / q.length]) : [['Sans équipe', 1]]; }
  const par = {};
  for (const h of l) { const n = equipeDe(employeDe(h.employe_id)?.equipe_id)?.nom || 'Sans équipe'; par[n] = (par[n] || 0) + heuresDe(h) / total; }
  return Object.entries(par);
}
export function regrouper(liste, selon) {
  const par = new Map();
  for (const x of liste) for (const [nom, part] of parts(x, selon)) { const g = par.get(nom) || { nom, revenu: 0, marge: 0, heures: 0, nb: 0 }; g.revenu += x.b.revenu * part; g.marge += x.b.marge.projetee * part; g.heures += x.b.heuresProjetees * part; g.nb += 1; par.set(nom, g); }
  return [...par.values()].map((g) => ({ ...g, pct: margeDe(g.revenu, g.revenu - g.marge), heure: g.heures ? g.marge / g.heures : null })).sort((a, b) => (selon === 'mois' ? a.nom.localeCompare(b.nom) : b.marge - a.marge));
}

function calculs(t) {
  const r = S.reglages, equipes = equipesMaison(), gens = S.employes.filter(surChantier).length, choisir = (id, vide, defaut = '') => `<label>Équipe<select id="${id}"><option value="">${vide}</option>${equipes.map((q) => `<option value="${e(q.id)}"${(saisi[id] ?? defaut) === q.id ? ' selected' : ''}>${e(q.nom)} (${membresDe(q.id).length})</option>`).join('')}</select></label>`, marge = t.pct === null ? nombre(r.marge_cible) || 30 : Math.round(t.pct * 10) / 10, champ = (id, nom, v, pas = 'any') => `<label>${nom}<input id="${id}" type="number" min="0" step="${pas}" inputmode="decimal" value="${saisi[id] ?? v}"></label>`;
  return `<div class="trois-colonnes"><section class="ui-card champs calculette" data-calcul="seuil"><h2 class="ui-title">Seuil de rentabilité</h2><p class="aide">Ce qu’il faut vendre chaque mois avant de faire un dollar de profit.</p>${champ('k-frais', 'Frais généraux par mois ($)', nombre(r.frais_generaux) || '')}${champ('k-marge', 'Marge moyenne (%)', marge)}<output></output></section>
    <section class="ui-card champs calculette" data-calcul="prix"><h2 class="ui-title">Quel prix demander ?</h2><p class="aide">Choisissez l’équipe et le nombre de jours : la main-d’œuvre se calcule avec le salaire de chacun.</p><div class="rang-champs">${choisir('k-equipe', 'Aucune équipe', equipes[0]?.id)}${champ('k-jours', 'Jours de travail', 3)}</div>${champ('k-cout', 'Matériaux, sous-traitants et autres ($)', '')}${champ('k-vise', 'Marge visée (%)', nombre(r.marge_cible) || 35)}<output></output></section>
    <section class="ui-card champs calculette" data-calcul="taux"><h2 class="ui-title">Votre taux horaire</h2><p class="aide">Le taux à facturer pour couvrir la paie, les charges, les frais généraux et votre profit.</p>${choisir('k-qui', 'Tout le personnel')}${champ('k-fraisb', 'Frais généraux par mois ($)', nombre(r.frais_generaux) || '')}<div class="rang-champs">${champ('k-heures', 'Heures facturables par mois', Math.max(1, gens) * 160)}${champ('k-profit', 'Profit visé (%)', 10)}</div><output></output></section></div>`;
}
function calculer() {
  const v = (id) => nombre($(id)?.value), rang = (a, b, c = '') => `<div class="rang ${c}"><span>${a}</span><b>${b}</b></div>`, poser = (nom, html) => { const o = zone.querySelector(`[data-calcul=${nom}] output`); if (o) o.innerHTML = html; };
  const seuil = seuilMensuel(v('k-frais'), v('k-marge')), objectif = nombre(S.reglages.objectif_ventes);
  poser('seuil', !v('k-frais') ? '<p class="aide">Inscrivez vos frais : loyer, camions, assurances, bureau, votre salaire.</p>' : seuil ? rang('À vendre par mois', argent(seuil), 'gros') + rang('Par semaine', argent(seuil * 12 / 52)) + (objectif ? rang('Votre objectif', argent(objectif)) + rang('Profit à l’objectif', `<span class="${objectif < seuil ? 'mal' : 'bien'}">${argent((objectif - seuil) * v('k-marge') / 100)}</span>`) : '') : '');
  // Le salaire de chaque employé, charges comprises : jamais un coût tapé à la main
  const paie = (id, jours) => tauxEquipes(id ? [{ equipe_id: id, jours, parJour: HEURES_JOUR, debut: ymd() }] : [], S.employes, S.taux), sans = (t) => (t.manque.length ? `<p class="aide mal">Sans taux horaire : ${e(t.manque.join(', '))}.</p>` : t.vides.length ? '<p class="aide mal">Cette équipe n’a aucun membre.</p>' : '');
  const qui = $('k-equipe')?.value, jours = v('k-jours'), eq = paie(qui, jours), main = qui ? cent(eq.heures * eq.taux) : 0, cout = cent(main + v('k-cout')), marge = v('k-vise'), com = nombre(S.reglages.commission), prix = prixPourMarge(cout, marge, com), commission = cent(prix * com / 100), majore = cout * (1 + marge / 100);
  poser('prix', marge + com >= 100 ? `<p class="aide mal">La marge${com ? ' et la commission, ensemble, doivent' : ' doit'} rester sous 100 %.</p>` : !cout ? `<p class="aide">Choisissez une équipe et des jours, ou inscrivez un coût.</p>${qui ? sans(eq) : ''}` : (qui ? rang(`Main-d’œuvre : ${heuresTexte(eq.heures)} × ${argentCents(eq.taux)}`, argent(main)) + sans(eq) : '') + rang('Coût total', argent(cout)) + rang('Prix avant taxes', argent(prix), 'gros') + (commission ? rang(`Commission de vente (${pourcent(com, 1)})`, argent(commission)) : '') + rang('Marge en dollars', argent(prix - cout - commission)) + rang('Majoration sur le coût', pourcent(cout ? ((prix - cout) / cout) * 100 : 0, 1)) + `<p class="aide">Attention : majorer vos coûts de ${pourcent(marge)} donnerait ${argent(majore)}, soit une marge de ${pourcent(margeDe(majore, cout + majore * com / 100), 1)} seulement.</p>`);
  const heures = v('k-heures'), parHeure = heures ? v('k-fraisb') / heures : 0, personnel = paie($('k-qui')?.value, 1), base = personnel.taux + parHeure, facturer = v('k-profit') < 100 ? base / (1 - v('k-profit') / 100) : 0;
  poser('taux', !personnel.taux ? '<p class="aide">Inscrivez le taux horaire de vos employés dans la page « Équipe » : ce calcul se fera tout seul.</p>' : rang('À facturer par heure', argentCents(facturer), 'gros') + (heures ? rang(`Par mois, pour ${heuresTexte(heures)}`, argent(facturer * heures)) : '') + rang('Paie et charges, en moyenne', argentCents(personnel.taux)) + sans(personnel) + rang('Frais généraux', argentCents(parHeure)) + rang('Profit', argentCents(facturer - base)) + (v('k-fraisb') ? '' : '<p class="aide mal">Inscrivez vos frais généraux : loyer, camions, assurances, bureau. Sans eux, votre taux est trop bas et le nombre d’heures ne le change pas.</p>'));
}

const TRIS = { pire: ['Les moins payants d’abord', (a, b) => (a.b.pct ?? -1e9) - (b.b.pct ?? -1e9)], profit: ['Les plus gros profits d’abord', (a, b) => b.b.profit - a.b.profit], revenu: ['Les plus gros contrats d’abord', (a, b) => b.b.revenu - a.b.revenu], nom: ['Par nom', (a, b) => nomChantier(a.c).localeCompare(nomChantier(b.c), 'fr')] };
const surCent = (v, total) => (total > 0 ? `${nombre(Math.round((v / total) * 100))} $ sur 100 $` : '');
// Le calcul se lit de haut en bas, comme une facture : ce qu'on a vendu, moins chaque coût, égale ce qui reste
function calcul(t) {
  const ligne = (signe, nom, v, classe = 'moins') => `<div class="rent-ligne ${classe}"><i>${signe}</i><span>${nom}</span><b>${argent(v)}</b><small>${surCent(v, t.revenu)}</small>${classe === 'moins' ? `<u><em style="width:${t.revenu > 0 ? Math.max(0, Math.min(100, (v / t.revenu) * 100)) : 0}%"></em></u>` : ''}</div>`;
  return `<div class="rent-calcul">${ligne('', 'Ce que vous avez vendu', t.revenu, 'total')}${t.couts.filter(([, v]) => v > 0).map(([n, v]) => ligne('−', n, v)).join('')}${ligne('=', 'Reste après les travaux (marge)', t.marge, 'total')}${t.frais ? ligne('−', 'Frais généraux (loyer, camions, bureau)', t.frais) : ''}${ligne('=', t.profit < 0 ? 'Perte' : 'Profit', t.profit, `total ${t.profit < 0 ? 'perte' : 'gain'}`)}</div>`;
}
function fiche({ c, b }, cible) {
  const alerte = b.alertes.find((a) => a[0] !== 'info'), bas = sousCible(b.pct, cible), ecart = b.couts.prevu - b.couts.projete, chiffre = (nom, v, classe = '') => `<span class="${classe}"><small>${nom}</small><b>${argent(v)}</b></span>`;
  return `<button type="button" class="rent-fiche" data-ouvrir="${e(c.id)}"><span class="rent-haut"><b>${e(nomChantier(c))}</b><small>${nomStatut(c.statut)}</small><strong class="${bas || b.marge.projetee < 0 ? 'mal' : 'bien'}">${b.pct === null ? '—' : `${pourcent(b.pct)} de marge`}</strong></span>
    <span class="rent-egal">${chiffre('Vendu', b.revenu)}<i>−</i>${chiffre('Coûte', b.couts.projete)}<i>=</i>${chiffre('Reste', b.marge.projetee, b.marge.projetee < 0 ? 'mal' : '')}</span>
    <span class="rent-bas">${b.fraisGeneraux ? `<small>Après les frais généraux : <b class="${b.profit < 0 ? 'mal' : ''}">${argent(b.profit)}</b></small>` : ''}${b.margeHeure === null ? '' : `<small>${argent(b.margeHeure)} par heure travaillée</small>`}${b.couts.prevu ? `<small class="${ecart < 0 ? 'mal' : 'bien'}">${argent(Math.abs(ecart))} ${ecart < 0 ? 'de plus' : 'de moins'} que prévu</small>` : ''}${alerte ? `<small class="mal">${e(alerte[1])}</small>` : ''}</span></button>`;
}

export function dessiner() {
  if (zone.querySelector('.calculette :is(input, select):focus')) return;
  const liste = chantiersRentables(), t = totaliser(liste), cible = nombre(S.reglages.marge_cible), groupes = regrouper(liste, axe), frais = partFrais(S.reglages);
  const triee = [...liste].sort(TRIS[tri][1]), sous = liste.filter((x) => sousCible(x.b.pct, cible)).sort(TRIS.pire[1]);
  const partie = (cle, html) => `<div data-partie="${cle}"${vue === cle ? '' : ' hidden'}>${html}</div>`, rien = `<section class="ui-card">${vide('Dès qu’un chantier commence, sa rentabilité s’affiche ici : ce que vous avez vendu, ce qu’il coûte et ce qui reste.')}</section>`;
  peindre(zone, `<div class="tete"><div><h1>Rentabilité</h1><p>${liste.length} chantier${liste.length > 1 ? 's' : ''} · montants avant taxes, prévus à la fin des travaux</p></div>${onglets([['tous', 'Tous'], ['cours', 'En cours'], ['termine', 'Terminés']], quels, 'data-quels')}<select class="ui-input" id="rent-periode" aria-label="Période des chantiers terminés"${quels === 'cours' ? ' disabled' : ''}>${Object.entries(PERIODES).map(([k, [n]]) => `<option value="${k}"${k === periode ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
    <div class="rent-vues">${onglets([['resume', 'Résumé'], ['chantiers', 'Par chantier'], ['calculettes', 'Calculettes']], vue, 'data-vue')}</div>
    ${partie('resume', !liste.length ? rien : `<section class="ui-card rent-heros${t.profit < 0 ? ' perte' : ''}"><p>${t.profit < 0 ? 'Vous perdez' : 'Il vous reste'}</p><strong>${argent(Math.abs(t.profit))}</strong><p>${t.revenu > 0 ? `${t.profit < 0 ? 'de perte' : 'de profit'} sur ${argent(t.revenu)} vendus, soit ${surCent(Math.abs(t.profit), t.revenu)}.` : ''}${frais ? '' : ` Les frais généraux ne sont pas retirés : ${nombre(S.reglages.frais_generaux) ? 'inscrivez votre objectif de ventes' : 'inscrivez-les'} dans Réglages.`}</p></section>
      <section class="ui-card"><h2 class="ui-title">Le calcul</h2>${calcul(t)}</section>
      <div class="deux-colonnes egales"><section class="ui-card"><h2 class="ui-title">${sous.length ? `À surveiller (${sous.length})` : 'À surveiller'}</h2>${!cible ? '<p class="aide">Inscrivez votre marge cible dans Réglages pour voir les chantiers trop peu payants.</p>' : !sous.length ? `<p class="aide">Tous vos chantiers atteignent votre cible de ${pourcent(cible)}.</p>` : `<p class="aide">Sous votre cible de ${pourcent(cible)} de marge.</p><div class="rent-surveiller">${sous.slice(0, 5).map(({ c, b }) => `<button type="button" data-ouvrir="${e(c.id)}"><span>${e(nomChantier(c))}</span><b class="mal">${pourcent(b.pct)}</b></button>`).join('')}</div>`}</section>
        <section class="ui-card"><div class="titre-ligne"><h2 class="ui-title">Ce qui rapporte le plus</h2>${onglets([['service', 'Service'], ['equipe', 'Équipe'], ['mois', 'Mois']], axe, 'data-axe')}</div>${barresCouchees(groupes.map((g) => ({ nom: e(axe === 'mois' && g.nom !== 'En cours' ? new Date(`${g.nom}-15T12:00:00`).toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' }) : g.nom), valeur: g.marge, texte: argent(g.marge), detail: `${pourcent(g.pct)} de marge${g.heure === null ? '' : ` · ${argent(g.heure)} par heure`} · ${argent(g.revenu)} de travaux` })))}</section></div>`)}
    ${partie('chantiers', !liste.length ? rien : `<div class="rent-outils"><select class="ui-input" id="rent-tri" aria-label="Ordre des chantiers">${Object.entries(TRIS).map(([k, [n]]) => `<option value="${k}"${k === tri ? ' selected' : ''}>${n}</option>`).join('')}</select><button type="button" class="ui-btn ui-btn-outline" data-csv>Télécharger pour Excel</button></div><div class="rent-fiches">${triee.map((x) => fiche(x, cible)).join('')}</div>`)}
    ${partie('calculettes', calculs(t))}`);
  calculer();
}
function exporter() {
  telecharger(`rentabilite-${ymd()}.csv`, csv([['N°', 'Chantier', 'État', 'Avancement (%)', 'Contrat', 'Extras', 'Revenu', ...CATEGORIES.map(([, n]) => n), 'Commission', 'Coûts prévus', 'Coûts à ce jour', 'Coûts à la fin', 'Marge', 'Marge (%)', 'Frais généraux', 'Profit', 'Heures prévues', 'Heures faites'],
    ...chantiersRentables().map(({ c, b }) => [c.numero, nomChantier(c), nomStatut(c.statut), b.avance, b.contrat, b.ajouts, b.revenu, ...CATEGORIES.map(([k]) => b.projete[k]), b.commission, b.couts.prevu, b.couts.reel, b.couts.projete, b.marge.projetee, b.pct === null ? '' : Math.round(b.pct * 10) / 10, b.fraisGeneraux, b.profit, b.heuresPrevues, Math.round(b.heuresReelles * 100) / 100])]));
}
export function demarrer(fournis) {
  outils = fournis;
  zone.addEventListener('input', (ev) => { if (ev.target.closest('.calculette')) {
    const { id, value } = ev.target, poser = (i, v) => { saisi[i] = v; if ($(i)) $(i).value = v; };
    saisi[id] = value;
    // Les mêmes frais servent aux deux calculs ; une équipe choisie amène ses propres heures
    if (id === 'k-frais') poser('k-fraisb', value);
    if (id === 'k-fraisb') poser('k-frais', value);
    if (id === 'k-qui') poser('k-heures', Math.max(1, value ? membresDe(value).length : S.employes.filter(surChantier).length) * 160);
    calculer();
  } });
  zone.addEventListener('change', (ev) => { if (ev.target.id === 'rent-tri') { tri = ev.target.value; return dessiner(); } if (ev.target.id === 'rent-periode') { periode = ev.target.value; dessiner(); if (periode === 'tout') Promise.all(S.chantiers.map(completer)).then(dessiner, console.error); } });
  zone.addEventListener('click', (ev) => {
    const b = ev.target.closest('button, [data-ouvrir]'), d = b?.dataset;
    if (!b) return;
    if (d.quels) { quels = d.quels; return dessiner(); }
    if (d.axe) { axe = d.axe; return dessiner(); }
    if (d.vue) { vue = d.vue; return dessiner(); }
    if ('csv' in d) return exporter();
    if (d.ouvrir) return outils.ouvrirChantier(d.ouvrir);
  });
}
