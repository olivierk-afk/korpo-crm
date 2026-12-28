// Heures : pointage, qui est au travail, semaine de chacun, approbation, export. Et « Ma journée » pour l'équipe.
import { ymd, plusJours, semaineDe, debutSemaine, dateCourte, dateLongue, heuresDe, heuresTexte, dureeTexte, midi, heureTexte, travaille, joursDe, conge, nombre, somme, HEURES_JOUR } from './calcul.js';
import { $, e, ico, dire, essayer, formulaire, fenetre, enTete, peindre, vide, initiales, telecharger, csv, tel, kpi } from './outils.js';
import { S, noterHeure, retirerHeure, quandEnvoye, enAttente, refuses, oublierRefus, garderTous, chantierDe, employeDe, equipeDe, nomChantier, moi, mesEmployes, enCours, prevues, estEquipe, modifierChantier, dans , relire } from './donnees.js';
import { optionsChantiers, lienItineraire, ajouterPhoto, nouvelleDepense, rangJour, cocherTache } from './chantiers.js';

export const tables = ['heures', 'employes', 'equipes', 'chantiers', 'affectations'];
export const GENRES = [['travail', 'Travail'], ['deplacement', 'Déplacement'], ['atelier', 'Atelier ou bureau'], ['autre', 'Autre']];
const zone = $('p-heures'), zoneJour = $('p-journee');
let outils = {}, semaine = debutSemaine(ymd());
const seuil = () => nombre(S.reglages.heures_semaine) || 40;
const jourDe = (h) => ymd(new Date(h.debut));
const instant = (iso) => +new Date(iso);
export const heureCourte = (iso) => { const d = new Date(iso); return heureTexte(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`); };
export const lieu = (h) => (h.chantier_id ? nomChantier(chantierDe(h.chantier_id)) : GENRES.find(([g]) => g === h.genre)?.[1] || 'Autre');
export const chrono = (h) => `<b data-chrono="${e(h.debut)}" data-pause="${Number(h.pause) || 0}">${dureeTexte(heuresDe(h))}</b>`;
const LIMITE = 14; // au-delà, personne n'a travaillé tout ce temps : l'arrêt a été oublié
const oublie = (h) => !h.fin && heuresDe({ ...h, pause: 0 }) > LIMITE;
export const OUBLI = 'Arrêt oublié';
export const aVerifierHeures = (h) => Boolean(h.fin) && !h.approuve && !h.corrige_par && String(h.note).includes(OUBLI);

// ---------- Commencer et arrêter ----------
const AVIS = 'Votre position est notée une seule fois, à ce moment précis. Elle n’est jamais suivie ensuite, et vous pouvez refuser.';
const position = () => new Promise((ok) => {
  if (!navigator.geolocation) return ok({});
  navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), () => ok({}), { timeout: 8000, maximumAge: 60000 });
});
export async function commencer(ids, ligne) {
  const debut = ligne.debut || new Date().toISOString();
  for (const id of ids) {
    const ouvert = enCours().find((h) => h.employe_id === id);
    // Changer de chantier : l'ancien pointage s'arrête quand le nouveau commence
    // Oublié la veille : une journée normale est inscrite, à vérifier, au lieu de toute la nuit
    if (ouvert && (instant(debut) - instant(ouvert.debut)) / 36e5 > LIMITE) await noterHeure({ id: ouvert.id, fin: new Date(instant(ouvert.debut) + (HEURES_JOUR + 0.5) * 36e5).toISOString(), pause: 30, note: [ouvert.note, `${OUBLI} : ${HEURES_JOUR} h inscrites, à vérifier.`].filter(Boolean).join(' ') });
    else if (ouvert) await noterHeure( { id: ouvert.id, fin: new Date(Math.max(instant(debut), instant(ouvert.debut))).toISOString() });
    await noterHeure( { employe_id: id, chantier_id: null, genre: 'travail', fin: null, pause: 0, note: '', ...ligne, debut });
  }
}
// Le premier pointage reçu par le serveur met le chantier « En cours »
async function premierPointage(ligne) {
  const c = chantierDe(ligne.chantier_id), debut = ligne.debut;
  if (c && ['a_planifier', 'planifie'].includes(c.statut)) await modifierChantier(c.id, (x) => ({ statut: 'en_cours', debut_reel: x.debut_reel || ymd(new Date(debut)), notes: [...(x.notes || []), { le: new Date().toISOString(), par: S.profil.nom, type: 'etape', texte: 'Étape : En cours (premier pointage)' }] }));
}
export function arreter(h) {
  if (oublie(h)) { dire(`Ce pointage dure depuis plus de ${LIMITE} heures. Inscrivez la vraie heure de fin.`, 'error'); return corrigerHeure(h); }
  const qui = employeDe(h.employe_id);
  formulaire({ titre: 'Arrêter le pointage', bouton: 'Arrêter', aide: `${qui?.nom || ''} · ${lieu(h)}, depuis ${heureCourte(h.debut)} (${dureeTexte(heuresDe(h))}).`,
    champs: [{ type: 'pastilles', nom: 'pause', titre: 'Pause non payée', valeur: String(Number(h.pause) || 0), options: [['0', 'Aucune'], ['15', '15 min'], ['30', '30 min'], ['45', '45 min'], ['60', '1 h']] }, { nom: 'note', titre: 'Note (facultative)', valeur: h.note }],
    envoyer: async (v) => {
      if (Number(v.pause) / 60 >= heuresDe({ ...h, pause: 0 })) { dire('La pause est plus longue que le temps travaillé.', 'error'); return false; }
      const fini = await noterHeure( { id: h.id, fin: new Date().toISOString(), pause: Number(v.pause), note: v.note });
      outils.rafraichir(); dire(`Pointage arrêté : ${dureeTexte(heuresDe(fini))}.${plusTard()}`);
    } });
}
const plusTard = () => (enAttente().length ? ' Pas de réseau : il est gardé sur cet appareil et partira tout seul.' : '');
function bandeau() {
  const n = new Set(enAttente().map((x) => x.ligne.id)).size;
  return `${n ? `<p class="bandeau" role="status">${n} pointage${n > 1 ? 's' : ''} gardé${n > 1 ? 's' : ''} sur cet appareil. L’envoi se fait dès que le réseau revient : ne vous déconnectez pas d’ici là.</p>` : ''}${refuses().map(({ ligne: l, raison }) => `<div class="bandeau refus"><p><b>Pointage refusé :</b> ${e(employeDe(l.employe_id)?.nom || '')}, ${dateCourte(jourDe(l))}, ${heureCourte(l.debut)}${l.fin ? ` à ${heureCourte(l.fin)}` : ''} (${e(lieu(l))}). ${e(raison)} Montrez ce message au bureau pour corriger vos heures.</p><button type="button" class="ui-btn ui-btn-outline" data-oublier="${e(l.id)}">C’est réglé</button></div>`).join('')}`;
}
// Les chantiers du jour d'abord : c'est presque toujours l'un d'eux
function chantiersProposes(garde) {
  const auj = prevues(ymd()).filter((a) => !estEquipe() || !moi()?.equipe_id || a.equipe_id === moi().equipe_id).map((a) => a.chantier_id).filter(Boolean), tous = optionsChantiers(garde);
  return [...tous.filter(([id]) => auj.includes(id)), ...tous.filter(([id]) => !auj.includes(id))];
}
export function ouvrirPointage(chantier = null) {
  const gens = mesEmployes();
  if (!gens.length) return dire(estEquipe() ? 'Votre compte n’est relié à aucun employé. Demandez au bureau de l’ajouter dans « Équipe ».' : 'Ajoutez d’abord vos employés dans « Équipe ».', 'error');
  const seul = gens.length === 1 ? gens[0] : null, actif = seul && enCours().find((h) => h.employe_id === seul.id), propose = chantiersProposes(chantier), premier = chantier || (estEquipe() ? propose[0]?.[0] : '');
  const equipes = seul ? [] : S.equipes.filter((q) => gens.some((x) => x.equipe_id === q.id));
  const f = formulaire({ titre: actif ? 'Changer de chantier' : 'Pointer', bouton: actif ? 'Commencer ici' : 'Commencer', aide: actif ? `Le pointage sur « ${lieu(actif)} » s’arrête en même temps.` : '',
    champs: [
      !seul && { html: `${equipes.length ? `<div class="kx-pipe-avenir" data-equipes>${equipes.map((q) => `<button type="button" data-equipe="${e(q.id)}"><i class="point" style="--c:${e(q.couleur)}"></i> ${e(q.nom)}</button>`).join('')}</div>` : ''}` },
      !seul && { type: 'pastilles', nom: 'employes', titre: 'Qui commence ?', plusieurs: true, valeur: estEquipe() ? [moi().id] : [], options: gens.map((x) => [x.id, `${x.nom}${enCours().some((h) => h.employe_id === x.id) ? ' (déjà pointé)' : ''}`]) },
      { type: 'liste', nom: 'chantier_id', titre: 'Chantier', options: propose, vide: 'Aucun chantier', valeur: premier || '' },
      { type: 'pastilles', nom: 'genre', titre: 'Genre', options: GENRES, valeur: 'travail' },
      !estEquipe() && { type: 'heure', nom: 'depuis', titre: 'Depuis (laissez vide pour maintenant)', vide: true, valeur: '' },
      estEquipe() && { type: 'case', nom: 'position', titre: 'Joindre ma position', valeur: localStorage.getItem('crm_position') === 'oui' }, estEquipe() && { html: `<p>${AVIS}</p>` }],
    envoyer: async (v) => {
      const ids = seul ? [seul.id] : v.employes;
      if (!ids.length) { dire('Choisissez au moins une personne.', 'error'); return false; }
      if (!v.chantier_id && v.genre === 'travail') { dire('Choisissez un chantier, ou un autre genre que « Travail ».', 'error'); return false; }
      const debut = v.depuis ? new Date(`${ymd()}T${v.depuis}:00`) : new Date();
      if (debut > new Date()) { dire('L’heure de début n’est pas encore passée.', 'error'); return false; }
      // Les mêmes heures ne se paient pas deux fois
      const croise = S.heures.find((x) => x.fin && ids.includes(x.employe_id) && instant(x.fin) > +debut);
      if (croise) { dire(`${employeDe(croise.employe_id)?.nom || 'Cette personne'} a déjà des heures jusqu’à ${heureCourte(croise.fin)}. Commencez après.`, 'error'); return false; }
      if (estEquipe()) localStorage.setItem('crm_position', v.position ? 'oui' : 'non');
      await commencer(ids, { chantier_id: v.chantier_id || null, genre: v.genre, debut: debut.toISOString(), ...(v.position ? await position() : {}) });
      outils.rafraichir(); dire(ids.length > 1 ? `${ids.length} personnes pointées.${plusTard()}` : `Pointage commencé.${plusTard()}`);
    } });
  f.querySelector('[data-equipes]')?.addEventListener('click', (ev) => {
    const q = ev.target.closest('[data-equipe]')?.dataset.equipe;
    if (q) for (const c of f.querySelectorAll('[name=employes]')) c.checked = employeDe(c.value).equipe_id === q;
  });
}

// ---------- Corriger une ligne ou en ajouter une ----------
export function corrigerHeure(h = null, depart = {}) {
  if (h?.approuve && estEquipe()) return dire('Ces heures sont approuvées. Demandez au bureau de les corriger.', 'error');
  if (estEquipe() && h && !mesEmployes().some((x) => x.id === h.employe_id)) return;
  const v0 = { genre: 'travail', pause: 0, majoration: 1, ...depart, ...h }, deux = (n) => String(n).padStart(2, '0'), hm = (iso) => (iso ? `${deux(new Date(iso).getHours())}:${deux(new Date(iso).getMinutes())}` : '');
  const gens = [...mesEmployes(), ...(h && employeDe(h.employe_id)?.actif === false ? [employeDe(h.employe_id)] : [])];
  formulaire({ titre: h ? 'Corriger les heures' : 'Ajouter des heures', aide: h?.corrige_par ? `Déjà corrigé par ${h.corrige_par}.` : '',
    champs: [{ type: 'liste', nom: 'employe_id', titre: 'Employé', options: gens.map((x) => [x.id, x.nom]), valeur: v0.employe_id, vide: !v0.employe_id && 'Choisir', requis: true }, { type: 'liste', nom: 'chantier_id', titre: 'Chantier', options: optionsChantiers(v0.chantier_id), vide: 'Aucun chantier', valeur: v0.chantier_id || '' }, { type: 'pastilles', nom: 'genre', titre: 'Genre', options: GENRES, valeur: v0.genre },
      [{ type: 'date', nom: 'jour', titre: 'Date', valeur: h ? jourDe(h) : depart.jour || ymd() }, { type: 'heure', nom: 'de', titre: 'Début', valeur: hm(v0.debut) || '07:00' }, { type: 'heure', nom: 'a', titre: 'Fin', valeur: h ? hm(h.fin) : '15:30', vide: Boolean(h && !h.fin) }],
      [{ type: 'nombre', nom: 'pause', titre: 'Pause (minutes)', max: 240, pas: 5, valeur: Number(v0.pause) || 0 }, !estEquipe() && { type: 'liste', nom: 'majoration', titre: 'Taux', options: [[1, 'Régulier'], [1.5, 'Temps et demi'], [2, 'Temps double']], valeur: Number(v0.majoration) }], { nom: 'note', titre: 'Note', valeur: v0.note }],
    envoyer: async (v) => {
      const debut = new Date(`${v.jour}T${v.de}:00`), fin = v.a ? new Date(`${v.a <= v.de ? plusJours(v.jour, 1) : v.jour}T${v.a}:00`) : null, max = +(fin || new Date());
      if (max - debut <= 0 || max - debut > 16 * 36e5) { dire('Vérifiez les heures : la durée doit être entre 0 et 16 heures.', 'error'); return false; }
      if (nombre(v.pause) * 6e4 >= max - debut) { dire('La pause est plus longue que le temps travaillé.', 'error'); return false; }
      if (!v.chantier_id && v.genre === 'travail') { dire('Choisissez un chantier, ou un autre genre que « Travail ».', 'error'); return false; }
      const croise = S.heures.find((x) => x.id !== h?.id && x.employe_id === v.employe_id && instant(x.debut) < max && (x.fin ? instant(x.fin) : Date.now()) > +debut);
      if (croise) { dire(`Déjà pointé ce jour-là de ${heureCourte(croise.debut)}${croise.fin ? ` à ${heureCourte(croise.fin)}` : ''} (${lieu(croise)}).`, 'error'); return false; }
      await noterHeure( { ...(h ? { id: h.id } : {}), employe_id: v.employe_id, chantier_id: v.chantier_id || null, genre: v.genre, debut: debut.toISOString(), fin: fin ? fin.toISOString() : null, pause: nombre(v.pause), note: v.note, corrige_par: S.profil.nom, ...(estEquipe() ? {} : { majoration: Number(v.majoration), approuve: false }) });
      outils.rafraichir(); dire('Heures enregistrées.');
    },
    retirer: h && !(estEquipe() && h.fin) && (async () => { await retirerHeure(h.id); outils.rafraichir(); dire('Pointage supprimé.'); }) });
}
function journeeDe(employe, jour) {
  const l = S.heures.filter((h) => h.employe_id === employe && jourDe(h) === jour).sort((a, b) => instant(a.debut) - instant(b.debut));
  if (!l.length) return corrigerHeure(null, { employe_id: employe, jour });
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete(`${employeDe(employe)?.nom} · ${dateLongue(jour)}`)}${l.map((h) => `<button type="button" class="doc-lien rangee" data-heure="${e(h.id)}"><span><b>${e(lieu(h))}</b><small>${heureCourte(h.debut)}${h.fin ? ` à ${heureCourte(h.fin)}` : ' · en cours'}${Number(h.pause) ? ` · pause ${Number(h.pause)} min` : ''}${Number(h.majoration) > 1 ? ` · taux × ${Number(h.majoration).toLocaleString('fr-CA')}` : ''}${h.lat ? ' · position notée' : ''}${h.corrige_par ? ` · corrigé par ${e(h.corrige_par)}` : ''}${h.approuve ? ' · approuvé' : ''}${h.note ? `<br>${e(h.note)}` : ''}</small></span><strong>${dureeTexte(heuresDe(h))}</strong></button>`).join('')}<button type="button" class="ui-btn ui-btn-outline" data-ajouter>+ Ajouter des heures</button></div>`);
  f.addEventListener('click', (ev) => { const b = ev.target.closest('[data-heure], [data-ajouter]'); if (!b) return; f.close(); corrigerHeure(b.dataset.heure ? S.heures.find((x) => x.id === b.dataset.heure) : null, { employe_id: employe, jour }); });
}

