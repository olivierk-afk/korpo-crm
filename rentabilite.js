// Rentabilité : où va chaque dollar, quels travaux et quelles équipes rapportent, quel prix demander.
import { sousCible, ymd, plusJours, argent, argentCents, pourcent, heuresTexte, heuresDe, nombre, cent, somme, CATEGORIES, margeDe, partFrais, seuilMensuel, prixPourMarge, tauxEquipes, HEURES_JOUR, surChantier } from './calcul.js';
import { $, e, peindre, onglets, vide, kpi, telecharger, csv } from './outils.js';
import { S, bilan, completer, dans, equipeDe, employeDe, nomChantier, nomStatut, equipesMaison, membresDe } from './donnees.js';
import { equipesDe } from './chantiers.js';
import { cascade, barresCouchees } from './graphiques.js';

export const tables = ['chantiers', 'budgets', 'extras', 'depenses', 'heures', 'taux', 'employes', 'equipes', 'affectations'];
const zone = $('p-rentabilite');
const saisi = {};
let outils = {}, detail = false, quels = 'tous', periode = 'annee', axe = 'service', tri = ['pct', 1];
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
const COLONNES = [['nom', 'Chantier', (x) => nomChantier(x.c)], ['revenu', 'Revenu', (x) => x.b.revenu], ['couts', 'Coûts', (x) => x.b.couts.projete], ['marge', 'Marge', (x) => x.b.marge.projetee], ['pct', '%', (x) => x.b.pct ?? -1e9], ['ecart', 'Écart au prévu', (x) => x.b.couts.prevu - x.b.couts.projete], ['heure', 'Marge par heure', (x) => x.b.margeHeure ?? -1e9], ['profit', 'Profit', (x) => x.b.profit]];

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

