// Chantiers : tableau de production, page du chantier, dépenses, extras, photos.
import { argent, argentCents, pourcent, heuresTexte, dateCourte, ymd, plusJours, nombre, cent, somme, totauxSoumission, lignesRetenues, coutantPrevu, parSt, CATEGORIES, joursDe, ouvrable, enConflit, devancer, heureTexte, dureeTexte, heuresDe, sousCible, rentabilite, netDe } from './calcul.js';
import { $, e, ico, dire, essayer, confirmer, formulaire, poserChoix, fenetre, enTete, barre, vide, peindre, reduirePhoto, image, tel, kpi, onglets, boutonRetour, listesFiltre } from './outils.js';
import { S, garder, retirer, creerNumerote, modifierChantier, completer, chantierDe, equipeDe, employeDe, leadDe, soumissionDe, dans, nomChantier, presents, bilan, argentDe, ETAPES_CHANTIER, nomStatut, estEquipe, fichiers, membresDe, relire, avecProduction, mainPrevue, budgetPour, suivreEquipes, equipesMaison, sousTraitants } from './donnees.js';
import { extraHtml } from './doc/documents.js';
import { depotDe, apercuSolde, inscrireDepot, depotNonPaye, facturerSolde, recevoirDepot, champsDepot, etapeArgent, finaleEnPreparation, factureDuChantier } from './factures.js';
import { boiteQuestion, questionOuverte, resumeSuivi, zoneEnvoi } from './envois.js';

export const tables = ['chantiers', 'affectations', 'equipes', 'employes', 'heures', 'depenses', 'photos', 'budgets', 'extras', 'taux', 'factures', 'paiements', 'soumissions', 'suivis'];
let outils = {}, ouvert = null, vue = 'tableau', recherche = '', onglet = 'suivi', glisse = null;
const zone = $('p-chantiers');

// ---------- Ce qui se dit d'un chantier ----------
export const affectationsDe = (c) => [...dans('affectations', 'chantier_id', c.id)].sort((a, b) => a.debut.localeCompare(b.debut));
export const equipesDe = (c) => [...new Set(affectationsDe(c).map((a) => a.equipe_id))].map(equipeDe).filter(Boolean);
export const periode = (c) => { const l = affectationsDe(c); return l.length ? { debut: l[0].debut, fin: l.reduce((m, a) => (a.fin > m ? a.fin : m), l[0].fin) } : null; };
export const joursPrevus = (c) => [...new Set(affectationsDe(c).flatMap(joursDe))].sort();
// « jour 3 sur 5 » : les jours travaillés prévus, pas les jours du calendrier
export function rangJour(c, jour = ymd()) {
  const jours = joursPrevus(c), fait = jours.filter((j) => j <= jour).length;
  return jours.length && fait ? `jour\u00a0${fait}\u00a0sur\u00a0${jours.length}` : '';
}
export const lienItineraire = (c) => `https://www.google.com/maps/dir/?api=1&destination=${c.lat ? `${Number(c.lat)},${Number(c.lng)}` : encodeURIComponent(c.adresse || '')}`;
export const pastilleEquipe = (q) => `<span class="equipe"><i class="point" style="--c:${e(q.couleur)}"></i>${e(q.nom)}</span>`;
const stSansDate = (c) => sousTraitants().filter((q) => (c.taches || []).some((t) => t.st_id === q.id && !t.fait) && !affectationsDe(c).some((a) => a.equipe_id === q.id));
const TEINTE = { en_cours: 'bon', en_pause: 'attention', annule: 'grave' };
export const etatChantier = (c) => `<span class="etat ${TEINTE[c.statut] || ''}">${nomStatut(c.statut)}</span>`;
const trace = (c, texte, plus = {}) => [...(c.notes || []), { le: new Date().toISOString(), par: S.profil.nom, texte, ...plus }];

function carte(c) {
  const p = periode(c), q = equipesDe(c), sur = presents(c.id), b = estEquipe() ? null : bilan(c), alerte = b?.alertes.find((a) => a[0] !== 'info');
  return `<article class="kx-pipe-carte" draggable="true" data-id="${e(c.id)}"><button type="button" data-ouvrir="${e(c.id)}"><b>${e(nomChantier(c))}</b><small>${e(c.adresse || 'Aucune adresse')}</small>
    <span class="bas"><strong>${b ? argent(b.revenu) : `N° ${e(c.numero)}`}</strong><small>${p ? `${dateCourte(p.debut)}${p.fin !== p.debut ? ` au ${dateCourte(p.fin)}` : ''}` : 'Sans date'}</small></span>
    ${q.length ? `<span class="equipes">${q.map(pastilleEquipe).join('')}</span>` : ''}${c.statut === 'en_cours' ? barre(c.avancement, `Avancement ${c.avancement} %`) : ''}
    ${sur.length ? `<em class="jour">${sur.length} sur place</em>` : ''}${b && c.statut === 'termine' ? etiquetteArgent(c, b) : ''}${alerte ? `<em class="${alerte[0] === 'grave' ? 'retard' : 'manque'}">${e(alerte[1])}</em>` : c.statut === 'a_planifier' ? '<em class="manque">Aucune équipe prévue</em>' : ''}</button>
    <select aria-label="Changer l’étape de ${e(nomChantier(c))}">${ETAPES_CHANTIER.map(([s, n]) => `<option value="${s}"${s === c.statut ? ' selected' : ''}>${n}</option>`).join('')}</select></article>`;
}
const ARGENT = { sans_prix: ['Aucun prix inscrit', 'manque'], a_facturer: ['À facturer', 'retard'], a_envoyer: ['Facture à envoyer', 'manque'], a_recevoir: ['À recevoir', 'manque'], retenue: ['Retenue à facturer', 'manque'], paye: ['Payé au complet', 'jour'] };
const etiquetteArgent = (c, b) => { const x = etapeArgent(c, b), [nom, classe] = ARGENT[x.etat]; return `<em class="${x.retard ? 'retard' : classe}">${nom}${x.montant ? ` · ${argent(x.montant)}` : ''}</em>`; };
const tris = { equipe: '', service: '', argent: '' };
const trie = (c) => (!tris.equipe || affectationsDe(c).some((a) => a.equipe_id === tris.equipe)) && (!tris.service || c.service === tris.service) && (!tris.argent || etapeArgent(c).etat === tris.argent);
const trisHtml = () => listesFiltre(tris, [['equipe', 'Toutes les équipes', S.equipes.filter((q) => q.actif !== false).map((q) => [q.id, q.nom])], ['service', 'Tous les services', [...new Set(S.chantiers.map((c) => c.service).filter(Boolean))].map((v) => [v, (S.reglages.services || []).find((s) => s.cle === v)?.nom || v])], ['argent', 'Tous les paiements', estEquipe() ? [] : Object.entries(ARGENT).map(([k, [n]]) => [k, n])]]);
const cherche = (c) => { if (!trie(c)) return false; const q = recherche.toLowerCase(); return !q || `${c.numero} ${nomChantier(c)} ${c.adresse} ${c.client?.nom} ${c.client?.telephone}`.toLowerCase().includes(q); };
// Les chantiers terminés et payés quittent le tableau après deux mois ; ils restent dans la liste
const recent = (c) => c.statut !== 'termine' || (!estEquipe() && !['paye', 'sans_prix'].includes(etapeArgent(c).etat)) || (c.fin_reelle || ymd(new Date(c.maj_le))) >= plusJours(ymd(), -60);

function listeChantiers(vus) {
  if (!vus.length) return vide(S.chantiers.length ? 'Aucun chantier ne correspond.' : 'Aucun chantier. Le premier se crée ici, ou en un clic depuis une soumission vendue.');
  return `<section class="ui-card"><div class="table-tour"><table class="ui-table"><thead><tr><th>Chantier</th><th>État</th><th>Dates</th><th>Avancement</th>${estEquipe() ? '' : '<th>Contrat et extras</th><th>Marge prévue</th>'}</tr></thead><tbody>${vus.map((c) => {
    const p = periode(c), b = estEquipe() ? null : bilan(c);
    return `<tr data-ouvrir="${e(c.id)}" tabindex="0"><td><b>${e(nomChantier(c))}</b><small class="sous">${e(c.adresse || '')}</small></td><td>${etatChantier(c)}</td><td>${p ? dateCourte(p.debut) : '—'}</td><td>${Number(c.avancement) || 0} %</td>${b ? `<td>${argent(b.revenu)}</td><td class="${sousCible(b.pct, S.reglages.marge_cible) ? 'mal' : ''}">${pourcent(b.pct)}</td>` : ''}</tr>`;
  }).join('')}</tbody></table></div></section>`;
}

export function dessiner() {
  const c = ouvert && chantierDe(ouvert);
  if (c) {
    peindre(zone, pageChantier(c));
    // Au téléphone, la barre d'étapes défile : on montre l'étape rendue
    const barreE = zone.querySelector('.kx-pipe-barre'), ici = [...barreE.querySelectorAll('.faite')].at(-1);
    if (ici) barreE.scrollLeft = ici.offsetLeft - barreE.offsetLeft - (barreE.clientWidth - ici.offsetWidth) / 2;
    return chargerPhotos(c);
  }
  ouvert = null;
  const vivants = S.chantiers.filter((x) => x.statut !== 'annule'), vus = vivants.filter(cherche), enCours = vivants.filter((x) => x.statut === 'en_cours').length, attente = vivants.filter((x) => ['a_planifier', 'planifie'].includes(x.statut));
  const garde = document.activeElement?.id === 'chantier-recherche';
  if (!S.chantiers.length) return peindre(zone, `<div class="kx-pipe-tete"><div><h1>Chantiers</h1><p>Les travaux vendus, de la planification au paiement</p></div></div>
    <div class="ui-card">${estEquipe() ? vide('Aucun chantier pour le moment.') : vide('Aucun chantier pour le moment. Il se crée tout seul quand un client dit oui.', '<button type="button" class="ui-btn ui-btn-primary" data-nouveau>+ Créer un chantier</button>')}</div>`);
  peindre(zone, `<div class="kx-pipe-tete"><div><h1>Chantiers</h1><p>${enCours} en cours · ${attente.length} à venir${estEquipe() ? '' : ` · ${argent(attente.reduce((t, x) => t + bilan(x).revenu, 0))} de travaux au programme`}</p></div>
      ${onglets([['tableau', 'Tableau'], ['liste', 'Liste']], vue, 'data-vue')}<input id="chantier-recherche" type="search" class="ui-input" placeholder="Chercher un chantier" aria-label="Chercher un chantier" value="${e(recherche)}">
      ${estEquipe() ? '' : '<button type="button" class="ui-btn ui-btn-primary" data-nouveau>+ Nouveau chantier</button>'}</div>
    <div class="tris">${trisHtml()}</div>
    ${vue === 'liste' ? listeChantiers([...vus].sort((a, b) => b.numero - a.numero)) : `<div class="kx-pipe" data-defile="chantiers">${ETAPES_CHANTIER.map(([s, n]) => {
    const dedans = vus.filter((x) => x.statut === s && recent(x)).sort((a, b) => (periode(a)?.debut || '9').localeCompare(periode(b)?.debut || '9'));
    return `<section class="kx-pipe-col" data-etape="${s}"><header><h3>${n}</h3><p>${estEquipe() ? '' : `${argent(dedans.reduce((t, x) => t + bilan(x).revenu, 0))} · `}${dedans.length} chantier${dedans.length > 1 ? 's' : ''}</p></header>${dedans.map(carte).join('')}${s === 'a_planifier' && !estEquipe() ? '<button type="button" class="kx-pipe-ajout" data-nouveau aria-label="Ajouter un chantier">+</button>' : ''}</section>`;
  }).join('')}</div>`}`);
  if (garde) { const r = $('chantier-recherche'); r.focus(); r.setSelectionRange(r.value.length, r.value.length); }
}
// La fiche d'un chantier créé à la main : retrouvée par le courriel ou le téléphone du client
const ficheDe = (cl) => { const chiffres = (v) => String(v || '').replace(/\D/g, '').slice(-10), mail = String(cl?.courriel || '').trim().toLowerCase(), num = chiffres(cl?.telephone); return (S.leads || []).find((l) => (mail && String(l.courriel || '').trim().toLowerCase() === mail) || (num.length === 10 && chiffres(l.telephone) === num)); };
export async function ouvrir(id) {
  if (id !== ouvert) onglet = 'suivi';
  ouvert = id;
  const c = id && chantierDe(id);
  if (c && !estEquipe()) await completer(c);
}