// ---------- Page « Heures » ----------
const carteActif = (h) => { const x = employeDe(h.employe_id), q = equipeDe(x?.equipe_id); return `<div class="actif${oublie(h) ? ' oublie' : ''}"><span class="avatar petit">${e(initiales(x?.nom))}</span><div><b>${e(x?.nom || 'Employé retiré')}</b><small>${q ? `<i class="point" style="--c:${e(q.couleur)}"></i> ` : ''}${e(lieu(h))}</small><small>depuis ${heureCourte(h.debut)}${jourDe(h) !== ymd() ? ` (${dateCourte(jourDe(h))})` : ''} · ${chrono(h)}${oublie(h) ? ' · pointage oublié ?' : ''}</small></div>${mesEmployes().some((y) => y.id === h.employe_id) ? `<button type="button" class="ui-btn ui-btn-outline" data-arreter="${e(h.id)}">Arrêter</button>` : ''}</div>`; };
const deLaSemaine = () => { const jours = semaineDe(semaine); return S.heures.filter((h) => jours.includes(jourDe(h))); };
export function dessiner() {
  const jours = semaineDe(semaine), siennes = deLaSemaine(), auj = ymd(), actifs = enCours().sort((a, b) => instant(a.debut) - instant(b.debut)), gens = (estEquipe() ? mesEmployes() : S.employes.filter((x) => x.actif !== false || siennes.some((h) => h.employe_id === x.id))).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const total = somme(siennes.filter((h) => !estEquipe() || gens.some((x) => x.id === h.employe_id)), heuresDe), attente = siennes.filter((h) => h.fin && !h.approuve);
  peindre(zone, `<div class="tete"><div><h1>Heures</h1><p>${actifs.length} au travail maintenant · ${heuresTexte(total)} ${jours.includes(auj) ? 'cette semaine' : 'cette semaine-là'}</p></div>
      <div class="pas"><button type="button" class="rond" data-pas="-7" aria-label="Semaine précédente">${ico('gauche')}</button><button type="button" class="ui-btn ui-btn-outline" data-pas="0">Cette semaine</button><button type="button" class="rond" data-pas="7" aria-label="Semaine suivante">${ico('droite')}</button></div>
      ${estEquipe() ? '' : '<button type="button" class="ui-btn ui-btn-outline" data-csv>Télécharger pour Excel</button>'}<button type="button" class="ui-btn ui-btn-primary" data-pointer>Pointer</button></div>${bandeau()}
    ${actifs.length ? `<section class="ui-card"><h2 class="ui-title">Au travail maintenant</h2><div class="actifs">${actifs.map(carteActif).join('')}</div></section>` : ''}
    <section class="ui-card"><div class="titre-ligne"><h2 class="ui-title">Semaine du ${dateCourte(jours[0])} au ${dateCourte(jours[6])}</h2>${!estEquipe() && attente.length ? '<button type="button" class="ui-btn ui-btn-outline" data-approuver="tous">Tout approuver</button>' : ''}</div>
      ${gens.length ? `<div class="table-tour" data-defile="heures"><table class="ui-table feuille-temps"><thead><tr><th>Employé</th>${jours.map((j) => `<th class="${j === auj ? 'auj' : ''}">${midi(j).toLocaleDateString('fr-CA', { weekday: 'short' })} ${midi(j).getDate()}</th>`).join('')}<th>Total</th>${estEquipe() ? '' : '<th>État</th>'}</tr></thead><tbody>${gens.map((x) => {
    const l = siennes.filter((h) => h.employe_id === x.id), t = somme(l, heuresDe), reste = l.filter((h) => h.fin && !h.approuve).length;
    return `<tr><td><b>${e(x.nom)}</b><small class="sous">${e(equipeDe(x.equipe_id)?.nom || 'Sans équipe')}</small></td>${jours.map((j) => { const n = somme(l.filter((h) => jourDe(h) === j), heuresDe); return `<td><button type="button" data-cellule="${e(x.id)}" data-jour="${j}" aria-label="${e(x.nom)}, ${dateLongue(j)} : ${n ? heuresTexte(n) : 'ajouter des heures'}" class="${n ? '' : 'rien'}">${n ? heuresTexte(n) : '+'}</button></td>`; }).join('')}<td><b class="${t > seuil() ? 'mal' : ''}">${heuresTexte(t)}</b>${t > seuil() ? `<small class="sous">+ ${heuresTexte(t - seuil())} sur ${seuil()} h</small>` : ''}</td>${estEquipe() ? '' : `<td>${reste ? `<button type="button" class="ui-btn ui-btn-outline" data-approuver="${e(x.id)}">Approuver</button>` : l.length ? '<span class="etat bon">Approuvée</span>' : '—'}</td>`}</tr>`;
  }).join('')}</tbody></table></div>${estEquipe() ? '' : `<p class="aide">Au-delà de ${seuil()} h, le total est signalé. Le taux majoré se choisit sur chaque pointage, selon votre convention.</p>`}` : vide('Aucun employé.', estEquipe() ? '' : '<button type="button" class="ui-btn ui-btn-primary" data-equipe>Ajouter mes employés</button>')}</section>`);
}
async function approuver(qui) {
  const choisis = () => deLaSemaine().filter((h) => h.fin && !h.approuve && (qui === 'tous' || h.employe_id === qui)), trace = (l) => JSON.stringify(l.map((h) => [h.id, h.debut, h.fin, h.pause, h.majoration, h.chantier_id]).sort()), l = choisis();
  // On approuve ce qui a été vu : si un pointage a changé entre-temps, on le remontre d'abord
  if (!(await essayer(() => relire('heures')))) return;
  if (trace(choisis()) !== trace(l)) { dessiner(); return dire('Des pointages ont changé. Vérifiez-les, puis approuvez.'); }
  if (await essayer(() => garderTous('heures', l.map((h) => h.id), { approuve: true }))) { dessiner(); dire(`${l.length} pointage${l.length > 1 ? 's approuvés' : ' approuvé'}.`); }
}
function exporter() {
  const l = deLaSemaine().filter((h) => h.fin).sort((a, b) => (employeDe(a.employe_id)?.nom || '').localeCompare(employeDe(b.employe_id)?.nom || '', 'fr') || instant(a.debut) - instant(b.debut));
  telecharger(`heures-${semaine}.csv`, csv([['Employé', 'Équipe', 'Date', 'Début', 'Fin', 'Pause (min)', 'Heures', 'Taux', 'Chantier', 'N° du chantier', 'Genre', 'Approuvé', 'Note'],
    ...l.map((h) => [employeDe(h.employe_id)?.nom, equipeDe(employeDe(h.employe_id)?.equipe_id)?.nom, jourDe(h), heureCourte(h.debut), heureCourte(h.fin), Number(h.pause) || 0, Math.round(heuresDe(h) * 100) / 100, Number(h.majoration) || 1, h.chantier_id ? lieu(h) : '', chantierDe(h.chantier_id)?.numero, GENRES.find(([g]) => g === h.genre)?.[1], h.approuve ? 'oui' : 'non', h.note])]));
}