export function dessiner() {
  if (zone.querySelector('.calculette :is(input, select):focus')) return;
  const liste = chantiersRentables(), t = totaliser(liste), cible = nombre(S.reglages.marge_cible), groupes = regrouper(liste, axe), [cle, sens] = tri, valeur = COLONNES.find(([c]) => c === cle)[2];
  const triee = [...liste].sort((a, b) => { const x = valeur(a), y = valeur(b); return (typeof x === 'string' ? x.localeCompare(y, 'fr') : x - y) * sens; }), nbSous = liste.filter((x) => sousCible(x.b.pct, cible)).length, frais = partFrais(S.reglages);
  peindre(zone, `<div class="tete"><div><h1>Rentabilité</h1><p>${liste.length} chantier${liste.length > 1 ? 's' : ''} · projeté à la fin des travaux, avant taxes</p></div>${onglets([['tous', 'Tous'], ['cours', 'En cours'], ['termine', 'Terminés']], quels, 'data-quels')}<select class="ui-input" id="rent-periode" aria-label="Période des chantiers terminés"${quels === 'cours' ? ' disabled' : ''}>${Object.entries(PERIODES).map(([k, [n]]) => `<option value="${k}"${k === periode ? ' selected' : ''}>${n}</option>`).join('')}</select><button type="button" class="ui-btn ui-btn-outline" data-csv>Télécharger pour Excel</button></div>
    ${!liste.length ? `<section class="ui-card">${vide('Dès qu’un chantier commence, sa rentabilité s’affiche ici : revenu, coûts, marge et profit.')}</section>` : `
    <div class="kx-kpis trois">${kpi('Profit prévu', `<span class="${t.profit < 0 ? 'mal' : ''}">${argent(t.profit)}</span>`, frais ? `après ${argent(t.frais)} de frais généraux` : nombre(S.reglages.frais_generaux) ? 'frais généraux non retirés : inscrivez votre objectif de ventes dans Réglages' : 'frais généraux à inscrire dans Réglages', 'nuit')}${kpi('Marge brute', argent(t.marge), `${pourcent(t.pct, 1)} du revenu${cible ? ` · cible ${pourcent(cible)}` : ''}`)}${kpi('Sous la cible', cible ? String(nbSous) : '—', cible ? `sur ${liste.length} chantiers` : 'marge cible à inscrire dans Réglages')}</div>
    <details class="kx-detail"${detail ? ' open' : ''}><summary class="ui-btn ui-btn-outline">Voir le détail</summary>
    <div class="kx-kpis">${kpi('Marge par heure', t.heures ? argentCents(t.marge / t.heures) : '—', `${heuresTexte(t.heures)} de travail`)}</div>
    <div class="deux-colonnes egales"><section class="ui-card"><h2 class="ui-title">Où va chaque dollar</h2>${cascade(t.revenu, [...t.couts, ['Frais généraux', t.frais]], t.profit, t.profit < 0 ? 'Perte' : 'Profit')}</section>
      <section class="ui-card"><div class="titre-ligne"><h2 class="ui-title">Ce qui rapporte</h2>${onglets([['service', 'Service'], ['equipe', 'Équipe'], ['mois', 'Mois']], axe, 'data-axe')}</div>${barresCouchees(groupes.map((g) => ({ nom: e(axe === 'mois' && g.nom !== 'En cours' ? new Date(`${g.nom}-15T12:00:00`).toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' }) : g.nom), valeur: g.marge, texte: argent(g.marge), detail: `${pourcent(g.pct)} de marge${g.heure === null ? '' : ` · ${argent(g.heure)} par heure`} · ${argent(g.revenu)} de travaux`, bulle: `${g.nom}|Marge : ${argent(g.marge)}|Revenu : ${argent(g.revenu)}|${heuresTexte(g.heures)}` })))}</section></div>
    <section class="ui-card"><h2 class="ui-title">Chantier par chantier</h2><div class="table-tour" data-defile="rentabilite"><table class="ui-table"><thead><tr>${COLONNES.map(([c, n]) => `<th aria-sort="${c === cle ? (sens > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-tri="${c}">${n}${c === cle ? (sens > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead><tbody>${triee.map(({ c, b }) => { const ecart = b.couts.prevu - b.couts.projete; return `<tr data-ouvrir="${e(c.id)}" tabindex="0"><td><b>${e(nomChantier(c))}</b><small class="sous">${nomStatut(c.statut)}${b.alertes.find((a) => a[0] !== 'info') ? ` · <span class="mal">${e(b.alertes.find((a) => a[0] !== 'info')[1])}</span>` : ''}</small></td><td>${argent(b.revenu)}</td><td>${argent(b.couts.projete)}</td><td>${argent(b.marge.projetee)}</td><td class="${sousCible(b.pct, cible) ? 'mal' : ''}">${pourcent(b.pct)}</td><td class="${ecart < 0 ? 'mal' : 'bien'}">${b.couts.prevu ? `${ecart < 0 ? '− ' : '+ '}${argent(Math.abs(ecart))}` : '—'}</td><td>${b.margeHeure === null ? '—' : argent(b.margeHeure)}</td><td class="${b.profit < 0 ? 'mal' : ''}">${argent(b.profit)}</td></tr>`; }).join('')}</tbody></table></div></section>`}
    <h2 class="ui-title separe">Calculs rapides</h2>${calculs(t)}</details>`);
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
  zone.addEventListener('change', (ev) => { if (ev.target.id === 'rent-periode') { periode = ev.target.value; dessiner(); if (periode === 'tout') Promise.all(S.chantiers.map(completer)).then(dessiner, console.error); } });
  zone.addEventListener('toggle', (ev) => { if (ev.target.matches('.kx-detail')) detail = ev.target.open; }, true);
  zone.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('tr[data-ouvrir]')) ev.target.click(); });
  zone.addEventListener('click', (ev) => {
    const b = ev.target.closest('button, [data-ouvrir]'), d = b?.dataset;
    if (!b) return;
    if (d.quels) { quels = d.quels; return dessiner(); }
    if (d.axe) { axe = d.axe; return dessiner(); }
    if (d.tri) { tri = [d.tri, tri[0] === d.tri ? -tri[1] : d.tri === 'nom' ? 1 : -1]; return dessiner(); }
    if ('csv' in d) return exporter();
    if (d.ouvrir) return outils.ouvrirChantier(d.ouvrir);
  });
}