// Les postes sans rien d'inscrit tiennent en une ligne, avec le détail au besoin
function alertesHtml(l) {
  const vide = l.filter(([, t]) => /aucune (heure|dépense) inscrite/.test(t)), autres = vide.length > 1 ? l.filter((a) => !vide.includes(a)) : l;
  const ligne = ([n, t]) => `<li class="${n}">${ico(n === 'info' ? 'bulle' : 'alerte')}${e(t)}</li>`;
  const groupe = vide.length > 1 ? `<li class="attention">${ico('alerte')}Aucun coût réel inscrit pour ${vide.length} postes : la marge est une estimation.</li>` : '';
  return autres.length || groupe ? `<ul class="alertes">${autres.map(ligne).join('')}${groupe}</ul>` : '';
}
// ---------- Changer d'étape ----------
// Pas d'équipe, pas d'avancement : des heures déjà pointées prouvent qu'il y en avait une
const sansEquipe = (c) => !affectationsDe(c).length && !dans('heures', 'chantier_id', c.id).length;
function exigerEquipe(c) {
  dessiner();
  if (estEquipe()) return dire('Le bureau doit d’abord planifier une équipe sur ce chantier.', 'error');
  dire('Choisissez d’abord une équipe et une date.');
  return planifier(c.id);
}
async function changerStatut(c, statut) {
  if (!c || c.statut === statut) return;
  if (['planifie', 'en_cours', 'termine'].includes(statut) && sansEquipe(c)) return exigerEquipe(c);
  if (statut === 'termine') { dessiner(); return finirChantier(c.id); }
  const auj = ymd(), prevu = periode(c)?.debut;
  // Commencé d'avance : le calendrier suit. L'horaire appartient au bureau : un employé ne le change pas
  const avance = statut === 'en_cours' && !c.debut_reel && !estEquipe() ? devancer(affectationsDe(c), auj) : [];
  await essayer(async () => {
    await modifierChantier(c.id, (x) => ({ statut, notes: trace(x, `Étape : ${nomStatut(statut)}${avance.length ? ` (devancé : prévu le ${dateCourte(prevu)})` : ''}`, { type: 'etape' }),
      ...(statut === 'en_cours' && !x.debut_reel ? { debut_reel: auj } : {}), ...(x.statut === 'termine' ? { fin_reelle: null } : {}) }));
    for (const x of avance) await garder('affectations', x);
    if (!avance.length) dire(`${nomChantier(c)} : ${nomStatut(statut).toLowerCase()}`);
    else if (affectationsDe(c).some((x) => dejaPris(x).length)) dire('Chantier commencé et devancé à aujourd’hui, mais cette équipe a maintenant deux chantiers en même temps.', 'error');
    else dire('Chantier commencé. Le calendrier est devancé à aujourd’hui.');
  });
  dessiner();
}

// ---------- Finir : la date, le dépôt, et la facture finale se crée toute seule ----------
const ouvertsSur = (c) => dans('heures', 'chantier_id', c.id).filter((h) => !h.fin).length;
const encorePointes = (n) => (n ? `${n} personne${n > 1 ? 's sont encore pointées' : ' est encore pointée'} sur ce chantier : arrêtez leur temps dans « Heures ».` : '');
export async function finirChantier(id) {
  if (!estEquipe()) await essayer(async () => { await completer(chantierDe(id)); await relire('factures', 'paiements', 'extras', 'budgets'); });
  const c = chantierDe(id), deja = c?.statut === 'termine', auj = ymd();
  if (!c) return;
  if (!deja && sansEquipe(c)) return exigerEquipe(c);
  const clore = (fin) => modifierChantier(c.id, (x) => ({ statut: 'termine', avancement: 100, fin_reelle: fin, debut_reel: x.debut_reel && x.debut_reel <= fin ? x.debut_reel : [periode(c)?.debut, fin].filter(Boolean).sort()[0], notes: trace(x, `Étape : Terminé`, { type: 'etape' }) }));
  if (estEquipe()) {
    if (!(await confirmer('Les travaux sont finis ?', `« ${nomChantier(c)} » passe à « Terminé ». Le bureau verra qu’il est prêt à facturer. ${encorePointes(ouvertsSur(c))}`, 'Oui, c’est fini'))) return dessiner();
    await essayer(async () => { await clore(auj); dire('Chantier terminé. Le bureau peut facturer.'); });
    return dessiner();
  }
  const d = depotDe(c), b = bilan(c), reste = argentDe(c, b).reste, demande = d.montant > 0 && !d.recu && !d.paye && b.revenu > 0, attente = dans('extras', 'chantier_id', c.id).filter((x) => x.statut === 'propose').length;
  const avis = [encorePointes(ouvertsSur(c)), attente && `${attente} extra${attente > 1 ? 's attendent' : ' attend'} encore la réponse du client : ${attente > 1 ? 'ils ne seront pas facturés' : 'il ne sera pas facturé'}.`, !(b.revenu > 0) && 'Aucun prix n’est inscrit pour ce chantier : aucune facture ne sera créée. Inscrivez le prix dans « Coûts et profit ».'].filter(Boolean);
  const vente = soumissionDe(c.soumission_id), recuLe = vente?.acceptee_le || vente?.vendue_le;
  const resume = (paye, recu) => {
    const t = apercuSolde(c, paye, recu), rang = (n, v, gras = '') => `<div class="rang ${gras}"><span>${n}</span><b>${argentCents(v)}</b></div>`, plus = cent(somme(t.lignes.filter((l) => l.montant > 0), 'montant'));
    return t.sous <= 0 ? '<p>Tout est déjà facturé : aucune nouvelle facture.</p>' : `${rang('Travaux et extras', plus)}${t.lignes.filter((l) => l.montant < 0).map((l) => rang(e(l.nom), l.montant)).join('')}${t.retenue ? rang('Retenue, facturée plus tard', -t.retenue) : ''}${rang('Taxes', cent(t.tps + t.tvq))}${t.verse ? `${rang('Facture finale', t.total)}${rang('Dépôt reçu', -t.verse)}${rang('Reste à payer', cent(t.total - t.verse), 'gros')}` : rang('Facture finale', t.total, 'gros')}`;
  };
  const actuelle = factureDuChantier(c), partie = actuelle && actuelle.statut !== 'brouillon' ? actuelle : null;
  formulaire({ titre: deja ? 'Facture finale' : 'Les travaux sont finis ?', bouton: b.revenu > 0 && (apercuSolde(c).sous >= 0.01 || demande) ? (deja ? (partie ? `Mettre à jour la facture n° ${partie.numero}` : 'Créer la facture finale') : 'Terminer et créer la facture') : 'Terminer le chantier', classe: 'fin-chantier',
    champs: [avis.length ? { html: `<div class="avis-fin">${avis.map((x) => `<p>${e(x)}</p>`).join('')}</div>` } : null, deja ? null : [{ type: 'date', nom: 'fin', titre: 'Terminé le', valeur: auj, requis: true }],
      ...(demande ? [{ type: 'pastilles', nom: 'depot', titre: `Le dépôt de ${argentCents(d.montant)} a-t-il été payé ?`, options: [['oui', 'Oui, payé'], ['non', 'Non']], requis: true }, [{ type: 'nombre', nom: 'depot_montant', titre: 'Montant reçu, taxes comprises ($)', valeur: d.montant }, champsDepot(recuLe ? ymd(new Date(recuLe)) : auj)[0]], champsDepot(auj)[1]] : []),
      b.revenu > 0 ? { html: '<div class="resume-fin" aria-live="polite"></div>' } : null].filter(Boolean),
    autre: !deja && b.revenu > 0 && reste >= 0.01 && !finaleEnPreparation(c) ? ['Terminer sans créer de facture', async () => { await clore(auj); dire('Chantier terminé. La facture reste à créer.'); dessiner(); }] : null,
    pret: (f) => {
      const suivre = () => {
        const choix = demande ? f.elements.depot.value : '', zoneResume = f.querySelector('.resume-fin');
        if (demande) for (const n of ['depot_montant', 'depot_le', 'depot_moyen']) { const x = f.elements[n]; (x instanceof RadioNodeList ? x[0] : x).closest('fieldset, .kx-choix, label').hidden = choix !== 'oui'; }
        if (zoneResume) zoneResume.innerHTML = demande && !choix ? '<p>Répondez à la question sur le dépôt pour voir le montant de la facture.</p>' : resume(choix ? choix === 'oui' : undefined, choix === 'oui' && Number(f.elements.depot_montant.value));
      };
      f.addEventListener('input', suivre); f.addEventListener('change', suivre); suivre();
    },
    envoyer: async (v) => {
      if (v.depot === 'oui' && !(nombre(v.depot_montant) > 0 && v.depot_montant <= d.montant + 0.005 || (!d.f && nombre(v.depot_montant) > 0 && v.depot_montant <= apercuSolde(c).total))) { dire('Vérifiez le montant du dépôt : il dépasse ce qui est à payer.', 'error'); return false; }
      if (v.fin > auj) { dire('La date de fin ne peut pas être dans le futur.', 'error'); return false; }
      if (v.depot === 'oui') await inscrireDepot(c, { montant: v.depot_montant, le: v.depot_le, moyen: v.depot_moyen });
      if (v.depot === 'non') await depotNonPaye(c);
      if (!deja) await clore(v.fin);
      const f = b.revenu > 0 ? await facturerSolde(chantierDe(c.id)) : null;
      if (!f) { dessiner(); return dire(b.revenu > 0 ? 'Chantier terminé. Tout était déjà facturé.' : 'Chantier terminé.'); }
      dire(`${deja ? '' : 'Chantier terminé. '}${f.statut === 'brouillon' ? 'Vérifiez la facture finale, puis envoyez-la.' : `Facture n° ${f.numero} mise à jour : renvoyez-la au client.`}`);
      setTimeout(() => outils.ouvrir('facture', f.id));
    } });
}