// ---------- « Ma journée » : ce que l'équipe voit en arrivant, au téléphone ----------
function dessinerJournee() {
  const m = moi(), auj = ymd(), actif = m && enCours().find((h) => h.employe_id === m.id), mien = (a) => !m?.equipe_id || a.equipe_id === m.equipe_id, demain = S.affectations.filter((a) => a.debut <= plusJours(auj, 10) && a.fin > auj && mien(a) && chantierDe(a.chantier_id)).map((a) => ({ ...a, suite: joursDe(a).find((j) => j > auj) })).filter((a) => a.suite).sort((a, b) => a.suite.localeCompare(b.suite));
  const duJour = [...new Map([...prevues(auj).filter(mien).map((a) => [a.chantier_id, a]), ...(actif?.chantier_id ? [[actif.chantier_id, S.affectations.find((a) => a.chantier_id === actif.chantier_id && travaille(a, auj)) || { chantier_id: actif.chantier_id }]] : [])]).values()].filter((a) => chantierDe(a.chantier_id));
  const semaineFaite = m ? somme(S.heures.filter((h) => h.employe_id === m.id && jourDe(h) >= debutSemaine(auj)), heuresDe) : 0;
  peindre(zoneJour, `<div class="tete"><div><h1>Bonjour ${e((m?.nom || S.profil.nom).split(' ')[0])}</h1><p>${dateLongue(auj)}${m?.equipe_id ? ` · ${e(equipeDe(m.equipe_id)?.nom)}` : ''}</p></div></div>${bandeau()}
    <section class="ui-card nuit pointeuse">${!m ? '<p>Votre compte n’est relié à aucun employé. Demandez au bureau d’inscrire votre courriel dans « Équipe ».</p>' : actif ? `<small>Au travail depuis ${heureCourte(actif.debut)}</small><strong>${chrono(actif)}</strong><p>${e(lieu(actif))}</p><div><button type="button" class="ui-btn ui-btn-primary" data-arreter="${e(actif.id)}">${ico('arret')} Arrêter</button><button type="button" class="ui-btn" data-pointer>Changer de chantier</button></div>` : `<small>${heuresTexte(semaineFaite)} cette semaine</small><strong>Pas encore pointé</strong><div><button type="button" class="ui-btn ui-btn-primary" data-pointer>${ico('jouer')} Commencer</button></div>`}</section>
    ${duJour.map((a) => { const c = chantierDe(a.chantier_id), numero = tel(c.client?.telephone), taches = c.taches || []; return `<section class="ui-card" data-chantier="${e(c.id)}"><h2 class="ui-title">${e(nomChantier(c))}</h2><p class="aide">${e(c.adresse || 'Aucune adresse')}${rangJour(c) ? ` · ${rangJour(c)}` : ''}${a.heure_debut ? ` · ${heureTexte(a.heure_debut)}` : ''}</p>${a.note ? `<p class="bandeau">${e(a.note)}</p>` : ''}
      <div class="raccourcis-chantier">${c.adresse ? `<a class="ui-btn ui-btn-outline" href="${lienItineraire(c)}" target="_blank" rel="noopener">${ico('boussole')} Itinéraire</a>` : ''}${numero ? `<a class="ui-btn ui-btn-outline" href="tel:${e(numero)}">${ico('telephone')} Client</a><a class="ui-btn ui-btn-outline" href="sms:${e(numero)}?&body=${encodeURIComponent(`Bonjour, ici ${m?.nom || S.profil.nom}, de ${S.compagnie.nom}. Nous sommes en route vers votre chantier${c.adresse ? ` (${c.adresse})` : ''}.`)}">${ico('envoi')} J’arrive</a>` : ''}<button type="button" class="ui-btn ui-btn-outline" data-geste="photo">${ico('photo')} Photo</button><button type="button" class="ui-btn ui-btn-outline" data-geste="depense">${ico('carte')} Dépense</button><button type="button" class="ui-btn ui-btn-outline" data-geste="ouvrir">${ico('casque')} Chantier</button></div>
      ${taches.length ? `<ul class="taches">${taches.map((t) => `<li class="${t.fait ? 'fait' : ''}"><label><input type="checkbox" data-tache="${e(t.id)}"${t.fait ? ' checked' : ''}><span>${e(t.texte)}</span></label></li>`).join('')}</ul>` : ''}</section>`; }).join('') || `<section class="ui-card">${vide(conge(auj) ? `Congé aujourd’hui : ${e(conge(auj))}.` : 'Aucun chantier prévu aujourd’hui.')}</section>`}
    ${demain.length ? `<section class="ui-card"><h2 class="ui-title">À venir</h2>${demain.slice(0, 6).map((a) => `<button type="button" class="doc-lien" data-ouvrir="${e(a.chantier_id)}"><b>${e(nomChantier(chantierDe(a.chantier_id)))}</b><small>${dateCourte(a.suite)}${a.fin > a.suite ? ` au ${dateCourte(a.fin)}` : ''} · ${e(chantierDe(a.chantier_id).adresse || '')}</small></button>`).join('')}</section>` : ''}
    ${m ? `<div class="kx-kpis">${kpi('Cette semaine', heuresTexte(semaineFaite), 'heures pointées')}</div>` : ''}`);
}
export const journee = { tables, dessiner: dessinerJournee };

