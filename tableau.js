// Tableau de bord sur mesure : chaque personne choisit ses cartes et leur ordre.
import { ymd, plusJours, ecartJours, midi, argent, pourcent, nombre, somme, heuresTexte, heuresDe, bilanVentes, premierContact, chance, ventesDe, totauxSoumission, dateCourte, sousCible, semaineDe, ferme, travaille } from './calcul.js';
import { $, e, ico, essayer, dire, peindre, vide, barre } from './outils.js';
import { S, avecProduction, preferences, leadDe, chantierDe, employeDe, equipeDe, nomChantier, bilan, presents, enCours, equipesMaison } from './donnees.js';
import { etapesPipeline, aFaireLead } from './pipeline.js';
import { decidee } from './doc/documents.js';
import { comptes } from './factures.js';
import { chantiersRentables, totaliser } from './rentabilite.js';
import { pastilleEquipe, rangJour } from './chantiers.js';
import { chrono, heureCourte } from './heures.js';
import { alertes } from './alertes.js';
import { departHtml, compteNeuf } from './depart.js';
import { colonnes, barresCouchees, court } from './graphiques.js';

export const tables = ['leads', 'soumissions', 'membres', 'chantiers', 'affectations', 'equipes', 'employes', 'heures', 'budgets', 'extras', 'depenses', 'taux', 'factures', 'paiements', 'virements'];
const zone = $('p-tableau');
let outils = {}, edition = false, periode = 'mois', prises = null, glisse = null, tout = false;

// ---------- Périodes, avec la même portion de la période d'avant pour comparer ----------
const premier = (jour, n = 0) => { const d = midi(jour); return ymd(new Date(d.getFullYear(), d.getMonth() + n, 1, 12)); };
const PERIODES = {
  mois: ['Ce mois-ci', 1, (auj) => premier(auj), 'le mois passé à pareille date'],
  trimestre: ['Ce trimestre', 3, (auj) => premier(auj, -(midi(auj).getMonth() % 3)), 'le trimestre passé à pareille date'],
  annee: ['Cette année', 12, (auj) => `${auj.slice(0, 4)}-01-01`, 'l’an passé à pareille date'],
  douze: ['12 derniers mois', 12, (auj) => plusJours(premier(auj, -11), 0), 'les 12 mois d’avant']
};
export function bornes(cle = periode, auj = ymd()) {
  const [nom, mois, debut, avant] = PERIODES[cle], de = debut(auj), avantDe = premier(de, -mois);
  return { nom, de, a: auj, avantDe, avantA: [plusJours(avantDe, ecartJours(de, auj)), plusJours(de, -1)].sort()[0], mois: cle === 'annee' ? midi(auj).getMonth() + 1 : cle === 'trimestre' ? (midi(auj).getMonth() % 3) + 1 : mois, avant, fin: plusJours(premier(auj, cle === 'mois' || cle === 'douze' ? 1 : cle === 'trimestre' ? 3 - (midi(auj).getMonth() % 3) : 12 - midi(auj).getMonth()), -1) };
}
// Toutes les ventes : les leads devenus clients, et les soumissions vendues sans lead
export function ventes() {
  // Un client qui achète deux fois fait deux ventes, chacune à sa date ; son contrat mensuel ne compte qu'une fois
  return [...S.leads.flatMap((l) => ventesDe(l).map((v, i, t) => [l, v, i === t.length - 1])).map(([l, v, derniere]) => ({ nom: l.entreprise, vers: `lead|${l.id}`, jour: v.jour, montant: v.montant, mensuel: derniere ? nombre(l.mensuel) : 0, source: l.source || 'Sans source', services: l.services_vendus?.length ? l.services_vendus : l.services || [], vendeur: l.responsable || 'Sans responsable' })),
    ...S.soumissions.filter((x) => decidee(x) && !leadDe(x.lead_id)).map((x) => ({ nom: x.client?.nom || 'Sans nom', vers: `soumission|${x.id}`, jour: ymd(new Date(x.vendue_le || x.acceptee_le || x.cree_le)), montant: totauxSoumission(x).net, mensuel: 0, source: 'Sans source', services: [], vendeur: 'Sans responsable' }))];
}
const entre = (liste, de, a) => liste.filter((v) => v.jour >= de && v.jour <= a);
const s = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const nomService = (cle) => (S.reglages.services || []).find((x) => x.cle === cle)?.nom || 'Autre';
const fleche = (actuel, avant, points = false) => { const p = points ? actuel - avant : ((actuel - avant) / avant) * 100; return `${p >= 0 ? '↑' : '↓'} ${points ? `${Math.abs(Math.round(p))} pt` : pourcent(Math.abs(p))}`; };
const ecart = (actuel, avant, { inverse = false, points = false } = {}) => (actuel === null || avant === null || (!avant && !points) ? '' : ` <em class="${(actuel >= avant) !== inverse ? 'bien' : 'mal'}">${fleche(actuel, avant, points)}</em>`);
const parGroupe = (liste, cles) => { const par = new Map(); for (const v of liste) for (const k of cles(v)) { const g = par.get(k) || { nom: k, montant: 0, nb: 0 }; g.montant += v.montant / cles(v).length; g.nb += 1; par.set(k, g); } return [...par.values()].sort((a, b) => b.montant - a.montant || b.nb - a.nb); };
const barresVentes = (g) => (g.length ? barresCouchees(g.slice(0, 7).map((x) => ({ nom: e(x.nom), valeur: x.montant, texte: argent(x.montant), detail: s(x.nb, 'vente'), bulle: `${x.nom}|${argent(x.montant)}|${s(x.nb, 'vente')}` }))) : vide('Aucune vente dans cette période.'));