// Toujours la même question au même endroit : où en est-on, et quoi faire ensuite ?
function prochaineEtape(c, b) {
  if (c.statut === 'annule') return '';
  const p = periode(c), auj = ymd(), bureau = !estEquipe(), geste = (attribut, texte, fort = true) => `<button type="button" class="ui-btn ${fort ? 'ui-btn-primary' : 'ui-btn-outline'}" ${attribut}>${texte}</button>`;
  const dates = p && (p.debut === p.fin ? `le ${dateCourte(p.debut)}` : `du ${dateCourte(p.debut)} au ${dateCourte(p.fin)}`);
  const [titre, texte, gestes] = ({
    a_planifier: () => ['Aucune date prévue', bureau ? 'Choisissez l’équipe et les jours.' : 'Le bureau choisit la date.', bureau ? [geste('data-action="planifier"', 'Planifier les travaux'), geste('data-statut="en_cours"', 'Commencer maintenant', false)] : []],
    planifie: () => [p && p.debut < auj ? `Devait commencer le ${dateCourte(p.debut)}` : `Prévu ${dates || 'bientôt'}`, 'Le premier pointage sur place le met « En cours » tout seul.', [geste('data-statut="en_cours"', 'Commencer les travaux')]],
    en_cours: () => [`Commencé le ${dateCourte(c.debut_reel || p?.debut || auj)}`, p && p.fin < auj ? `La fin était prévue le ${dateCourte(p.fin)}` : p ? `Fin prévue le ${dateCourte(p.fin)}` : '', [geste('data-statut="termine"', 'Les travaux sont finis'), geste('data-statut="en_pause"', 'Mettre en pause', false)]],
    en_pause: () => ['En pause', 'Reprenez quand l’équipe retourne sur place.', [geste('data-statut="en_cours"', 'Reprendre les travaux'), geste('data-statut="termine"', 'Les travaux sont finis', false)]],
    termine: () => {
      const fin = `Terminé le ${dateCourte(c.fin_reelle || auj)}`, rouvrir = geste('data-statut="en_cours"', 'Rouvrir le chantier', false);
      if (!bureau) return [fin, 'Le bureau s’occupe de la facture.', []];
      const x = etapeArgent(c, b), voir = (t) => geste(`data-facture="${e(x.f?.id)}"`, t);
      return { sans_prix: [fin, 'Aucun prix n’est inscrit pour ce chantier.', [geste('data-action="budget"', 'Inscrire le prix'), rouvrir]], a_facturer: [`${fin}, pas encore facturé`, `Il reste ${argent(x.montant)} à facturer, avant taxes.`, [geste('data-action="finir"', 'Créer la facture finale'), rouvrir]],
        a_envoyer: [`${fin}, facture à envoyer`, `La facture n° ${e(x.f?.numero)} de ${argentCents(x.montant || 0)} est prête.`, [voir('Vérifier et envoyer la facture'), rouvrir]], a_recevoir: [x.retard ? 'Paiement en retard' : 'En attente du paiement', `${argentCents(x.montant || 0)} à recevoir${x.nb > 1 ? `, sur ${x.nb} factures` : `, facture n° ${e(x.f?.numero)}`}.`, [voir('Voir la facture'), rouvrir]],
        retenue: ['Il reste la retenue', `${argent(x.montant)} avant taxes, à facturer quand le client la libère.`, [geste('data-action="facture"', 'Facturer la retenue')]], paye: ['Terminé et payé au complet', 'Il ne reste rien à faire.', []] }[x.etat];
    }
  })[c.statut]();
  const d = bureau && c.statut !== 'termine' ? depotDe(c) : null;
  const depot = d && d.montant > 0 ? `<div class="depot-suite"><span>${d.recu ? `✓ Dépôt de ${argentCents(d.montant)} reçu` : `Dépôt de ${argentCents(cent(d.montant - d.paye))} à recevoir`}${!d.recu && outils.etatDemande(c) ? `<small>${outils.etatDemande(c)}</small>` : ''}</span>${d.recu ? '' : `<div class="gestes">${geste('data-action="demander"', 'Demander le dépôt', false)}${geste('data-action="depot"', 'Dépôt reçu', false)}</div>`}</div>` : '';
  return `<section class="etape-suite" aria-label="Prochaine étape"><div><h3>${titre}</h3>${texte ? `<p>${texte}</p>` : ''}</div>${gestes.length ? `<div class="gestes">${gestes.join('')}</div>` : ''}${depot}</section>`;
}
// La barre : les vraies étapes du chantier, puis la facture et le paiement. « En pause » n'est qu'un arrêt pendant « En cours ».
function barreEtapes(c, b) {
  const etapes = ETAPES_CHANTIER.filter(([s]) => s !== 'en_pause'), ici = c.statut === 'en_pause' ? 'en_cours' : c.statut, rang = etapes.findIndex(([s]) => s === ici), x = !estEquipe() && c.statut === 'termine' ? etapeArgent(c, b).etat : '';
  const facture = ['a_recevoir', 'retenue', 'paye'].includes(x), paye = x === 'paye';
  return `<nav class="kx-pipe-barre" aria-label="Étapes du chantier">${etapes.map(([s, n], i) => `<button type="button" data-statut="${s}" class="${i <= rang ? 'faite' : ''}"${s === ici ? ' aria-current="step"' : ''}>${c.statut === 'en_pause' && s === 'en_cours' ? 'En pause' : n}</button>`).join('')}${estEquipe() ? '' : `<button type="button" data-onglet="factures" class="${facture ? 'faite' : ''}">Facturé</button><button type="button" data-onglet="factures" class="${paye ? 'faite' : ''}">Payé</button>`}</nav>`;
}

// ---------- Page d'un chantier ----------
const ONGLETS = () => [['suivi', 'Suivi'], ...(estEquipe() ? [] : [['coutant', 'Coûts et profit'], ['extras', 'Extras'], ['factures', 'Facturation']]), ['heures', 'Heures'], ['photos', 'Photos']];
function pageChantier(c) {
  const p = periode(c), info = (n, v) => (v ? `<div><dt>${n}</dt><dd>${v}</dd></div>` : ''), numero = tel(c.client?.telephone), b = estEquipe() ? null : bilan(c);
  const sur = presents(c.id), lie = c.soumission_id && soumissionDe(c.soumission_id), lead = (c.lead_id && leadDe(c.lead_id)) || (!estEquipe() && ficheDe(c.client));
  return `<div class="kx-pipe-entete">${boutonRetour('Chantiers')}<div><h2>${e(nomChantier(c))}</h2><p>Chantier n° ${e(c.numero)}${rangJour(c) && c.statut === 'en_cours' ? ` · ${rangJour(c)}` : ''}${sur.length ? ` · ${sur.length} sur place` : ''}</p></div>
      ${c.adresse ? `<a class="ui-btn ui-btn-outline" href="${lienItineraire(c)}" target="_blank" rel="noopener">${ico('boussole')} Itinéraire</a>` : ''}${lead && !estEquipe() ? `<button type="button" class="ui-btn ui-btn-outline" data-lien="lead" data-id="${e(lead.id)}">${ico('personne')} Fiche du client</button>` : ''}${estEquipe() ? '' : '<button type="button" data-action="modifier">Modifier</button>'}</div>
    ${barreEtapes(c, b)}${prochaineEtape(c, b)}
    ${c.statut === 'annule' ? '<p class="bandeau">Ce chantier est annulé.</p>' : ''}
    <div class="kx-pipe-deux"><aside>
      <section class="kx-pipe-bloc"><h3>Avancement<em>${Number(c.avancement) || 0} %</em></h3>${c.taches?.length ? `${barre(Number(c.avancement) || 0, `Avancement ${Number(c.avancement) || 0} %`)}<p class="aide">Elle avance quand les tâches sont cochées.</p>` : `<input type="range" style="--p:${Number(c.avancement) || 0}%" min="0" max="100" step="5" value="${Number(c.avancement) || 0}" data-avancement aria-label="Avancement du chantier en pourcentage">`}
        ${b ? `<dl>${info('Contrat et extras', argent(b.revenu))}${info('Marge prévue', `<span class="${b.marge.projetee < 0 ? 'mal' : ''}">${argent(b.marge.projetee)} · ${pourcent(b.pct)}</span>`)}</dl>` : ''}</section>
      <section class="kx-pipe-bloc"><h3>Équipes et dates${estEquipe() ? '' : '<button type="button" data-action="planifier">+ Planifier</button>'}</h3>${affectationsDe(c).map((a) => `<${estEquipe() ? 'div' : 'button type="button"'} class="doc-lien" data-affectation="${e(a.id)}"><b>${equipeDe(a.equipe_id) ? pastilleEquipe(equipeDe(a.equipe_id)) : 'Équipe à choisir'}</b><small>${dateCourte(a.debut)}${a.fin !== a.debut ? ` au ${dateCourte(a.fin)}` : ''}${a.heure_debut ? ` · ${heureTexte(a.heure_debut)}${a.heure_fin ? ` à ${heureTexte(a.heure_fin)}` : ''}` : ''} · ${joursDe(a).length} j${a.note ? ` · ${e(a.note)}` : ''}</small></${estEquipe() ? 'div' : 'button'}>`).join('') || '<p>Aucune équipe prévue.</p>'}${estEquipe() ? '' : stSansDate(c).map((q) => `<button type="button" class="doc-lien" data-planifier-st="${e(q.id)}"><b>${pastilleEquipe(q)}</b><small>Sous-traitant à planifier</small></button>`).join('')}${p && c.debut_reel ? `<p>Commencé le ${dateCourte(c.debut_reel)}${c.fin_reelle ? `, terminé le ${dateCourte(c.fin_reelle)}` : ''}</p>` : ''}</section>
      <section class="kx-pipe-bloc"><h3>Client</h3><dl>${info('Nom', e(c.client?.nom))}${info('Téléphone', numero && `<a href="tel:${e(numero)}">${e(c.client.telephone)}</a>`)}${info('Courriel', c.client?.courriel && `<a href="mailto:${e(c.client.courriel)}">${e(c.client.courriel)}</a>`)}${info('Adresse', e(c.adresse))}${info('Service', e((S.reglages.services || []).find((s) => s.cle === c.service)?.nom))}</dl>
        ${lie ? `<div class="kx-pipe-avenir">${lie ? `<button type="button" data-lien="soumission" data-id="${e(lie.id)}">Soumission n° ${e(lie.numero)}</button>` : ''}</div>` : ''}</section>
      ${!estEquipe() && c.statut === 'termine' ? `<section class="kx-pipe-bloc"><h3>Avis du client</h3><p>${c.avis_le ? `Demandé le ${dateCourte(ymd(new Date(c.avis_le)))}` : 'Un avis Google se demande dans les jours qui suivent la fin des travaux.'}</p><button type="button" data-action="avis">${c.avis_le ? 'Redemander' : 'Demander un avis'}</button></section>` : ''}
      ${estEquipe() ? '' : `<div class="kx-pipe-avenir">${c.statut === 'annule' ? '<button type="button" class="ui-btn ui-btn-outline" data-statut="a_planifier">Reprendre ce chantier</button>' : '<button type="button" class="ui-btn ui-btn-ghost" data-action="annuler">Annuler ce chantier</button>'}</div>`}
    </aside><div>${onglets(ONGLETS(), onglet, 'data-onglet')}<div class="pile onglet">${({ suivi: ongletSuivi, coutant: ongletCoutant, extras: ongletExtras, factures: ongletFactures, heures: ongletHeures, photos: ongletPhotos }[onglet] || ongletSuivi)(c, b)}</div></div></div>`;
}