export function demarrer(fournis) {
  outils = fournis;
  quandEnvoye(premierPointage);
  for (const z of [zone, zoneJour]) z.addEventListener('click', (ev) => { const b = ev.target.closest('[data-oublier]'); if (b) { oublierRefus(b.dataset.oublier); outils.rafraichir(); } });
  const arret = (b) => arreter(S.heures.find((h) => h.id === b.dataset.arreter));
  zone.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.arreter) return arret(b);
    if ('pointer' in d) return ouvrirPointage();
    if ('csv' in d) return exporter();
    if ('equipe' in d) return outils.aller('p-equipe');
    if (d.pas) { semaine = Number(d.pas) ? plusJours(semaine, Number(d.pas)) : debutSemaine(ymd()); return dessiner(); }
    if (d.approuver) return approuver(d.approuver);
    if (d.cellule) return journeeDe(d.cellule, d.jour);
  });
  zoneJour.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'), c = chantierDe(b?.closest('[data-chantier]')?.dataset.chantier);
    if (!b) return;
    if (b.dataset.arreter) return arret(b);
    if ('pointer' in b.dataset) return ouvrirPointage();
    if (b.dataset.ouvrir) return outils.ouvrirChantier(b.dataset.ouvrir);
    if (b.dataset.geste) return { photo: () => ajouterPhoto(c), depense: () => nouvelleDepense(c.id), ouvrir: () => outils.ouvrirChantier(c.id) }[b.dataset.geste]();
  });
  zoneJour.addEventListener('change', (ev) => { if (ev.target.dataset.tache) cocherTache(ev.target.closest('[data-chantier]').dataset.chantier, ev.target.dataset.tache, ev.target.checked); });
  // Les durées affichées avancent toutes seules
  setInterval(() => { for (const x of document.querySelectorAll('[data-chrono]')) x.textContent = dureeTexte(heuresDe({ debut: x.dataset.chrono, pause: x.dataset.pause })); }, 20000);
}