// ---------- Les cartes : [titre, large, production, contenu] ----------
const CARTES = {
  ventes: ['Ventes et objectif', false, false, (b, v) => {
    const l = entre(v, b.de, b.a), total = somme(l, 'montant'), mensuel = somme(l, 'mensuel'), objectif = nombre(S.reglages.objectif_ventes) * (periode === 'mois' ? 1 : periode === 'trimestre' ? 3 : 12), passes = ecartJours(b.de, b.a) + 1, duree = ecartJours(b.de, b.fin) + 1, rythme = periode !== 'douze' && passes >= 5 && passes < duree ? (total / passes) * duree : null, moyenne = l.length ? total / l.length : 0, manque = Math.max(0, objectif - total), avant = somme(entre(v, b.avantDe, b.avantA), 'montant');
    const case1 = (nom, valeur, detail) => `<div><small>${nom}</small><b>${valeur}</b><span class="ecart">${detail}</span></div>`;
    return `<strong class="heros">${argent(total)}</strong><p>${s(l.length, 'vente')}${mensuel ? ` · + ${argent(mensuel)} par mois` : ''}${avant ? ` · <b class="${total >= avant ? 'bien' : 'mal'}">${fleche(total, avant)}</b> contre ${b.avant}` : ''}</p>
      ${objectif ? `${barre((total / objectif) * 100, `${pourcent((total / objectif) * 100)} de l’objectif`)}<p>${pourcent((total / objectif) * 100)} de votre objectif de ${argent(objectif)}</p><div class="quatre">${manque ? case1('Il manque', argent(manque), moyenne ? `environ ${s(Math.ceil(manque / moyenne), 'vente')}` : '') : case1('Dépassé de', argent(total - objectif), 'objectif atteint')}${rythme === null ? case1('Vente moyenne', argent(moyenne), '') : case1('À ce rythme', argent(rythme), `à la fin ${periode === 'mois' ? 'du mois' : periode === 'trimestre' ? 'du trimestre' : 'de l’année'}`)}</div>` : '<p>Fixez votre objectif de ventes par mois pour suivre votre progrès.</p><button type="button" class="ui-btn" data-vers="p-reglages|argent">Fixer mon objectif</button>'}${l.length ? `<div class="dernieres"><small>Dernières ventes</small>${[...l].sort((x, y) => y.jour.localeCompare(x.jour)).slice(0, 3).map((x) => `<button type="button" data-vers="${e(x.vers)}"><span>${e(x.nom)}</span><b>${argent(x.montant)}</b></button>`).join('')}</div>` : ''}`;
  }],
  afaire: ['À faire et alertes', false, false, () => { const l = alertes(); return l.length ? `<ul class="alertes-liste">${l.slice(0, 5).map((a) => `<li><button type="button" data-vers="${e(a.vers.join('|'))}">${ico(a.icone, `kx-ico ${a.niveau === 'grave' ? 'mal' : ''}`)}<span><b>${e(a.titre)}</b><small>${e(a.detail)}</small></span></button></li>`).join('')}</ul>${l.length > 5 ? `<button type="button" class="ui-btn ui-btn-ghost" popovertarget="menu-alertes">Voir les ${l.length}</button>` : ''}` : vide('Rien ne presse. Tout est à jour.'); }],
  tendance: ['Ventes des 12 derniers mois', true, false, (b, v) => {
    const mois = Array.from({ length: 12 }, (_, i) => premier(b.a, i - 11).slice(0, 7)), par = mois.map((m) => v.filter((x) => x.jour.slice(0, 7) === m));
    return `${colonnes(mois.map((m, i) => { const d = midi(`${m}-15`), t = somme(par[i], 'montant'); return { nom: d.toLocaleDateString('fr-CA', { month: 'short' }).replace('.', ''), valeur: t, fort: i === 11, bulle: `${d.toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' })}|${argent(t)}|${s(par[i].length, 'vente')}` }; }), { cible: nombre(S.reglages.objectif_ventes), titre: 'Ventes par mois' })}<p class="aide">Moyenne : ${argent(somme(par.flat(), 'montant') / 12)} par mois. La dernière colonne est le mois en cours.</p>`;
  }],
  performance: ['Performance de vente', false, false, (b) => {
    const x = bilanVentes(S.leads, b.de, b.a), y = bilanVentes(S.leads, b.avantDe, b.avantA), pc = premierContact(x.recus), pcAvant = premierContact(y.recus), delai = (h) => (h === null ? '—' : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : s(Math.round(h / 24), 'jour')), case1 = (nom, valeur, note, fl) => `<div><small>${nom}</small><b>${valeur}${fl}</b><span class="ecart">${note}</span></div>`;
    return `<div class="quatre">${case1('Clients gagnés', pourcent(x.taux), `${x.gagnes.length} sur ${x.gagnes.length + x.perdus.length} réponses`, ecart(x.taux, y.taux, { points: true }))}${case1('Vente moyenne', x.moyenne === null ? '—' : argent(x.moyenne), 'par vente', ecart(x.moyenne, y.moyenne))}${case1('Délai de vente', x.cycle === null ? '—' : s(Math.round(x.cycle), 'jour'), 'de la demande au oui', ecart(x.cycle, y.cycle, { inverse: true }))}${case1('Nouveaux clients potentiels', String(x.recus.length), b.nom.toLowerCase(), ecart(x.recus.length, y.recus.length))}${case1('Premier contact', delai(pc), 'après la demande', ecart(pc, pcAvant, { inverse: true }))}</div><p class="aide">Flèches : contre ${b.avant}.</p>`;
  }],
  entonnoir: ['De la demande à la vente', false, false, (b) => {
    const recus = bilanVentes(S.leads, b.de, b.a).recus, passe = (l, etapes) => etapes.includes(l.etape) || (l.historique || []).some((h) => etapes.includes(h.etape)), contacte = recus.filter((l) => l.etape !== 'nouveau' && !(l.etape === 'perdu' && !(l.historique || []).some((h) => ['appel', 'courriel', 'texto'].includes(h.type))) || (l.historique || []).some((h) => ['appel', 'courriel', 'texto'].includes(h.type)));
    const chiffre = contacte.filter((l) => passe(l, ['rendez_vous', 'formation', 'service']) || S.soumissions.some((x) => x.lead_id === l.id)), vendus = chiffre.filter((l) => l.etape === 'service'), rangs = [['Reçus', recus], ['Contactés', contacte], ['Rencontrés ou chiffrés', chiffre], ['Vendus', vendus]];
    return recus.length ? barresCouchees(rangs.map(([nom, l], i) => ({ nom, valeur: l.length, texte: String(l.length), detail: i ? `${pourcent(rangs[i - 1][1].length ? (l.length / rangs[i - 1][1].length) * 100 : 0)} de l’étape d’avant` : b.nom.toLowerCase(), bulle: `${nom}|${s(l.length, 'demande')}|${pourcent((l.length / recus.length) * 100)} des demandes reçues` })), { max: recus.length }) : vide('Aucune demande reçue dans cette période.');
  }],
  prevision: ['Ventes à venir', false, false, () => {
    const l = etapesPipeline().filter(([c]) => !['service', 'perdu'].includes(c)).map(([c, nom]) => { const d = S.leads.filter((x) => x.etape === c), t = somme(d, 'valeur'); return { nom, nb: d.length, total: t, pese: t * chance(c) / 100, part: chance(c) }; }), total = somme(l, 'pese');
    return `<strong class="heros">${argent(total)}</strong><p>probables, sur ${argent(somme(l, 'total'))} en jeu</p>${barresCouchees(l.map((x) => ({ nom: e(x.nom), valeur: x.pese, texte: argent(x.pese), detail: `${s(x.nb, 'client')} · ${argent(x.total)} × ${x.part} %`, bulle: `${x.nom}|${argent(x.total)} en jeu|${x.part} % de chance|${argent(x.pese)} attendus` })))}`;
  }],
  terrain: ['Sur le terrain maintenant', false, true, () => {
    const sites = S.chantiers.map((c) => ({ c, sur: presents(c.id) })).filter((x) => x.sur.length).sort((a, b) => b.sur.length - a.sur.length);
    return `${sites.slice(0, 5).map(({ c, sur }) => { const q = [...new Set(sur.map((h) => employeDe(h.employe_id)?.equipe_id))].map(equipeDe).filter(Boolean), tot = [...sur].sort((a, b) => new Date(a.debut) - new Date(b.debut))[0]; return `<button type="button" class="doc-lien" data-vers="p-carte|${e(c.id)}"><b>${e(nomChantier(c))}</b><small>${q.map(pastilleEquipe).join(' ')} · ${s(sur.length, 'personne')} depuis ${heureCourte(tot.debut)} · ${chrono(tot)}${rangJour(c) ? ` · ${rangJour(c)}` : ''}</small></button>`; }).join('') || vide('Personne n’est pointé en ce moment.')}<button type="button" class="ui-btn ui-btn-outline" data-vers="p-carte">${ico('epingle')} Voir la carte</button>`;
  }],
  rentabilite: ['Rentabilité des chantiers en cours', false, true, () => {
    const l = chantiersRentables('cours', '0000'), t = totaliser(l), cible = nombre(S.reglages.marge_cible);
    return l.length ? `<strong class="heros">${pourcent(t.pct, 1)}</strong><p>de marge prévue, ${argent(t.marge)} sur ${argent(t.revenu)}${cible ? ` · cible ${pourcent(cible)}` : ''}</p>${[...l].sort((a, b) => (a.b.pct ?? 1e9) - (b.b.pct ?? 1e9)).slice(0, 4).map(({ c, b }) => `<button type="button" class="doc-lien rangee" data-vers="chantier|${e(c.id)}"><span><b>${e(nomChantier(c))}</b><small>${b.alertes.find((a) => a[0] !== 'info') ? e(b.alertes.find((a) => a[0] !== 'info')[1]) : `avancement ${b.avance} %`}</small></span><strong class="${sousCible(b.pct, cible) ? 'mal' : ''}">${pourcent(b.pct)}</strong></button>`).join('')}` : vide('Aucun chantier en cours.');
  }],
  carnet: ['Travaux à venir', false, true, () => {
    const l = S.chantiers.filter((c) => !['annule', 'termine'].includes(c.statut)).map((c) => ({ c, b: bilan(c) })), reste = somme(l, (x) => x.b.revenu * (1 - x.b.avance / 100)), heures = somme(l, (x) => Math.max(0, x.b.heuresProjetees - x.b.heuresReelles)), gens = S.employes.filter((x) => x.actif !== false && x.equipe_id).length, sem = gens ? heures / (gens * (nombre(S.reglages.heures_semaine) || 40)) : 0, equipes = equipesMaison(), attente = l.filter((x) => x.c.statut === 'a_planifier').length;
    const semaines = Array.from({ length: 4 }, (_, i) => { const jours = semaineDe(plusJours(ymd(), i * 7)).filter((j) => !ferme(j) && j >= ymd()), places = jours.length * equipes.length, prises = somme(equipes, (q) => jours.filter((j) => S.affectations.some((a) => a.equipe_id === q.id && travaille(a, j) && !['annule', 'termine'].includes(chantierDe(a.chantier_id)?.statut))).length); return { nom: i ? `Semaine du ${dateCourte(plusJours(semaineDe(plusJours(ymd(), i * 7))[0], 1))}` : 'Reste de la semaine', valeur: places ? (prises / places) * 100 : 0, texte: places ? pourcent((prises / places) * 100) : '—', bulle: `Équipes occupées|${s(prises, 'journée')} sur ${places}` }; });
    return `<strong class="heros">${argent(reste)}</strong><p>de travaux vendus à exécuter${gens ? `, soit ${heuresTexte(heures)} : environ ${sem.toLocaleString('fr-CA', { maximumFractionDigits: 1 })} semaine${sem >= 2 ? 's' : ''} pour ${s(gens, 'personne')}` : ''}</p>${equipes.length ? `<p class="aide">Équipes occupées</p>${barresCouchees(semaines, { max: 100 })}` : ''}${attente ? `<button type="button" class="doc-lien" data-vers="p-calendrier"><b>${s(attente, 'chantier')} à planifier</b><small>Ouvrir le calendrier</small></button>` : ''}`;
  }],
  argent: ['Argent à recevoir', false, true, () => {
    const a = comptes(), max = Math.max(1, ...a.tranches.map(([, m]) => m)), faits = somme(a.aFacturer, 'montant');
    return `<strong class="heros">${argent(a.recevoir)}</strong><p>${a.retard ? `dont <b class="mal">${argent(a.retard)} en retard</b>` : 'rien en retard'}</p>${barresCouchees(a.tranches.filter(([, m], i) => m || i < 2).map(([nom, m]) => ({ nom, valeur: m, texte: argent(m) })), { max })}${faits >= 1 ? `<button type="button" class="doc-lien rangee" data-vers="p-factures"><span><b>Fait, pas encore facturé</b><small>${s(a.aFacturer.length, 'chantier')}</small></span><strong>${argent(faits)}</strong></button>` : ''}`;
  }],
  services: ['Ventes par service', false, false, (b, v) => barresVentes(parGroupe(entre(v, b.de, b.a), (x) => (x.services.length ? x.services.map(nomService) : ['Sans service'])))],
  sources: ['Ventes par source', false, false, (b, v) => barresVentes(parGroupe(entre(v, b.de, b.a), (x) => [x.source]))],
  vendeurs: ['Ventes par personne', false, false, (b, v) => { const g = parGroupe(entre(v, b.de, b.a), (x) => [x.vendeur]), max = Math.max(1, ...g.map((x) => x.montant), ...S.membres.map((m) => nombre(m.objectif) * b.mois)); return g.length ? barresCouchees(g.map((x) => { const o = nombre(S.membres.find((m) => m.nom === x.nom)?.objectif) * b.mois; return { nom: e(x.nom), valeur: x.montant, texte: argent(x.montant), detail: `${s(x.nb, 'vente')}${o ? ` · ${pourcent((x.montant / o) * 100)} de ${argent(o)}` : ''}`, bulle: `${x.nom}|${argent(x.montant)}|${s(x.nb, 'vente')}` }; }), { max }) : vide('Aucune vente dans cette période.'); }],
  pertes: ['Pourquoi on perd des ventes', false, false, (b) => { const l = bilanVentes(S.leads, b.de, b.a).perdus, par = new Map(); for (const x of l) { const r = x.perdu_raison || 'Raison non précisée', g = par.get(r) || { nb: 0, montant: 0 }; g.nb += 1; g.montant += nombre(x.valeur); par.set(r, g); } return l.length ? barresCouchees([...par].sort((a, c) => c[1].nb - a[1].nb).slice(0, 6).map(([nom, g]) => ({ nom: e(nom), valeur: g.nb, texte: String(g.nb), detail: `${argent(g.montant)} perdus` }))) : vide('Aucune vente perdue dans cette période.'); }],
  heures: ['Heures de la semaine', false, true, () => { const de = plusJours(ymd(), -midi(ymd()).getDay()), l = S.heures.filter((h) => ymd(new Date(h.debut)) >= de), g = equipesMaison().map((q) => ({ nom: q.nom, h: somme(l.filter((h) => employeDe(h.employe_id)?.equipe_id === q.id), heuresDe) })); return `<strong class="heros">${heuresTexte(somme(l, heuresDe))}</strong><p>${s(enCours().length, 'personne')} au travail en ce moment · ${s(l.filter((h) => h.fin && !h.approuve).length, 'pointage')} à approuver</p>${barresCouchees(g.map((x) => ({ nom: e(x.nom), valeur: x.h, texte: heuresTexte(x.h) })))}`; }]
};
const DEFAUT = ['ventes', 'afaire', 'terrain', 'argent', 'rentabilite', 'carnet', 'tendance', 'performance', 'prevision', 'entonnoir', 'services'];
const permise = (c) => CARTES[c] && (!CARTES[c][2] || avecProduction());
const choisies = () => (prises || S.preferences?.tableau?.cartes || DEFAUT).filter(permise);

// ---------- Le parcours : où en est l'entreprise, de gauche à droite ----------
function parcours() {
  const ouverts = S.leads.filter((l) => !['service', 'perdu'].includes(l.etape)), relancer = ouverts.filter(aFaireLead).length, attente = S.soumissions.filter((x) => ['envoyee', 'ouverte', 'lue'].includes(x.statut)), prep = S.soumissions.filter((x) => x.statut === 'brouillon').length;
  const case1 = (vers, icone, nom, valeur, detail, alerte) => `<button type="button" data-vers="${vers}">${ico(icone)}<small>${nom}</small><strong>${valeur}</strong><span class="${alerte ? 'mal' : ''}">${detail}</span></button>`;
  const l = [case1('tab-pipeline', 'pipeline', 'Clients à suivre', ouverts.length, relancer ? `${relancer} à relancer` : 'relances à jour', relancer), case1('p-soumissions', 'fichier', 'Soumissions en attente', court(somme(attente, (x) => totauxSoumission(x).net)), `${s(attente.length, 'soumission')}${prep ? ` · ${prep} à envoyer` : ''}`)];
  if (avecProduction()) {
    const cours = S.chantiers.filter((c) => c.statut === 'en_cours').length, plan = S.chantiers.filter((c) => c.statut === 'a_planifier').length, a = comptes();
    l.push(case1('p-chantiers', 'casque', 'Chantiers en cours', cours, plan ? `${plan} à planifier` : 'tout est planifié', plan), case1('p-factures', 'dollar', 'À recevoir', court(a.recevoir), a.nbRetard ? `${s(a.nbRetard, 'facture')} en retard` : 'rien en retard', a.nbRetard));
  } else l.push(case1('tab-pipeline', 'coche', 'Clients', S.leads.filter((x) => x.etape === 'service').length, `${argent(somme(S.leads.filter((x) => x.etape === 'service'), 'mensuel'))} par mois`));
  return `<nav class="parcours" aria-label="Parcours">${l.join('')}</nav>`;
}
export function dessiner() {
  const b = bornes(), v = ventes(), l = choisies(), reste = Object.keys(CARTES).filter((c) => permise(c) && !l.includes(c)), auj = midi(ymd());
  const date = auj.toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }), depart = edition ? '' : departHtml();
  // Compte neuf : le guide seul, sans une page de zéros
  if (depart && compteNeuf()) return peindre(zone, `<div class="tete"><div><h1>Tableau de bord</h1><p>${date}</p></div></div>${depart}`);
  peindre(zone, `<div class="tete"><div><h1>Tableau de bord</h1><p>${date}</p></div><select class="ui-input" id="tableau-periode" aria-label="Période">${Object.entries(PERIODES).map(([k, [n]]) => `<option value="${k}"${k === periode ? ' selected' : ''}>${n}</option>`).join('')}</select>${edition ? '<button type="button" class="ui-btn ui-btn-ghost" data-geste="defaut">Remettre par défaut</button><button type="button" class="ui-btn ui-btn-primary" data-geste="fini">Terminé</button>' : '<button type="button" class="ui-btn ui-btn-outline" data-geste="personnaliser">Personnaliser</button>'}</div>${depart}${parcours()}
    ${edition ? `<section class="ui-card reserve"><h2 class="ui-title">Cartes à ajouter</h2><div class="kx-pipe-avenir">${reste.map((c) => `<button type="button" data-ajouter="${c}">+ ${CARTES[c][0]}</button>`).join('') || '<p class="aide">Toutes les cartes sont affichées.</p>'}</div></section>` : ''}
    <div class="cartes${edition ? ' edition' : tout ? '' : ' court'}">${l.map((c, i) => { const [titre, large, , contenu] = CARTES[c]; let corps; try { corps = contenu(b, v); } catch (x) { console.error(x); corps = vide('Cette carte n’a pas pu être calculée.'); } return `<section class="ui-card carte${large ? ' large' : ''}${c === 'ventes' ? ' nuit' : ''}" data-carte="${c}"${edition ? ' draggable="true"' : ''}><h2 class="ui-title">${titre}</h2>${edition ? `<div class="outils-carte"><button type="button" data-monter="${i}" aria-label="Déplacer ${titre} avant"${i ? '' : ' disabled'}>←</button><button type="button" data-descendre="${i}" aria-label="Déplacer ${titre} après"${i < l.length - 1 ? '' : ' disabled'}>→</button><button type="button" data-enlever="${c}" aria-label="Retirer ${titre}">✕</button></div>` : ''}${corps}</section>`; }).join('') || `<section class="ui-card">${vide('Aucune carte choisie.')}</section>`}</div>${!edition && l.length > 3 ? `<button type="button" class="ui-btn ui-btn-outline voir-cartes" data-geste="tout" aria-expanded="${tout}">${tout ? 'Voir moins' : `Voir les ${l.length - 3} autres cartes`}</button>` : ''}`);
}
export async function ouvrir() { if (!S.preferences) { await preferences.lire(); S.preferences ||= { tableau: {} }; periode = PERIODES[S.preferences.tableau?.periode] ? S.preferences.tableau.periode : 'mois'; } }
const garder = () => essayer(() => preferences.garder({ ...S.preferences?.tableau, cartes: choisies(), periode }), 'Vos choix n’ont pas été gardés. Vérifiez votre connexion.');
function bouger(de, vers) { const l = choisies(); l.splice(vers, 0, l.splice(de, 1)[0]); prises = l; dessiner(); }