function ongletSuivi(c) {
  const taches = c.taches || [], faites = taches.filter((t) => t.fait).length;
  return `<section class="kx-pipe-bloc"><h3>Tâches<em>${faites} sur ${taches.length}</em></h3><ul class="taches">${taches.map((t) => `<li class="${t.fait ? 'fait' : ''}"><label><input type="checkbox" data-tache="${e(t.id)}"${t.fait ? ' checked' : ''}><span>${e(t.texte)}${!t.fait && equipeDe(t.st_id) ? `<small>${e(equipeDe(t.st_id).nom)}</small>` : ''}${t.fait ? `<small>${e(t.par || '')}${t.le ? ` · ${dateCourte(ymd(new Date(t.le)))}` : ''}</small>` : ''}</span></label><button type="button" data-tache-retirer="${e(t.id)}" aria-label="Retirer la tâche ${e(t.texte)}">✕</button></li>`).join('') || '<li>Aucune tâche.</li>'}</ul>
      <form data-form="tache" class="ajout-ligne"><input name="texte" maxlength="200" placeholder="Ajouter une tâche" aria-label="Ajouter une tâche" required><button type="submit">Ajouter</button></form></section>
    <section class="kx-pipe-bloc"><h3>Journal du chantier</h3><form data-form="note"><label>Nouvelle note<textarea name="texte" rows="2" maxlength="2000" placeholder="Ce qui a été fait, ce qui bloque, ce qu’il manque…" required></textarea></label><button type="submit">Ajouter la note</button></form></section>
    <ol class="kx-pipe-fil">${[...(c.notes || [])].reverse().map((n) => `<li class="${n.type === 'etape' ? 'etape' : 'note'}"><div><b>${n.type === 'etape' ? e(n.texte) : e(n.par)}</b><small>${new Date(n.le).toLocaleString('fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${n.type === 'etape' ? ` · ${e(n.par)}` : ''}</small>${n.type === 'etape' ? '' : `<p>${e(n.texte)}</p>`}</div></li>`).join('') || '<li><div>Rien au journal pour le moment.</div></li>'}</ol>`;
}

// Prévu, réel et projeté : la même ligne montre où l'argent se perd
function ongletCoutant(c, b) {
  // Une note sous le poste seulement quand on s'attend à un autre montant que le prévu
  const ligne = (nom, prevu, reel, projete) => `<tr><td>${nom}${Math.abs(projete - prevu) >= 1 ? `<small class="${projete > prevu ? 'mal' : 'bien'}">Attendu à la fin : ${argent(projete)}</small>` : ''}</td><td>${argent(prevu)}</td><td>${argent(reel)}</td></tr>`;
  const depenses = [...dans('depenses', 'chantier_id', c.id)].sort((x, y) => y.le.localeCompare(x.le));
  return `<div class="kx-kpis">${kpi('Contrat et extras', argent(b.revenu), b.ajouts ? `dont ${argent(b.ajouts)} d’extras` : 'avant taxes', 'nuit')}${kpi('Coûts à ce jour', argent(b.couts.reel), `${argent(b.couts.prevu)} prévus au total`)}${kpi(c.statut === 'termine' ? 'Marge finale' : 'Marge prévue', `<span class="${b.marge.projetee < 0 ? 'mal' : ''}">${argent(b.marge.projetee)}</span>`, `${pourcent(b.pct)} · prévu ${pourcent(b.pctPrevu)}`)}${kpi('Profit après frais généraux', `<span class="${b.profit < 0 ? 'mal' : ''}">${argent(b.profit)}</span>`, b.fraisGeneraux ? `${argent(b.fraisGeneraux)} de frais généraux` : nombre(S.reglages.frais_generaux) ? 'Frais généraux non retirés : inscrivez votre objectif de ventes dans Réglages' : 'Frais généraux à inscrire dans Réglages')}</div>
    ${alertesHtml(b.alertes)}
    <section class="kx-pipe-bloc"><h3>Prévu et réel<button type="button" data-action="budget">${dans('budgets', 'chantier_id', c.id).length ? 'Modifier le budget' : 'Faire le budget'}</button></h3>
      <div class="table-tour"><table class="ui-table coutant"><thead><tr><th>Poste</th><th>Prévu</th><th>Dépensé</th></tr></thead><tbody>${CATEGORIES.filter(([k]) => b.prevu[k] || b.reel[k] || b.projete[k]).map(([k, n]) => ligne(n, b.prevu[k], b.reel[k], b.projete[k])).join('')}${b.commission ? ligne('Commission de vente', b.commission, b.commission, b.commission) : ''}</tbody><tfoot><tr><td>Total</td><td>${argent(b.couts.prevu)}</td><td>${argent(b.couts.reel)}</td></tr></tfoot></table></div>
      <dl class="bilan-cout"><div><dt>Prix de vente</dt><dd>${argent(b.revenu)}</dd></div><div><dt>Coûts attendus à la fin</dt><dd>− ${argent(b.couts.projete)}</dd></div><div class="marge"><dt>Votre marge</dt><dd class="${b.marge.projetee < 0 ? 'mal' : ''}">${argent(b.marge.projetee)}${b.revenu > 0 ? ` (${pourcent(b.pct)})` : ''}</dd></div></dl>
      <details class="detail-heures"><summary>Heures et marge par heure</summary><dl class="trois">${[['Heures prévues', heuresTexte(b.heuresPrevues)], ['Heures faites', heuresTexte(b.heuresReelles)], ['Heures à la fin', heuresTexte(b.heuresProjetees)], ['Marge par heure', b.margeHeure === null ? '—' : argent(b.margeHeure)]].map(([n, v]) => `<div><dt>${n}</dt><dd>${v}</dd></div>`).join('')}</dl></details></section>
    <section class="kx-pipe-bloc"><h3>Dépenses<button type="button" data-action="depense">+ Dépense</button></h3>${depenses.map((d) => `<button type="button" class="doc-lien rangee" data-depense="${e(d.id)}"><span><b>${e(d.fournisseur || CATEGORIES.find(([k]) => k === d.categorie)?.[1])}</b><small>${dateCourte(d.le)} · ${CATEGORIES.find(([k]) => k === d.categorie)?.[1] || ''}${d.note ? ` · ${e(d.note)}` : ''}${d.recu ? ' · reçu joint' : ''}</small></span><strong>${argentCents(d.montant)}</strong></button>`).join('') || '<p>Aucune dépense inscrite.</p>'}</section>`;
}

const ETATS_EXTRA = { propose: ['En attente du client', 'attention'], accepte: ['Accepté', 'bon'], refuse: ['Refusé', 'grave'] };
function ongletExtras(c) {
  const liste = dans('extras', 'chantier_id', c.id), attente = liste.filter((x) => x.statut === 'propose');
  return `<section class="kx-pipe-bloc"><h3>Extras et changements<button type="button" data-action="extra">+ Extra</button></h3><p>Un extra accepté s’ajoute au contrat, au budget et à la facturation. ${attente.length ? `<b class="mal">${attente.length} en attente : faites-le approuver avant de commencer.</b>` : ''}</p>
    ${liste.map((x) => `<div class="extra" ${zoneEnvoi('extra', x.id)}><button type="button" class="doc-lien rangee" data-extra="${e(x.id)}"><span><b>${e(x.titre)}</b><small><span class="etat ${ETATS_EXTRA[x.statut][1]}">${ETATS_EXTRA[x.statut][0]}</span>${x.accepte_par ? ` par ${e(x.accepte_par)}` : ''}${x.description ? ` ${e(x.description)}` : ''}${x.envoye_le ? `<br>${e(resumeSuivi('extra', x))}` : ''}</small></span><strong>${argent(x.montant)}</strong></button>${boiteQuestion(questionOuverte('extra', x.id))}${x.statut === 'propose' ? `<div class="kx-pipe-avenir"><button type="button" data-envoi="${x.envoye_le ? 'relance' : 'envoi'}">${x.envoye_le ? 'Relancer le client' : 'Envoyer pour approbation'}</button><button type="button" data-envoi="lien">Obtenir un lien</button></div>` : ''}</div>`).join('') || '<p>Aucun extra pour ce chantier.</p>'}</section>`;
}
function ongletFactures(c, b) {
  const a = argentDe(c, b), liste = dans('factures', 'chantier_id', c.id);
  return `<div class="kx-kpis">${kpi('Vendu', argent(b.revenu), 'avant taxes', 'nuit')}${kpi('Facturé', argent(a.facture), b.revenu ? `${pourcent((a.facture / b.revenu) * 100)} du contrat` : '')}${a.trop >= 1 ? kpi('Facturé en trop', `<span class="mal">${argent(a.trop)}</span>`, 'plus que le contrat et les extras acceptés') : kpi('Reste à facturer', argent(a.reste), a.retenue ? `+ ${argent(a.retenue)} de retenue à libérer` : '')}${kpi('Encaissé', argent(a.encaisse), 'taxes comprises')}</div>
    <section class="kx-pipe-bloc"><h3>Factures<button type="button" data-action="facture">+ Facture</button></h3>${barre(b.revenu ? (a.facture / b.revenu) * 100 : 0, 'Part du contrat facturée')}${liste.map((f) => outils.ligneFacture(f)).join('') || '<p>Aucune facture pour ce chantier.</p>'}</section>`;
}
function ongletHeures(c) {
  const liste = [...dans('heures', 'chantier_id', c.id)].sort((x, y) => y.debut.localeCompare(x.debut)), total = somme(liste, heuresDe), par = [...new Set(liste.map((h) => h.employe_id))].map((id) => [employeDe(id)?.nom || 'Employé retiré', somme(liste.filter((h) => h.employe_id === id), heuresDe)]).sort((x, y) => y[1] - x[1]);
  return `<section class="kx-pipe-bloc"><h3>Heures<em>${heuresTexte(total)}</em><button type="button" data-action="pointer">Pointer</button></h3>${par.length > 1 ? `<dl class="trois">${par.map(([nom, h]) => `<div><dt>${e(nom)}</dt><dd>${heuresTexte(h)}</dd></div>`).join('')}</dl>` : ''}${liste.slice(0, 60).map((h) => `<button type="button" class="doc-lien rangee" data-heure="${e(h.id)}"><span><b>${e(employeDe(h.employe_id)?.nom || 'Employé retiré')}</b><small>${dateCourte(ymd(new Date(h.debut)))} · ${new Date(h.debut).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' })}${h.fin ? ` à ${new Date(h.fin).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' })}` : ' · en cours'}</small></span><strong>${dureeTexte(heuresDe(h))}</strong></button>`).join('') || '<p>Aucune heure pointée.</p>'}${liste.length > 60 ? `<p>Les 60 plus récentes sur ${liste.length}.</p>` : ''}</section>`;
}

// ---------- Photos : dossier privé, liens temporaires ----------
const liens = new Map();
function ongletPhotos(c) {
  const liste = [...dans('photos', 'chantier_id', c.id)].sort((x, y) => y.le.localeCompare(x.le));
  return `<section class="kx-pipe-bloc"><h3>Photos<em>${liste.length}</em><button type="button" data-action="photo">+ Photo</button></h3><div class="photos">${liste.map((p) => `<button type="button" data-photo="${e(p.id)}"><img alt="${e(p.legende || 'Photo du chantier')}" data-chemin="${e(p.chemin)}"${liens.get(p.chemin) ? ` src="${e(liens.get(p.chemin))}"` : ''} loading="lazy"><small>${e(p.legende || dateCourte(ymd(new Date(p.le))))}</small></button>`).join('') || '<p>Aucune photo. Prenez-en avant, pendant et après les travaux.</p>'}</div></section>`;
}
async function chargerPhotos() {
  for (const img of zone.querySelectorAll('img[data-chemin]:not([src])')) {
    const chemin = img.dataset.chemin;
    try { liens.set(chemin, image(await fichiers.lien(chemin))); img.src = liens.get(chemin); setTimeout(() => liens.delete(chemin), 50 * 60000); } catch (x) { console.warn(x); img.alt = 'Photo introuvable'; }
  }
}
export function ajouterPhoto(c) {
  formulaire({ titre: 'Ajouter une photo', bouton: 'Ajouter', champs: [{ type: 'photo', nom: 'photo', titre: 'Photo', requis: true }, { type: 'pastilles', nom: 'moment', titre: 'Moment', valeur: 'Pendant', options: [['Avant', 'Avant'], ['Pendant', 'Pendant'], ['Après', 'Après']] }, { nom: 'legende', titre: 'Légende (facultative)' }],
    envoyer: async (v) => {
      let blob;
      try { blob = await reduirePhoto(v.photo); } catch { dire('Cette image ne peut pas être lue.', 'error'); return false; }
      const chemin = await fichiers.envoyer(`chantiers/${c.id}`, blob);
      await garder('photos', { chantier_id: c.id, chemin, legende: [v.moment, v.legende].filter(Boolean).join(' · '), par: S.profil.nom, le: new Date().toISOString() });
      dessiner(); dire('Photo ajoutée.');
    } });
}
function voirPhoto(p) {
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete(p.legende || 'Photo')}<img class="photo-grande" src="${e(liens.get(p.chemin) || '')}" alt="${e(p.legende || 'Photo du chantier')}"><p>${e(p.par || '')} · ${new Date(p.le).toLocaleString('fr-CA', { dateStyle: 'long', timeStyle: 'short' })}</p>${!estEquipe() || p.par === S.profil.nom ? '<button type="button" class="retirer">Supprimer cette photo</button>' : ''}</div>`, 'grande');
  const b = f.querySelector('.retirer');
  if (b) b.onclick = async () => { if (await confirmer('Supprimer cette photo ?', 'Elle sera supprimée pour de bon.')) essayer(async () => { await retirer('photos', p.id); if (!S.photos.some((x) => x.id !== p.id && x.chemin === p.chemin)) await fichiers.retirer(p.chemin).catch((x) => console.warn(x)); f.close(); dessiner(); }, 'Rien n’a été supprimé.'); };
}

// ---------- Créer et modifier ----------
const optionsEquipes = () => [...equipesMaison().map((q) => [q.id, q.nom]), ...sousTraitants().map((q) => [q.id, `${q.nom} (sous-traitant)`])];
const optionsServices = () => (S.reglages.services || []).map((s) => [s.cle, s.nom]);
export const optionsChantiers = (garde) => S.chantiers.filter((c) => !['annule', 'termine'].includes(c.statut) || c.id === garde).sort((a, b) => nomChantier(a).localeCompare(nomChantier(b), 'fr')).map((c) => [c.id, `${nomChantier(c)} · n° ${c.numero}`]);

const budgetVide = () => ({ heures_auto: true, main_oeuvre_auto: true, contrat: 0, heures: 0, main_oeuvre: 0, materiaux: 0, sous_traitance: 0, equipement: 0, permis: 0, autre: 0, commission: nombre(S.reglages.commission), retenue: nombre(S.reglages.retenue) });
// ---------- La marge pendant qu'on choisit l'équipe ----------
const BOITE = { html: '<p class="cout-reel" data-marge aria-live="polite"></p>' };
const horaire = (v) => ({ equipe_id: v.equipe_id || null, debut: v.debut, fin: ouvrable(v.debut, Math.max(1, Math.round(Number(v.jours) || 1)) - 1, Boolean(v.fin_semaine)), heure_debut: v.heure_debut || '', heure_fin: v.heure_fin || '', fin_semaine: Boolean(v.fin_semaine) });
export function phraseMarge({ chantier, budget: b0, affectations, pris = [] }) {
  const occupe = pris.length ? `<span class="mal">Équipe déjà prise à ces dates : ${e(nomsPris(pris))}.</span><br>` : '';
  if (!chantier) return occupe;
  const budget = budgetPour(chantier, b0);
  const p = mainPrevue(budget, affectations), b = rentabilite({ chantier, budget: { ...budget, heures: p.heures, main_oeuvre: p.main_oeuvre }, extras: chantier.id ? dans('extras', 'chantier_id', chantier.id) : [], heures: chantier.id ? dans('heures', 'chantier_id', chantier.id) : [], depenses: chantier.id ? dans('depenses', 'chantier_id', chantier.id) : [], taux: S.taux, frais: 0 });
  const main = budget.main_oeuvre_auto === false ? `Main-d’œuvre inscrite à la main : ${argent(p.main_oeuvre)}.` : !p.heures ? (affectations.length && affectations.every((a) => equipeDe(a.equipe_id)?.sous_traitant) ? 'Le prix d’un sous-traitant se compte dans « Sous-traitance », pas dans la main-d’œuvre.' : 'Choisissez une équipe pour calculer la main-d’œuvre.') : !p.taux ? 'Aucun taux horaire connu : la main-d’œuvre n’est pas comptée.' : `Main-d’œuvre : ${heuresTexte(p.heures)} × ${argentCents(p.taux)}${p.moyenne ? ' (moyenne du personnel)' : ''} = ${argent(p.main_oeuvre)}.`;
  const sansCout = b.revenu && p.main_oeuvre && !['materiaux', 'sous_traitance'].some((k) => b.prevu[k] || b.reel[k]);
  const alerte = [p.manque.length && `Sans taux horaire : ${p.manque.join(', ')}. Le coût de l’équipe est estimé sans ${p.manque.length > 1 ? 'eux' : 'cette personne'}.`, p.vides.length && 'Cette équipe n’a aucun membre.'].filter(Boolean).join(' ');
  return `${occupe}${e(main)}${b.revenu && p.main_oeuvre ? ` <b class="${b.marge.projetee < 0 ? 'mal' : ''}">${sansCout ? 'Reste avant les matériaux' : 'Marge prévue'} : ${argent(b.marge.projetee)} · ${pourcent(b.pct)}</b>` : ''}${alerte ? `<br><span class="mal">${e(alerte)}</span>` : ''}`;
}
function suivreJours(f, heures) {
  const jours = f.elements.jours, equipe = f.elements.equipe_id || f.elements.equipe;
  let touche = false;
  if (!jours || !equipe || !heures) return;
  jours.addEventListener('input', () => { touche = true; });
  equipe.addEventListener('change', () => { if (!touche) jours.value = dureeSuggeree(heures, equipe.value); });
}
// Les autres travaux déjà prévus pour cette équipe, aux mêmes dates
const dejaPris = (x) => S.affectations.filter((y) => enConflit(x, y));
const nomsPris = (l) => [...new Set(l.map((x) => (x.chantier_id ? nomChantier(chantierDe(x.chantier_id)) : x.note || 'autre chose')))].join(', ');
// La première date où l'équipe a assez de jours libres de suite, dans l'année qui vient
function premierLibre(v) {
  for (let k = 0, d = ouvrable(ymd(), 1, false); k < 260; k += 1, d = ouvrable(d, 1, false)) if (!dejaPris(horaire({ ...v, debut: d })).length) return d;
  return null;
}
function suivreDate(f, equipe) {
  let touche = false, moi = false;
  const proposer = () => {
    const v = Object.fromEntries(new FormData(f));
    if (touche || !v.equipe_id) return;
    const libre = premierLibre(v);
    if (libre && libre !== v.debut) { moi = true; poserChoix(f.elements.debut, libre); f.elements.debut.dispatchEvent(new Event('change', { bubbles: true })); moi = false; }
  };
  f.elements.debut.addEventListener('change', () => { if (!moi) touche = true; });
  for (const n of ['equipe_id', 'jours']) f.elements[n].addEventListener('change', proposer);
  if (equipe) proposer();
}
function suivreMarge(f, lire) {
  const boite = f.querySelector('[data-marge]'), maj = () => { try { boite.innerHTML = phraseMarge(lire()); } catch (x) { console.warn(x); boite.textContent = ''; } };
  f.addEventListener('input', maj); f.addEventListener('change', maj); maj();
}
export function nouveauChantier(depart = {}) {
  const c = depart.client || {};
  formulaire({ titre: 'Nouveau chantier', bouton: 'Créer le chantier', aide: depart.soumission_id ? 'Rempli à partir de la soumission vendue. Le budget et les tâches suivent.' : '',
    champs: [{ nom: 'nom', titre: 'Nom du chantier', valeur: depart.nom || '', requis: true, exemple: 'Toiture, famille Exemple' }, [{ nom: 'client', titre: 'Client', valeur: c.nom }, { nom: 'telephone', titre: 'Téléphone', type: 'tel', valeur: c.telephone }], { nom: 'courriel', titre: 'Courriel', type: 'email', valeur: c.courriel },
      { type: 'adresse', nom: 'adresse', valeur: { adresse: c.adresse, lat: c.lat, lng: c.lng } }, [optionsServices().length && { type: 'liste', nom: 'service', titre: 'Service', options: optionsServices(), vide: true, valeur: depart.service }, { type: 'nombre', nom: 'contrat', titre: 'Contrat avant taxes ($)', valeur: depart.budget?.contrat || '' }],
      [optionsEquipes().length && { type: 'liste', nom: 'equipe', titre: 'Équipe', options: optionsEquipes(), vide: 'À choisir plus tard' }, { type: 'date', nom: 'debut', titre: 'Début', valeur: depart.debut || '', vide: true }, { type: 'nombre', nom: 'jours', titre: 'Jours de travail', min: 1, pas: 1, valeur: dureeSuggeree(depart.budget?.heures) }], BOITE],
    pret: (f) => suivreMarge(f, () => { const v = Object.fromEntries(new FormData(f)); return { chantier: { statut: 'a_planifier' }, budget: { ...budgetVide(), ...depart.budget, contrat: nombre(v.contrat) }, affectations: v.equipe ? [horaire({ ...v, equipe_id: v.equipe, debut: v.debut || ymd() })] : [] }; }),
    envoyer: async (v) => {
      if (!joignable(v)) { dire('Il faut l’adresse des travaux et un cellulaire ou un courriel.', 'error'); return false; }
      const cree = await creerNumerote('chantiers', { nom: v.nom, client: { nom: v.client, telephone: v.telephone, courriel: v.courriel }, adresse: v.adresse, lat: v.lat, lng: v.lng, service: v.service || '', statut: v.debut ? 'planifie' : 'a_planifier', lead_id: depart.lead_id || null, soumission_id: depart.soumission_id || null, taches: depart.taches || [], notes: [], avancement: 0 }, 2000);
      await garder('budgets', { ...budgetVide(), ...depart.budget, contrat: nombre(v.contrat), chantier_id: cree.id });
      if (v.debut) await garder('affectations', { chantier_id: cree.id, equipe_id: v.equipe || null, debut: v.debut, fin: ouvrable(v.debut, Math.max(1, Math.round(v.jours || 1)) - 1, false), heure_debut: '', heure_fin: '', fin_semaine: false, note: '' });
      await suivreEquipes(chantierDe(cree.id));
      dire('Chantier créé.');
      outils.ouvrirChantier(cree.id);
    } });
}
const personnes = () => { const n = equipesMaison().length; return Math.max(1, n ? Math.round(S.employes.filter((x) => x.actif !== false && x.equipe_id).length / n) : 2); };
export const dureeSuggeree = (heures, equipe) => Math.max(1, Math.ceil(nombre(heures) / (8 * (equipe ? Math.max(1, membresDe(equipe).length) : personnes()))));