export function demarrer(fournis) {
  outils = fournis;
  zone.addEventListener('change', (ev) => { if (ev.target.id === 'tableau-periode') { periode = ev.target.value; dessiner(); garder(); } });
  zone.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.vers) { const [genre, id] = d.vers.split('|'); return outils.ouvrir(genre, id || null); }
    if (d.geste === 'cacher-depart') { if (await essayer(() => preferences.garder({ ...S.preferences?.tableau, depart: 'cache' }))) dessiner(); return; }
    if (d.geste === 'tout') { tout = !tout; return dessiner(); }
    if (d.geste === 'personnaliser') { edition = true; prises = choisies(); return dessiner(); }
    if (d.geste === 'defaut') { prises = [...DEFAUT]; return dessiner(); }
    if (d.geste === 'fini') { edition = false; const ok = await garder(); prises = null; dessiner(); if (ok) dire('Votre tableau de bord est enregistré.'); return; }
    if (d.ajouter) { prises = [...choisies(), d.ajouter]; return dessiner(); }
    if (d.enlever) { prises = choisies().filter((c) => c !== d.enlever); return dessiner(); }
    if (d.monter) return bouger(Number(d.monter), Number(d.monter) - 1);
    if (d.descendre) return bouger(Number(d.descendre), Number(d.descendre) + 1);
  });
  zone.addEventListener('dragstart', (ev) => { glisse = edition ? ev.target.closest('[data-carte]')?.dataset.carte : null; if (glisse) ev.dataTransfer.setData('text/plain', glisse); });
  zone.addEventListener('dragover', (ev) => { if (glisse && ev.target.closest('[data-carte]')) ev.preventDefault(); });
  zone.addEventListener('drop', (ev) => { const c = ev.target.closest('[data-carte]')?.dataset.carte; if (!glisse || !c) return; ev.preventDefault(); const l = choisies(); if (c !== glisse) bouger(l.indexOf(glisse), l.indexOf(c)); glisse = null; });
}