// Une vente devient tout de suite un chantier « À planifier », puis l'équipe et les dates se choisissent
const creerPuisPlanifier = async (depart) => allerPlanifier(await creer(depart), depart.debut, depart);
async function creer(depart) {
  const c = await creerNumerote('chantiers', { nom: depart.nom, client: { nom: depart.client?.nom || '', telephone: depart.client?.telephone || '', courriel: depart.client?.courriel || '' }, adresse: depart.client?.adresse || '', lat: depart.client?.lat ?? null, lng: depart.client?.lng ?? null, service: depart.service || '', statut: 'a_planifier', lead_id: depart.lead_id || null, soumission_id: depart.soumission_id || null, taches: depart.taches || [], notes: [], avancement: 0 }, 2000);
  // Équipe et jours déjà choisis dans la soumission : les heures suivront l'horaire. Sinon, celles des lignes tiennent.
  await garder('budgets', { ...budgetVide(), ...depart.budget, heures_auto: (Boolean(depart.jours) && !depart.exactes) || !nombre(depart.budget?.heures), chantier_id: c.id });
  return c;
}
async function allerPlanifier(c, debut, { equipe_id, jours } = {}) {
  await outils.ouvrirChantier(c.id);
  if (affectationsDe(c).length || c.statut !== 'a_planifier') return;
  if (optionsEquipes().length) return planifier(c.id, null, { ...(debut ? { debut } : {}), equipe_id, jours });
  dire('Chantier créé. Ajoutez une équipe dans « Équipe » pour le planifier.');
}
// Deux touches rapprochées, ou la vente confirmée et le bouton en même temps : une seule création à la fois par soumission ou par lead
const creations = new Map();
const uneFois = (cle, faire) => { if (!creations.has(cle)) creations.set(cle, faire().finally(() => creations.delete(cle))); return creations.get(cle); };
const obtenir = (s) => uneFois(`soumission:${s.id}`, () => creerDepuis(s));
// Pas de chantier sans adresse ni moyen de joindre le client : on les demande, puis on continue
const joignable = (c) => Boolean(String(c.adresse || '').trim() && (tel(c.telephone) || String(c.courriel || '').trim()));
const completer_ = (client, lead) => ({ ...client, ...Object.fromEntries(['telephone', 'courriel', 'adresse'].filter((k) => !client?.[k] && lead?.[k]).map((k) => [k, lead[k]])) });
function demanderClient(client, lead_id, suite) {
  return formulaire({ titre: 'Avant de créer le chantier', bouton: 'Enregistrer et continuer', aide: 'Il faut l’adresse des travaux et un cellulaire ou un courriel.',
    champs: [{ type: 'adresse', nom: 'adresse', valeur: client }, { nom: 'telephone', titre: 'Cellulaire', type: 'tel', valeur: client.telephone }, { nom: 'courriel', titre: 'Courriel', type: 'email', valeur: client.courriel }],
    envoyer: async (v) => {
      const neuf = { ...client, adresse: String(v.adresse || '').trim(), telephone: String(v.telephone || '').trim(), courriel: String(v.courriel || '').trim(), lat: v.lat ?? null, lng: v.lng ?? null };
      if (!joignable(neuf)) { dire('Inscrivez l’adresse et un cellulaire ou un courriel.', 'error'); return false; }
      if (lead_id) await outils.coordonnerLead(lead_id, { adresse: neuf.adresse, telephone: neuf.telephone, courriel: neuf.courriel, lat: neuf.lat, lng: neuf.lng });
      setTimeout(() => essayer(() => suite(neuf)));
    } });
}
export async function chantierDepuisSoumission(s) {
  await relire('chantiers', 'leads');
  const lead = s.lead_id && leadDe(s.lead_id), client = completer_(s.client || {}, lead), complete = { ...s, client };
  if (!S.chantiers.some((c) => c.soumission_id === s.id) && !joignable(client)) return demanderClient(client, lead?.id, (neuf) => chantierDepuisSoumission({ ...s, client: neuf }));
  const { c, depart } = await obtenir(complete);
  return allerPlanifier(c, depart?.debut, depart);
}
// Pour le dépôt : le chantier existe, « À planifier », sans changer de page
// Le dépôt crée aussi le chantier : mêmes renseignements exigés, et fermer la fenêtre n'en crée aucun
export async function assurerChantier(s) {
  await relire('chantiers', 'leads');
  const lead = s.lead_id && leadDe(s.lead_id), client = completer_(s.client || {}, lead);
  if (S.chantiers.some((c) => c.soumission_id === s.id) || joignable(client)) return (await obtenir({ ...s, client })).c;
  const neuf = await new Promise((resolve) => demanderClient(client, lead?.id, resolve).addEventListener('close', () => setTimeout(() => resolve(null), 100)));
  if (!neuf) throw Object.assign(new Error('Aucun chantier créé : il faut l’adresse et un cellulaire ou un courriel.'), { code: 'P0001' });
  return (await obtenir({ ...s, client: neuf })).c;
}
async function creerDepuis(s) {
  await relire('chantiers', 'budgets');
  const deja = S.chantiers.find((c) => c.soumission_id === s.id);
  if (deja) return { c: deja };
  const retenues = lignesRetenues(s), c = coutantPrevu(s, retenues, S.employes, S.taux), equipe_id = equipesMaison().some((q) => q.id === s.equipe_id) ? s.equipe_id : undefined, lead = s.lead_id && leadDe(s.lead_id);
  const depart = { equipe_id, jours: equipe_id && c.compte ? Math.ceil(c.compte.jours) : undefined, exactes: Boolean(c.compte && !Number.isInteger(c.compte.jours)), // 2,5 jours vendus restent 2,5 jours de salaire, même sur 3 journées au calendrier
    soumission_id: s.id, lead_id: s.lead_id || null, client: { ...(lead ? { lat: lead.adresse === s.client?.adresse ? lead.lat : null, lng: lead.adresse === s.client?.adresse ? lead.lng : null } : {}), ...s.client }, nom: s.client?.nom || `Soumission ${s.numero}`, service: lead?.services_vendus?.[0] || lead?.services?.[0], debut: s.debut_prevu >= ymd() ? s.debut_prevu : '',
    taches: retenues.map((l) => ({ id: crypto.randomUUID(), texte: l.nom, fait: false, ...(parSt(l) && l.st_id ? { st_id: l.st_id } : {}) })), budget: { contrat: totauxSoumission(s).net, heures: cent(c.heures), main_oeuvre: c.main_oeuvre, materiaux: c.materiaux, sous_traitance: c.sous_traitance } };
  return { c: await creer(depart), depart };
}
export const chantierDuLead = (id) => S.chantiers.filter((c) => c.lead_id === id && c.statut !== 'annule').sort((a, b) => b.numero - a.numero)[0];
// Un lead gagné : par sa soumission s'il y en a une, sinon avec les renseignements de sa fiche
export async function planifierLead(id, sansSoumission = false) {
  if (!avecProduction()) return;
  await relire('chantiers', 'budgets', 'soumissions', 'leads');
  const lead = leadDe(id), deja = chantierDuLead(id);
  if (!lead) return;
  if (deja) return allerPlanifier(deja);
  const s = !sansSoumission && S.soumissions.filter((x) => x.lead_id === id && x.statut !== 'refusee' && (x.lignes || []).length).sort((a, b) => ['acceptee', 'vendue'].includes(b.statut) - ['acceptee', 'vendue'].includes(a.statut) || b.numero - a.numero)[0];
  if (s) return ['acceptee', 'vendue'].includes(s.statut) ? chantierDepuisSoumission(s) : outils.vendreSoumission(s.id, () => planifierLead(id, true));
  const creerLead = (client) => uneFois(`lead:${id}`, () => creerPuisPlanifier({ lead_id: id, nom: lead.entreprise, client: { nom: lead.entreprise, telephone: lead.telephone, courriel: lead.courriel, adresse: lead.adresse, lat: lead.lat, lng: lead.lng }, service: lead.services_vendus?.[0] || lead.services?.[0], budget: { contrat: nombre(lead.valeur) }, ...(client ? { client: { nom: lead.entreprise, ...client } } : {}) }));
  const actuel = { telephone: lead.telephone, courriel: lead.courriel, adresse: lead.adresse, lat: lead.lat, lng: lead.lng };
  if (!joignable(actuel)) return demanderClient(actuel, id, creerLead);
  await creerLead();
}
function modifier(c) {
  formulaire({ titre: 'Modifier le chantier', champs: [{ nom: 'nom', titre: 'Nom du chantier', valeur: c.nom, requis: true }, [{ nom: 'client', titre: 'Client', valeur: c.client?.nom }, { nom: 'telephone', titre: 'Téléphone', type: 'tel', valeur: c.client?.telephone }], { nom: 'courriel', titre: 'Courriel', type: 'email', valeur: c.client?.courriel }, { type: 'adresse', nom: 'adresse', valeur: c }, optionsServices().length && { type: 'liste', nom: 'service', titre: 'Service', options: optionsServices(), vide: true, valeur: c.service }],
    envoyer: async (v) => { await modifierChantier(c.id, () => ({ nom: v.nom, client: { nom: v.client, telephone: v.telephone, courriel: v.courriel }, adresse: v.adresse, lat: v.lat, lng: v.lng, service: v.service || '' })); dessiner(); dire('Chantier modifié.'); } });
}
function budget(c) {
  const b = dans('budgets', 'chantier_id', c.id)[0] || budgetVide();
  // Sans horaire, on choisit l'équipe et les jours ici ; avec un horaire, c'est lui qui compte
  const libre = !affectationsDe(c).length && equipesMaison().length, sm = soumissionDe(c.soumission_id) || {};
  const equipe = libre ? [[{ type: 'liste', nom: 'equipe_id', titre: 'Équipe', options: equipesMaison().map((q) => [q.id, q.nom]), vide: 'À choisir', valeur: b.equipe_id || sm.equipe_id || '' }, { type: 'nombre', nom: 'jours', titre: 'Jours de travail', valeur: nombre(b.jours) || nombre(sm.jours) || 1 }]] : [];
  formulaire({ titre: 'Budget du chantier', aide: 'Laissez les heures vides pour les calculer selon l’horaire, et la main-d’œuvre vide pour suivre le salaire de l’équipe choisie.',
    champs: [{ type: 'nombre', nom: 'contrat', titre: 'Contrat avant taxes ($)', valeur: b.contrat }, ...equipe, [{ type: 'nombre', nom: 'heures', titre: 'Heures prévues', valeur: b.heures_auto === false ? b.heures || '' : '' }, { type: 'nombre', nom: 'main_oeuvre', titre: 'Main-d’œuvre ($)', valeur: b.main_oeuvre_auto === false ? b.main_oeuvre : '' }], BOITE, [{ type: 'nombre', nom: 'st_taux', titre: 'Sous-traitant à l’heure ($/h)', valeur: nombre(b.st_taux) || '' }, { type: 'nombre', nom: 'st_heures', titre: 'Ses heures', valeur: nombre(b.st_heures) || '' }], { html: '<p class="aide">Payé au projet ? Laissez ces deux cases vides et écrivez le montant dans « Sous-traitance ».</p>' }, [{ type: 'nombre', nom: 'materiaux', titre: 'Matériaux ($)', valeur: b.materiaux || '' }, { type: 'nombre', nom: 'sous_traitance', titre: 'Sous-traitance ($)', valeur: b.sous_traitance || '' }], [{ type: 'nombre', nom: 'equipement', titre: 'Équipement ($)', valeur: b.equipement || '' }, { type: 'nombre', nom: 'permis', titre: 'Permis et disposition ($)', valeur: b.permis || '' }], [{ type: 'nombre', nom: 'autre', titre: 'Autres ($)', valeur: b.autre || '' }, { type: 'nombre', nom: 'commission', titre: 'Commission de vente (%)', max: 100, valeur: b.commission || '' }], { type: 'nombre', nom: 'retenue', titre: 'Retenue sur les factures (%)', max: 100, valeur: b.retenue || '', aide: 'Seulement si le contrat en prévoit une.' }],
    envoyer: async (v) => {
      const champs = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, nombre(x)]));
      champs.st_taux = nombre(v.st_taux); champs.st_heures = nombre(v.st_heures);
      if (champs.st_taux && champs.st_heures) champs.sous_traitance = cent(champs.st_taux * champs.st_heures);
      if (libre) Object.assign(champs, { equipe_id: v.equipe_id || null, jours: nombre(v.jours) });
      if (v.main_oeuvre === null) champs.main_oeuvre = 0;
      if (v.heures === null) champs.heures = nombre(b.heures_auto === false ? 0 : b.heures);
      Object.assign(champs, { heures_auto: v.heures === null, main_oeuvre_auto: v.main_oeuvre === null });
      Object.assign(champs, (({ heures, main_oeuvre }) => ({ heures, main_oeuvre }))(mainPrevue(champs, affectationsDe(c))));
      await garder('budgets', { ...(b.id ? { id: b.id } : { chantier_id: c.id }), ...champs });
      await suivreEquipes(c);
      dessiner(); dire('Budget enregistré.');
    }, pret: (f) => { // Choisir une équipe remplace les montants inscrits à la main ; changer les heures ou les jours recalcule la main-d'œuvre
      f.addEventListener('input', (ev) => { if (['heures', 'jours'].includes(ev.target.name)) f.elements.main_oeuvre.value = ''; });
      f.addEventListener('input', (ev) => { if (!['st_taux', 'st_heures'].includes(ev.target.name)) return; const h = nombre(f.elements.st_taux.value) * nombre(f.elements.st_heures.value); if (h) f.elements.sous_traitance.value = cent(h); });
      f.addEventListener('change', (ev) => { if (ev.target.name === 'equipe_id' && ev.target.value) f.elements.heures.value = f.elements.main_oeuvre.value = ''; });
      suivreMarge(f, () => { const v = Object.fromEntries(new FormData(f)); return { chantier: c, budget: { ...v, heures: v.heures || (b.heures_auto === false ? 0 : b.heures), heures_auto: v.heures === '', main_oeuvre_auto: v.main_oeuvre === '' }, affectations: affectationsDe(c) }; }); } });
}
export function nouvelleDepense(chantier = ouvert, d = null) {
  const c = d || { chantier_id: chantier || '', categorie: 'materiaux', le: ymd() };
  if (!optionsChantiers(c.chantier_id).length) return dire('Créez d’abord un chantier.', 'error');
  formulaire({ titre: d ? 'Dépense' : 'Nouvelle dépense', champs: [{ type: 'liste', nom: 'chantier_id', titre: 'Chantier', options: optionsChantiers(c.chantier_id), valeur: c.chantier_id, requis: true }, { type: 'pastilles', nom: 'categorie', titre: 'Poste', valeur: c.categorie, options: CATEGORIES.slice(1) }, [{ type: 'nombre', nom: 'montant', titre: 'Montant ($)', valeur: c.montant ?? '', requis: true, pas: '0.01', aide: 'Avant taxes, ou cochez la case plus bas.' }, { nom: 'fournisseur', titre: 'Fournisseur', valeur: c.fournisseur }], { type: 'case', nom: 'taxes', titre: 'Ce montant comprend la TPS et la TVQ : les retirer', valeur: false }, { type: 'date', nom: 'le', titre: 'Date', valeur: c.le }, { nom: 'note', titre: 'Note', valeur: c.note }, { type: 'photo', nom: 'photo', titre: c.recu ? 'Remplacer le reçu' : 'Photo du reçu (facultative)' }],
    envoyer: async ({ photo, taxes, ...v }) => {
      const recu = photo ? await fichiers.envoyer(`recus/${v.chantier_id}`, await reduirePhoto(photo, 1400)) : c.recu || null;
      await garder('depenses', { ...(d ? { id: d.id } : { par: S.profil.courriel }), ...v, montant: taxes ? netDe(nombre(v.montant)) : nombre(v.montant), recu });
      outils.rafraichir(); dire(taxes ? `Dépense enregistrée : ${argentCents(netDe(nombre(v.montant)))} avant taxes.` : 'Dépense enregistrée.');
    },
    retirer: d && (async () => { await retirer('depenses', d.id); dessiner(); dire('Dépense supprimée.'); }),
    pret: (form) => { if (c.recu) { const lien = document.createElement('a'); Object.assign(lien, { textContent: 'Voir le reçu', target: '_blank', rel: 'noopener', className: 'appeler' }); fichiers.lien(c.recu).then((u) => { lien.href = u; }, () => { lien.textContent = 'Reçu introuvable'; }); form.querySelector('.photo').before(lien); } } });
}
function extra(c, x = null) {
  // Accepté en ligne : le document signé se consulte, il ne se modifie plus
  if (x?.signature) return fenetre(`<div class="kx-pipe-fiche">${enTete('Extra accepté')}${extraHtml(x, S.compagnie, { chantier: c, client: c.client, preuve: true, soumission: soumissionDe(c.soumission_id) || null, autres: S.extras.filter((y) => y.chantier_id === c.id && y.statut === 'accepte' && y.id !== x.id) })}</div>`, 'grande');
  const v0 = x || { statut: 'propose' }, moyen = mainPrevue({}, affectationsDe(c)).taux;
  formulaire({ titre: x ? 'Extra' : 'Nouvel extra', aide: x?.envoye_le && x.statut === 'propose' ? 'Déjà envoyé : le client verra la nouvelle version en ouvrant son lien.' : '', champs: [{ nom: 'titre', titre: 'Travail ajouté ou changé', valeur: v0.titre, requis: true }, { type: 'texte', nom: 'description', titre: 'Détails', lignes: 2, valeur: v0.description }, { type: 'nombre', nom: 'montant', titre: 'Prix au client avant taxes ($)', valeur: v0.montant ?? '', requis: true }, [{ type: 'nombre', nom: 'heures', titre: 'Heures prévues', valeur: v0.heures || '' }, { type: 'nombre', nom: 'materiaux', titre: 'Matériaux ($)', valeur: v0.materiaux || '' }], { type: 'pastilles', nom: 'statut', titre: 'Réponse du client', valeur: v0.statut, options: Object.entries(ETATS_EXTRA).map(([k, [n]]) => [k, n]) }, { nom: 'accepte_par', titre: 'Accepté par (nom et moyen)', valeur: v0.accepte_par, exemple: 'Julie, par courriel le 12 mai' }],
    envoyer: async (v) => {
      if (v.statut === 'accepte' && !v.accepte_par) { dire('Inscrivez qui a accepté l’extra, et comment.', 'error'); return false; }
      const recu = await garder('extras', { ...(x ? { id: x.id } : { chantier_id: c.id }), ...v, montant: nombre(v.montant), heures: nombre(v.heures), materiaux: nombre(v.materiaux), main_oeuvre: cent(nombre(v.heures) * moyen) });
      if (recu.statut !== x?.statut) await modifierChantier(c.id, (y) => ({ notes: trace(y, `Extra « ${recu.titre} » : ${ETATS_EXTRA[recu.statut][0].toLowerCase()}`, { type: 'etape' }) }));
      dessiner(); dire('Extra enregistré.');
    },
    retirer: x && (async () => { await retirer('extras', x.id); dessiner(); }) });
}

// ---------- Planifier : aussi appelé par le calendrier ----------
// Tant que les travaux ne sont pas commencés, une équipe mise à l'horaire remplace les heures vendues
const suivreHoraire = (c, equipe, b) => (equipe && !equipeDe(equipe)?.sous_traitant && ['a_planifier', 'planifie'].includes(c?.statut) ? { ...b, heures_auto: true } : b);
export function planifier(chantier, a = null, depart = {}) {
  const c = chantier && chantierDe(chantier), b = c && dans('budgets', 'chantier_id', c.id)[0], debut = a?.debut || depart.debut || ouvrable(ymd(), 1, false), equipe = a ? a.equipe_id : depart.equipe_id || equipesDe(c || {}).find((q) => !q.sous_traitant)?.id;
  if (!S.equipes.length) return dire('Créez d’abord une équipe dans « Équipe ».', 'error');
  formulaire({ titre: a ? 'Modifier l’horaire' : c ? `Planifier : ${nomChantier(c)}` : 'Ajouter à l’horaire',
    champs: [!c && { type: 'liste', nom: 'chantier_id', titre: 'Chantier', options: optionsChantiers(a?.chantier_id), vide: 'Autre : congé, formation, visite…', valeur: a?.chantier_id || '' }, { type: 'liste', nom: 'equipe_id', titre: 'Équipe', options: optionsEquipes(), vide: 'À choisir plus tard', valeur: equipe || '' },
      [{ type: 'date', nom: 'debut', titre: 'Début', valeur: debut }, { type: 'nombre', nom: 'jours', titre: 'Jours de travail', min: 1, max: 260, pas: 1, valeur: a ? joursDe(a).length || 1 : depart.jours || dureeSuggeree(b?.heures, equipe), requis: true }], [{ type: 'heure', nom: 'heure_debut', titre: 'De', valeur: a?.heure_debut || '', vide: true }, { type: 'heure', nom: 'heure_fin', titre: 'À', valeur: a?.heure_fin || '', vide: true }], { type: 'case', nom: 'fin_semaine', titre: 'L’équipe travaille aussi la fin de semaine et les jours de congé', valeur: a?.fin_semaine }, { nom: 'note', titre: 'Note', valeur: a?.note, exemple: 'Livraison à 8 h, clé sous le tapis…' }, BOITE],
    pret: (f) => { if (!a && b?.heures_auto === false) suivreJours(f, nombre(b.heures)); if (!a && !depart.debut) suivreDate(f, equipe); suivreMarge(f, () => { const v = Object.fromEntries(new FormData(f)), lie = c || chantierDe(v.chantier_id); return { chantier: lie, pris: v.equipe_id && v.debut ? dejaPris({ id: a?.id, ...horaire(v) }) : [], budget: suivreHoraire(lie, v.equipe_id && v.debut, (lie && dans('budgets', 'chantier_id', lie.id)[0]) || budgetVide()), affectations: [...(lie ? affectationsDe(lie).filter((x) => x.id !== a?.id) : []), ...(v.equipe_id && v.debut ? [horaire(v)] : [])] }; }); },
    envoyer: async (v) => {
      if (v.heure_debut && v.heure_fin && v.heure_fin <= v.heure_debut) { dire('L’heure de fin doit suivre l’heure de début.', 'error'); return false; }
      const ligne = { chantier_id: c ? c.id : v.chantier_id || null, equipe_id: v.equipe_id || null, debut: v.debut, fin: ouvrable(v.debut, Math.max(1, Math.round(v.jours)) - 1, v.fin_semaine), heure_debut: v.heure_debut, heure_fin: v.heure_fin, fin_semaine: v.fin_semaine, note: v.note };
      const pris = dejaPris({ id: a?.id, ...ligne });
      if (pris.length && !(await confirmer('Cette équipe est déjà prise', `${equipeDe(ligne.equipe_id).nom} est déjà prévue sur ${nomsPris(pris)} pendant ces dates.`, 'Planifier quand même'))) return false;
      await garder('affectations', { ...(a ? { id: a.id } : {}), ...ligne });
      const lie = chantierDe(ligne.chantier_id);
      const vendu = lie && dans('budgets', 'chantier_id', lie.id)[0];
      if (vendu && vendu.heures_auto === false && suivreHoraire(lie, ligne.equipe_id, vendu).heures_auto) await garder('budgets', { id: vendu.id, heures_auto: true });
      await suivreEquipes(lie, a && a.chantier_id !== ligne.chantier_id && chantierDe(a.chantier_id));
      if (lie?.statut === 'a_planifier') await modifierChantier(lie.id, (x) => ({ statut: 'planifie', notes: trace(x, 'Étape : Planifié', { type: 'etape' }) }));
      outils.rafraichir(); dire('Horaire enregistré.');
    },
    retirer: a && (async () => {
      await retirer('affectations', a.id);
      const lie = a.chantier_id && chantierDe(a.chantier_id);
      await suivreEquipes(lie);
      if (lie?.statut === 'planifie' && !affectationsDe(lie).length) await modifierChantier(lie.id, () => ({ statut: 'a_planifier' }));
      outils.rafraichir(); dire('Retiré de l’horaire.');
    }), retirerTexte: 'Retirer de l’horaire' });
}

// La barre suit les tâches : 3 cochées sur 5 font 60 %. Sans tâche, ou une fois terminé, elle ne bouge pas seule.
const avecAvancement = (c, taches) => (taches.length && c.statut !== 'termine' ? { taches, avancement: Math.round((taches.filter((t) => t.fait).length / taches.length) * 100) } : { taches });
export const cocherTache = (id, tache, fait) => essayer(async () => { await modifierChantier(id, (x) => (avecAvancement(x, x.taches.map((y) => (y.id === tache ? { ...y, fait, par: S.profil.nom, le: new Date().toISOString() } : y))))); outils.rafraichir(); });

// ---------- Branchements ----------
// Le message part du téléphone ou de la messagerie de la personne : rien n'est envoyé par le CRM
function avis(c) {
  const adresse = S.reglages.avis_lien, numero = tel(c.client?.telephone), courriel = c.client?.courriel;
  if (!adresse) return dire('Ajoutez d’abord votre lien d’avis Google dans « Automatisations ».', 'error');
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete('Demander un avis')}<label>Message<textarea rows="6" maxlength="900">${e(`Bonjour${c.client?.nom ? ` ${c.client.nom}` : ''}, merci de nous avoir confié vos travaux. Votre avis aide d’autres propriétaires à choisir leur entrepreneur : ${adresse}\n${S.profil.nom}, ${S.compagnie.nom}`)}</textarea></label>
    ${numero ? '<a class="ui-btn ui-btn-primary" data-par="texto">Ouvrir dans mes textos</a>' : ''}${courriel ? `<a class="ui-btn ${numero ? 'ui-btn-outline' : 'ui-btn-primary'}" data-par="courriel">Ouvrir dans mes courriels</a>` : ''}${numero || courriel ? '' : '<p>Ce client n’a ni téléphone ni courriel.</p>'}</div>`);
  f.addEventListener('click', (ev) => {
    const a = ev.target.closest('[data-par]'), texte = encodeURIComponent(f.querySelector('textarea').value);
    if (!a) return;
    a.href = a.dataset.par === 'texto' ? `sms:${numero}?&body=${texte}` : `mailto:${encodeURIComponent(courriel)}?subject=${encodeURIComponent(`Merci de votre confiance · ${S.compagnie.nom}`)}&body=${texte}`;
    essayer(async () => { await modifierChantier(c.id, (x) => ({ avis_le: new Date().toISOString(), notes: trace(x, 'Avis demandé au client', { type: 'etape' }) })); f.close(); dessiner(); });
  });
}
const actions = { modifier, avis, budget, planifier: (c) => planifier(c.id), depense: (c) => nouvelleDepense(c.id), extra: (c) => extra(c), facture: (c) => outils.nouvelleFacture(c.id), finir: (c) => finirChantier(c.id), depot: (c) => recevoirDepot(c, dessiner), demander: (c) => outils.demanderDepot({ chantier: c }), photo: ajouterPhoto, pointer: (c) => outils.ouvrirPointage(c.id),
  annuler: async (c) => { if (await confirmer('Annuler ce chantier ?', 'Il quitte le tableau, le calendrier et la carte. Ses heures et ses dépenses restent.', 'Annuler le chantier')) changerStatut(c, 'annule'); } };
export function demarrer(fournis) {
  outils = fournis;
  zone.addEventListener('click', (ev) => {
    const b = ev.target.closest('button, a, [data-ouvrir]'), c = ouvert && chantierDe(ouvert);
    if (!b) return;
    const d = b.dataset;
    if (d.vue) { vue = d.vue; return dessiner(); }
    if ('nouveau' in d) return nouveauChantier();
    if (d.ouvrir) return outils.ouvrirChantier(d.ouvrir);
    if ('retour' in d) return outils.revenir('p-chantiers');
    if (!c) return;
    if (d.onglet) { onglet = d.onglet; return dessiner(); }
    if (d.statut) return changerStatut(c, d.statut);
    if (d.action) return actions[d.action](c);
    if (d.lien) return outils.ouvrir(d.lien, d.id);
    if (d.planifierSt) return planifier(c.id, null, { equipe_id: d.planifierSt, jours: 1 });
    if (d.affectation && !estEquipe()) return planifier(null, S.affectations.find((x) => x.id === d.affectation));
    if (d.depense) return nouvelleDepense(c.id, S.depenses.find((x) => x.id === d.depense));
    if (d.extra) return extra(c, S.extras.find((x) => x.id === d.extra));
    if (d.facture) return outils.ouvrir('facture', d.facture);
    if (d.heure) return outils.corrigerHeure(S.heures.find((x) => x.id === d.heure));
    if (d.photo) return voirPhoto(S.photos.find((x) => x.id === d.photo));
    if (d.tacheRetirer) return essayer(async () => { await modifierChantier(c.id, (x) => avecAvancement(x, x.taches.filter((t) => t.id !== d.tacheRetirer))); dessiner(); });
  });
  zone.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('tr[data-ouvrir]')) ev.target.click(); });
  zone.addEventListener('input', (ev) => { if (ev.target.id === 'chantier-recherche') { recherche = ev.target.value; dessiner(); } if ('avancement' in ev.target.dataset) ev.target.closest('section').querySelector('em').textContent = `${ev.target.value} %`; });
  zone.addEventListener('change', (ev) => {
    const c = ouvert && chantierDe(ouvert), t = ev.target;
    if ('tri' in t.dataset) { tris[t.dataset.tri] = t.value; return dessiner(); }
    if (t.tagName === 'SELECT' && t.closest('.kx-pipe-carte')) return changerStatut(chantierDe(t.closest('.kx-pipe-carte').dataset.id), t.value);
    if (!c) return;
    if ('avancement' in t.dataset) return essayer(async () => { await modifierChantier(c.id, () => ({ avancement: Number(t.value) })); dessiner(); });
    if (t.dataset.tache) return cocherTache(c.id, t.dataset.tache, t.checked);
  });
  zone.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = chantierDe(ouvert), form = ev.target, texte = form.elements.texte.value.trim(), b = form.querySelector('[type=submit]');
    if (!texte || b.disabled) return;
    b.disabled = true;
    essayer(async () => {
      await modifierChantier(c.id, (x) => (form.dataset.form === 'tache' ? avecAvancement(x, [...(x.taches || []), { id: crypto.randomUUID(), texte, fait: false }]) : { notes: trace(x, texte) }));
      form.reset(); dessiner();
      zone.querySelector(`[data-form="${form.dataset.form}"] [name=texte]`)?.focus();
    }).then(() => { if (b.isConnected) b.disabled = false; });
  });
  const fin = () => { glisse = null; zone.classList.remove('glisse'); };
  zone.addEventListener('dragstart', (ev) => { glisse = ev.target.closest('.kx-pipe-carte')?.dataset.id || null; if (glisse) ev.dataTransfer.setData('text/plain', glisse); });
  zone.addEventListener('dragover', (ev) => { if (glisse && ev.target.closest('[data-etape]')) ev.preventDefault(); });
  zone.addEventListener('drop', (ev) => { const cible = ev.target.closest('[data-etape]'), id = glisse; if (!cible || !id) return; ev.preventDefault(); fin(); changerStatut(chantierDe(id), cible.dataset.etape); });
  zone.addEventListener('dragend', fin);
}
