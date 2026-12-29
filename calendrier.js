// Calendrier des équipes : la semaine, le mois, la pluie. Une barre se glisse d'un jour ou d'une équipe à l'autre.
import { ymd, plusJours, ecartJours, semaineDe, debutSemaine, midi, dateCourte, dateLongue, heureTexte, heuresDe, heuresTexte, somme, travaille, joursDe, ouvrable, decaler, enConflit, resumerMeteo, ferme, conge, nombre } from './calcul.js';
import { $, e, ico, dire, essayer, fenetre, enTete, peindre, onglets, vide } from './outils.js';
import { S, garder, relire, chantierDe, employeDe, equipeDe, dans, nomChantier, membresDe, presents, estEquipe as estTerrain, estVendeur, moi, modifierChantier, suivreEquipes } from './donnees.js';
// L'équipe et le vendeur regardent l'horaire ; le bureau le change
const estEquipe = () => estTerrain() || estVendeur();
import { planifier, dureeSuggeree, lienItineraire } from './chantiers.js';
import { chrono, heureCourte } from './heures.js';
import { miniCarte } from './carte.js';
import { SUR_PLACE } from './doc/messages.js';

export const tables = ['affectations', 'chantiers', 'equipes', 'employes', 'heures', 'budgets', 'leads'];
let outils = {}, vue = innerWidth < 768 ? 'jour' : 'semaine', jour = ymd(), glisse = null, meteo = {}, ville = '', meteoLe = 0;
const zone = $('p-calendrier');
const visibles = () => S.affectations.filter((a) => !a.chantier_id || (chantierDe(a.chantier_id) && chantierDe(a.chantier_id).statut !== 'annule'));
const titreDe = (a) => (a.chantier_id ? nomChantier(chantierDe(a.chantier_id)) : a.note || 'Autre');
const rangees = () => [...S.equipes.filter((q) => q.actif !== false || visibles().some((a) => a.equipe_id === q.id)), ...(visibles().some((a) => !a.equipe_id) ? [{ id: '', nom: 'Équipe à choisir', couleur: '#9c998f' }] : [])];
// ---------- Ce qu'on choisit de voir : plusieurs cases à la fois. Les conflits et la pluie regardent toujours tout ----------
const CHOIX = [['rdv', 'Rendez-vous'], ['en_cours', 'Chantiers en cours'], ['a_venir', 'Chantiers à venir'], ['termine', 'Chantiers terminés'], ['autre', 'Autres']];
const CLE = 'crm-calendrier-caches';
const lireCaches = () => { try { return new Set(JSON.parse(localStorage.getItem(CLE) || '[]')); } catch { return new Set(); } };
let caches = lireCaches();
const genreDe = (a) => { const s = chantierDe(a.chantier_id)?.statut; return !a.chantier_id ? 'autre' : s === 'en_cours' || s === 'termine' ? s : 'a_venir'; };
const affichees = () => visibles().filter((a) => !caches.has(genreDe(a)));
const tousRdv = () => (estTerrain() ? [] : (S.leads || []).filter((l) => SUR_PLACE.includes(l.activite) && l.relance_le && l.etape !== 'perdu'));
const rdvLe = (j) => (caches.has('rdv') ? [] : tousRdv().filter((l) => l.relance_le === j).sort((a, b) => String(a.relance_heure || '').localeCompare(String(b.relance_heure || ''))));
const nomRdv = (l) => `${l.rdv_confirme && l.rdv_confirme === l.relance_le ? '✓ ' : ''}${l.entreprise || l.contact || 'Client'}`;
const qui = (l) => S.membres.find((m) => m.courriel === l.responsable)?.nom || l.responsable || '';
const detailRdv = (l) => [l.relance_heure ? `${heureTexte(l.relance_heure)}${l.relance_fin > l.relance_heure ? ` à ${heureTexte(l.relance_fin)}` : ''}` : '', qui(l)].filter(Boolean).join(' · ');
const barreRdv = (l, i) => `<button type="button" class="cal-barre rdv" style="grid-column:${i + 1};--c:#3b6fd4" data-rdv="${e(l.id)}" title="${e(nomRdv(l))}"><b>${e(nomRdv(l))}</b><small>${e(detailRdv(l))}</small></button>`;
const filtres = () => `<fieldset class="cal-filtres"><legend>Voir</legend>${CHOIX.filter(([k]) => (k !== 'rdv' || !estTerrain()) && (k !== 'autre' || S.affectations.some((a) => !a.chantier_id))).map(([k, nom]) => `<label><input type="checkbox" data-voir="${k}"${caches.has(k) ? '' : ' checked'}><span>${nom}</span></label>`).join('')}</fieldset>`;

// Un chantier terminé plus tôt que prévu ne bloque plus l'équipe
const vivante = (a) => chantierDe(a.chantier_id)?.statut !== 'termine';
const conflitDe = (a) => (vivante(a) ? visibles().find((x) => vivante(x) && enConflit(a, x)) : null);
const enTrop = (a) => Boolean(conflitDe(a));
const motConflit = (a) => { const x = conflitDe(a); return x ? `En conflit avec « ${titreDe(x)} », du ${dateCourte(x.debut)} au ${dateCourte(x.fin)}` : ''; };

// ---------- Météo : relue au plus une fois l'heure ----------
async function lireMeteo() {
  if (Date.now() - meteoLe < 36e5) return;
  const auj = ymd(), proche = visibles().filter((a) => a.fin >= auj && chantierDe(a.chantier_id)?.lat).sort((a, b) => a.debut.localeCompare(b.debut))[0], ici = proche ? chantierDe(proche.chantier_id) : S.chantiers.find((c) => c.lat);
  if (!ici) return;
  meteoLe = Date.now();
  try {
    const lue = await outils.base.meteo(Number(ici.lat), Number(ici.lng));
    if (!lue) return;
    meteo = resumerMeteo(lue.periodes); ville = lue.ville;
    if (zone.checkVisibility()) dessiner();
  } catch (x) { console.warn('Météo indisponible', x); }
}
export const meteoDu = (j) => meteo[j];
const caseMeteo = (j) => { const m = meteo[j]; return m ? `<span class="meteo ${m.genre}${m.rafales >= 60 ? ' vent' : ''}" title="${e(m.texte)}${m.rafales ? ` · rafales de ${m.rafales} km/h` : ''}">${ico(m.genre)}${m.degres === null ? '' : `${Number(m.degres)}°`}${m.mm ? ` · ${m.mm} mm` : ''}</span>` : ''; };

// ---------- La semaine ----------
// Une affectation donne une barre par suite de jours travaillés dans la semaine
function morceaux(a, jours) {
  const sorties = [];
  jours.forEach((j, i) => { if (!travaille(a, j)) return; const d = sorties.at(-1); if (d && d.de + d.long === i) d.long += 1; else sorties.push({ a, de: i, long: 1 }); });
  return sorties;
}
function barreDe({ a, de, long }, jours) {
  const c = chantierDe(a.chantier_id), tous = joursDe(a), rang = tous.indexOf(jours[de]) + 1, sur = c ? presents(c.id).length : 0, conflit = enTrop(a), fini = c?.statut === 'termine';
  return `<button type="button" class="cal-barre${conflit ? ' conflit' : ''}${fini ? ' fini' : ''}" draggable="${!estEquipe()}" data-affectation="${e(a.id)}" data-depuis="${jours[de]}" style="grid-column:${de + 1}/span ${long};--c:${e(equipeDe(a.equipe_id)?.couleur || '#9c998f')}" title="${e(titreDe(a))}${conflit ? ` · ${e(motConflit(a))}` : ''}">
    <b>${conflit ? ico('alerte') : ''}${e(titreDe(a))}</b><small>${tous.length > 1 ? `jour ${rang}${long > 1 ? ` à ${rang + long - 1}` : ''} sur ${tous.length}` : ''}${a.heure_debut ? `${tous.length > 1 ? ' · ' : ''}${heureTexte(a.heure_debut)}${a.heure_fin ? ` à ${heureTexte(a.heure_fin)}` : ''}` : ''}${sur ? ` · ${sur} sur place` : ''}</small></button>`;
}
function semaine() {
  const jours = semaineDe(jour), auj = ymd(), toutes = affichees().filter((a) => a.fin >= jours[0] && a.debut <= jours[6]), rdvs = jours.flatMap((j, i) => rdvLe(j).map((l) => barreRdv(l, i)));
  if (!S.equipes.length && !tousRdv().length) return `<section class="ui-card">${vide('Créez vos équipes pour remplir le calendrier.', estEquipe() ? '' : '<button type="button" class="ui-btn ui-btn-primary" data-equipes>Créer une équipe</button>')}</section>`;
  return `<section class="ui-card cal" data-defile="cal"><div class="cal-tete"><span></span>${jours.map((j) => `<div class="cal-jour${j === auj ? ' auj' : ''}${ferme(j) ? ' conge' : ''}"><b>${midi(j).toLocaleDateString('fr-CA', { weekday: 'short' })} ${midi(j).getDate()}</b>${conge(j) ? `<small class="nom-conge">${e(conge(j))}</small>` : ''}${caseMeteo(j)}${meteo[j]?.genre === 'pluie' && j >= auj && !estEquipe() && visibles().some((a) => travaille(a, j)) ? `<button type="button" data-pluie="${j}">Décaler</button>` : ''}</div>`).join('')}</div>
    ${rdvs.length ? `<div class="cal-rang"><div class="cal-nom"><b><i class="point" style="--c:#3b6fd4"></i>Rendez-vous</b><small>Représentants</small></div><div class="cal-jours">${jours.map((j, i) => `<span class="cal-case${j === auj ? ' auj' : ''}${ferme(j) ? ' conge' : ''}" style="grid-column:${i + 1}"></span>`).join('')}${rdvs.join('')}</div></div>` : ''}
    ${rangees().map((q) => `<div class="cal-rang"><div class="cal-nom"><b><i class="point" style="--c:${e(q.couleur)}"></i>${e(q.nom)}</b><small>${q.sous_traitant ? 'Sous-traitant' : q.id ? membresDe(q.id).map((x) => e(x.nom.split(' ')[0])).join(', ') || 'Personne' : ''}</small></div>
      <div class="cal-jours" data-equipe="${e(q.id)}">${jours.map((j, i) => `<span class="cal-case${j === auj ? ' auj' : ''}${ferme(j) ? ' conge' : ''}" style="grid-column:${i + 1}"></span>`).join('')}${toutes.filter((a) => (a.equipe_id || '') === q.id).flatMap((a) => morceaux(a, jours)).sort((x, y) => x.de - y.de || y.long - x.long).map((m) => barreDe(m, jours)).join('')}</div></div>`).join('')}</section>
    ${ville ? `<p class="aide">Météo de ${e(ville)} : Environnement et Changement climatique Canada.</p>` : ''}`;
}
// La semaine comme un agenda : les heures à gauche, un seul bloc pour des jours qui se suivent
const HAUT = 3; // rem par heure
const enHeures = (x) => { const m = /^(\d{1,2}):(\d\d)/.exec(x || ''); return m ? Number(m[1]) + m[2] / 60 : null; };
function horaire() {
  const jours = vue === 'jour' ? [jour] : semaineDe(jour), auj = ymd(), n = jours.length;
  const items = affichees().filter((a) => a.fin >= jours[0] && a.debut <= jours[n - 1]).flatMap((a) => morceaux(a, jours).map((m) => ({ ...m, de_h: enHeures(a.heure_debut), a_h: enHeures(a.heure_fin) })))
    .concat(jours.flatMap((x, k) => rdvLe(x).map((l) => ({ rdv: l, de: k, long: 1, de_h: enHeures(l.relance_heure), a_h: enHeures(l.relance_fin) }))));
  const horodates = items.filter((m) => m.de_h !== null).map((m) => ({ ...m, a_h: m.a_h > m.de_h ? m.a_h : m.de_h + 1 }));
  const h0 = Math.floor(Math.min(7, ...horodates.map((m) => m.de_h))), h1 = Math.ceil(Math.max(17, ...horodates.map((m) => m.a_h)));
  const croise = (x, y) => x.de < y.de + y.long && y.de < x.de + x.long && x.de_h < y.a_h && y.de_h < x.a_h;
  // Un chantier de plusieurs jours reste un bloc à ses heures s'il est seul ; sinon il monte en barre, comme dans Google Agenda
  const hautes = new Set(horodates.filter((m) => m.long > 1 && horodates.some((x) => x !== m && croise(x, m))));
  const dates = horodates.filter((m) => !hautes.has(m)).sort((x, y) => x.de_h - y.de_h);
  dates.forEach((m, k) => { const pris = new Set(dates.slice(0, k).filter((x) => croise(x, m)).map((x) => x.rang)); m.rang = 0; while (pris.has(m.rang)) m.rang += 1; });
  // Au même moment, ils se partagent la largeur du jour
  const place = (m) => { const l = m.long / (Math.max(...dates.filter((x) => croise(x, m)).map((x) => x.rang)) + 1); return { g: m.de + m.rang * l, l }; };
  const plage = (m) => (m.rdv ? detailRdv(m.rdv) : m.a.heure_debut ? `${heureTexte(m.a.heure_debut)}${m.a.heure_fin ? ` à ${heureTexte(m.a.heure_fin)}` : ''}` : 'Toute la journée');
  const bloc = (m, style, classe) => {
    if (m.rdv) return `<button type="button" class="${classe} rdv" style="${style};--c:#3b6fd4" data-rdv="${e(m.rdv.id)}" title="${e(nomRdv(m.rdv))}"><b>${e(nomRdv(m.rdv))}</b><small>${e(plage(m))}</small></button>`;
    const q = equipeDe(m.a.equipe_id), conflit = enTrop(m.a);
    return `<button type="button" class="${classe}${conflit ? ' conflit' : ''}${chantierDe(m.a.chantier_id)?.statut === 'termine' ? ' fini' : ''}" style="${style};--c:${e(q?.couleur || '#9c998f')}" data-affectation="${e(m.a.id)}" title="${e(titreDe(m.a))} · ${e(plage(m))}${conflit ? ` · ${e(motConflit(m.a))}` : ''}"><b>${conflit ? ico('alerte') : ''}${e(titreDe(m.a))}</b><small>${e(plage(m))}</small><small>${e(q?.nom || 'Équipe à choisir')}</small></button>`;
  };
  const journee = [...items.filter((m) => m.de_h === null), ...hautes].sort((x, y) => x.de - y.de || y.long - x.long);
  return `<section class="ui-card cal agd${n === 1 ? ' un' : ''}" style="--n:${n}" data-defile="agd"><div class="agd-tete"><span></span>${jours.map((x) => `<div class="cal-jour${x === auj ? ' auj' : ''}${ferme(x) ? ' conge' : ''}">${n === 1 ? `<b>${dateLongue(x)}</b>` : `<button type="button" class="agd-date" data-jour="${x}"><b>${midi(x).toLocaleDateString('fr-CA', { weekday: 'short' })} ${midi(x).getDate()}</b></button>`}${conge(x) ? `<small class="nom-conge">${e(conge(x))}</small>` : ''}${caseMeteo(x)}${meteo[x]?.genre === 'pluie' && x >= auj && !estEquipe() && visibles().some((a) => travaille(a, x)) ? `<button type="button" data-pluie="${x}">Décaler</button>` : ''}</div>`).join('')}</div>
    ${journee.length ? `<div class="agd-journee"><span>Jours</span><div>${journee.map((m) => bloc(m, `grid-column:${m.de + 1}/span ${m.long}`, 'cal-barre')).join('')}</div></div>` : ''}
    <div class="agd-corps" style="--h:${HAUT}rem;height:${(h1 - h0) * HAUT}rem"><div class="agd-heures">${Array.from({ length: h1 - h0 }, (_, k) => `<span>${h0 + k} h</span>`).join('')}</div>
      <div class="agd-zone">${jours.map((x, k) => `<i class="agd-col${x === auj ? ' auj' : ''}${ferme(x) ? ' conge' : ''}" style="left:${k / n * 100}%"></i>`).join('')}${dates.map((m) => { const p = place(m); return bloc(m, `top:${(m.de_h - h0) * HAUT}rem;height:${(m.a_h - m.de_h) * HAUT}rem;left:${p.g / n * 100}%;width:${p.l / n * 100}%;z-index:${m.rang + 1}`, 'agd-bloc'); }).join('')}</div></div></section>
    ${ville ? `<p class="aide">Météo de ${e(ville)} : Environnement et Changement climatique Canada.</p>` : ''}`;
}
function mois() {
  const premier = `${jour.slice(0, 7)}-01`, debut = debutSemaine(premier), auj = ymd(), semaines = Array.from({ length: 6 }, (_, s) => Array.from({ length: 7 }, (_, k) => plusJours(debut, s * 7 + k))).filter((s) => s[0].slice(0, 7) <= jour.slice(0, 7));
  // Une barre par chantier et par semaine, de son premier à son dernier jour
  const barres = (s) => [...affichees().filter((a) => a.fin >= s[0] && a.debut <= s[6]).flatMap((a) => joursDe(a).flatMap((j, n, tous) => (s.includes(j) ? [{ de: s.indexOf(j), long: 1, a, c: equipeDe(a.equipe_id)?.couleur || '#9c998f', t: tous.length > 1 ? `${titreDe(a)} · jour ${n + 1} sur ${tous.length}` : titreDe(a) }] : []))), ...s.flatMap((x, k) => rdvLe(x).map((l) => ({ de: k, long: 1, c: '#3b6fd4', t: nomRdv(l), rdv: l.id })))].sort((x, y) => x.de - y.de || String(x.a?.debut || '~').localeCompare(String(y.a?.debut || '~')));
  // Chaque barre prend la première ligne libre de la semaine ; quatre lignes visibles, le reste se compte
  const ranger = (l) => { l.forEach((m, k) => { const pris = new Set(l.slice(0, k).filter((x) => x.de < m.de + m.long && m.de < x.de + x.long).map((x) => x.rang)); m.rang = 0; while (pris.has(m.rang)) m.rang += 1; }); return l; };
  const du = (l, k) => l.filter((m) => k >= m.de && k < m.de + m.long);
  return `<section class="ui-card mois-grille">${['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'].map((d) => `<b class="mois-nom">${d}</b>`).join('')}${semaines.map((s) => { const l = ranger(barres(s)); return `<div class="mois-sem">${s.map((x, k) => `<button type="button" class="mois-jour${x.slice(0, 7) !== jour.slice(0, 7) ? ' hors' : ''}${x === auj ? ' auj' : ''}" style="grid-column:${k + 1}" data-semaine="${x}" aria-label="${dateLongue(x)}${conge(x) ? `, ${e(conge(x))}` : ''} : ${du(l, k).length} à l’horaire"><b>${midi(x).getDate()}${conge(x) ? `<small class="nom-conge">${e(conge(x))}</small>` : ''}</b>${du(l, k).some((m) => m.rang > 3) ? `<em>+ ${du(l, k).filter((m) => m.rang > 3).length}</em>` : ''}</button>`).join('')}${l.filter((m) => m.rang < 4).map((m) => `<button type="button" class="mois-barre" ${m.a ? `data-mois="${e(m.a.id)}"` : `data-rdv-fiche="${e(m.rdv)}"`} title="${e(m.t)}" style="grid-row:${m.rang + 2};grid-column:${m.de + 1}/span ${m.long};--c:${e(m.c)}">${e(m.t)}</button>`).join('')}</div>`; }).join('')}</section>`;
}
function bacAPlanifier() {
  const l = S.chantiers.filter((c) => c.statut === 'a_planifier');
  if (estEquipe() || !l.length) return '';
  return `<section class="ui-card bac"><h2 class="ui-title">À planifier <em>${l.length}</em></h2><p class="aide">${vue === 'equipes' ? 'Glissez un chantier sur une journée, ou cliquez dessus.' : 'Cliquez sur un chantier pour le placer à l’horaire.'}</p><div>${l.map((c) => { const h = nombre(dans('budgets', 'chantier_id', c.id)[0]?.heures); return `<button type="button" draggable="true" data-chantier="${e(c.id)}"><b>${e(nomChantier(c))}</b><small>${h ? `${h} h prévues · environ ${dureeSuggeree(h)} j` : 'Durée à estimer'}</small></button>`; }).join('')}</div></section>`;
}

export function dessiner() {
  const jours = semaineDe(jour);
  peindre(zone, `<div class="tete"><div><h1>Calendrier</h1><p>${vue === 'jour' ? dateLongue(jour) : vue === 'mois' ? midi(jour).toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' }) : `${dateCourte(jours[0])} au ${dateCourte(jours[6])}`}</p></div>
      ${onglets([['jour', 'Jour'], ['semaine', 'Semaine'], ['mois', 'Mois'], ['equipes', 'Équipes']], vue, 'data-vue')}<div class="pas"><button type="button" class="rond" data-pas="-1" aria-label="Précédent">${ico('gauche')}</button><button type="button" class="ui-btn ui-btn-outline" data-pas="0">Aujourd’hui</button><button type="button" class="rond" data-pas="1" aria-label="Suivant">${ico('droite')}</button></div>
      ${estEquipe() ? '' : '<button type="button" class="ui-btn ui-btn-primary" data-ajouter>+ À l’horaire</button>'}</div>
    ${filtres()}${vue === 'mois' ? mois() : vue === 'equipes' ? semaine() : horaire()}${bacAPlanifier()}`);
  lireMeteo();
}

// ---------- Pluie : on montre ce qui bouge avant de l'enregistrer ----------
function pluie(j) {
  const prevues = visibles().filter((a) => a.equipe_id && travaille(a, j) && chantierDe(a.chantier_id)?.statut !== 'termine'), equipes = [...new Set(prevues.map((a) => a.equipe_id))], m = meteo[j];
  const vivantes = visibles().filter((a) => a.equipe_id && chantierDe(a.chantier_id)?.statut !== 'termine');
  const f = fenetre(`<form class="kx-pipe-fiche">${enTete(`Décaler le ${dateLongue(j)}`)}<p>${m ? `${e(m.texte)}${m.mm ? `, ${m.mm} mm prévus` : ''}${m.rafales ? `, rafales de ${m.rafales} km/h` : ''}. ` : ''}Le travail de cette journée passe au jour travaillé suivant. Seuls les chantiers bousculés bougent.</p>
    <fieldset class="kx-pipe-etapes"><legend>Équipes à décaler</legend>${equipes.map((q) => `<label><input type="checkbox" name="equipes" value="${e(q)}" checked><span>${e(equipeDe(q)?.nom)}</span></label>`).join('')}</fieldset><ul class="apercu"></ul><button type="submit">Décaler</button></form>`);
  const form = f.querySelector('form'), choisies = () => new FormData(form).getAll('equipes');
  const montrer = () => {
    const l = decaler(vivantes, j, choisies());
    f.querySelector('.apercu').innerHTML = l.map((x) => { const a = S.affectations.find((y) => y.id === x.id); return `<li><b>${e(titreDe(a))}</b><small>${dateCourte(a.debut)} au ${dateCourte(a.fin)} → ${dateCourte(x.debut)} au ${dateCourte(x.fin)}</small></li>`; }).join('') || '<li>Rien à décaler.</li>';
    f.querySelector('[type=submit]').disabled = !l.length;
  };
  form.onchange = montrer;
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const b = f.querySelector('[type=submit]');
    if (b.disabled) return;
    b.disabled = true;
    const l = decaler(vivantes, j, choisies());
    const fait = await essayer(async () => {
      for (const x of l) {
        const a = await garder('affectations', x);
        if (a.chantier_id) await modifierChantier(a.chantier_id, (c) => ({ notes: [...(c.notes || []), { le: new Date().toISOString(), par: S.profil.nom, type: 'etape', texte: `Horaire décalé à cause de la météo du ${dateCourte(j)} : ${dateCourte(x.debut)} au ${dateCourte(x.fin)}` }] }));
      }
    }, 'Le décalage n’a pas pu être terminé. Vérifiez l’horaire.');
    f.close();
    if (!fait) await relire('affectations').catch(() => {});
    dessiner();
    if (fait) dire(`${l.length} chantier${l.length > 1 ? 's décalés' : ' décalé'}. Pensez à prévenir ${l.length > 1 ? 'les clients' : 'le client'}.`);
  };
  montrer();
}

// ---------- Glisser ----------
async function poser(ev, rang) {
  const boite = rang.getBoundingClientRect(), i = Math.max(0, Math.min(6, Math.floor(((ev.clientX - boite.left) / boite.width) * 7))), vise = semaineDe(jour)[i], equipe = rang.dataset.equipe || null, g = glisse;
  if (g.chantier) return planifier(g.chantier, null, { debut: vise, equipe_id: equipe });
  const a = S.affectations.find((x) => x.id === g.affectation), duree = Math.max(1, joursDe(a).length);
  let debut = plusJours(a.debut, ecartJours(g.depuis, vise));
  if (!a.fin_semaine && ferme(debut) && duree > 1) debut = ouvrable(debut, 1, false);
  const neuf = { id: a.id, equipe_id: equipe, debut, fin: ouvrable(debut, duree - 1, a.fin_semaine) };
  if (neuf.debut === a.debut && equipe === (a.equipe_id || null)) return;
  if (await essayer(async () => { await garder('affectations', neuf); await suivreEquipes(chantierDe(a.chantier_id)); })) { dessiner(); dire(enTrop({ ...a, ...neuf }) ? 'Déplacé, mais cette équipe a maintenant deux chantiers en même temps.' : 'Horaire déplacé.', enTrop({ ...a, ...neuf }) ? 'error' : 'success'); }
}

// Un toucher sur le calendrier ouvre le résumé complet : carte, équipe, client et les quatre actions
const quandRdv = (l) => `${dateLongue(l.relance_le)}${l.relance_heure ? ` · ${heureTexte(l.relance_heure)}${l.relance_fin > l.relance_heure ? ` à ${heureTexte(l.relance_fin)}` : ''}` : ''}`;
const numeroDe = (t) => String(t || '').replace(/[^\d+]/g, '');
const info = (titre, valeur, lien) => (valeur ? `<div class="resume-ligne"><small>${titre}</small>${lien ? `<a href="${e(lien)}">${e(valeur)}</a>` : `<b>${e(valeur)}</b>`}</div>` : '');
const infosClient = (x) => `<section><h4>Client</h4>${info('Nom', x.nom)}${info('Téléphone', x.telephone, x.telephone && `tel:${numeroDe(x.telephone)}`)}${info('Courriel', x.courriel, x.courriel && `mailto:${encodeURIComponent(x.courriel).replace('%40', '@')}`)}${info('Adresse', x.adresse)}</section>`;
const personne = (nom, detail) => `<div class="resume-personne"><b>${e(nom)}</b><small>${detail}</small></div>`;
const bulle = (nom, icone, href, neuf) => (href ? `<a href="${e(href)}"${neuf ? ' target="_blank" rel="noopener"' : ''}><i>${ico(icone)}</i>${nom}</a>` : `<button type="button"${href === false ? ' data-ouvrir' : ' disabled'}><i>${ico(icone)}</i>${nom}</button>`);
const bulles = (x, lieu, derniere) => `<nav class="resume-bulles">${bulle('Appeler', 'telephone', x.telephone && `tel:${numeroDe(x.telephone)}`)}${bulle('Texto', 'bulle', x.telephone && `sms:${numeroDe(x.telephone)}`)}${bulle('Itinéraire', 'boussole', (lieu.adresse || lieu.lat) && lienItineraire(lieu), true)}${derniere}</nav>`;

function resume(titre, contenu, lieu) {
  const situable = lieu.adresse || lieu.lat;
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete(titre)}${situable ? '<div class="resume-carte"><p>Chargement de la carte…</p></div>' : ''}${contenu}</div>`, 'petite resume-rdv');
  if (!situable) return f;
  const boite = f.querySelector('.resume-carte');
  let vue = null, ferme = false;
  const retirer = (v) => { try { v?.remove(); } catch (x) { console.warn(x); } }; // fermée avant la fin du chargement, la carte peut refuser
  f.addEventListener('close', () => { ferme = true; retirer(vue); });
  miniCarte(boite, lieu).then((v) => { vue = v; if (ferme) retirer(v); else boite.querySelector('p')?.remove(); }, () => { boite.classList.add('sans'); boite.innerHTML = '<p>Carte non disponible pour cette adresse.</p>'; });
  return f;
}

function voirRdv(id) {
  const l = (S.leads || []).find((x) => x.id === id);
  if (!l) return;
  const note = [...(l.historique || [])].reverse().find((h) => h.type === 'note' && h.texte)?.texte || '';
  const f = resume(nomRdv(l), `<p><b>${quandRdv(l)}</b></p>
    <section><h4>Représentant</h4>${qui(l) ? personne(qui(l), 'Responsable du rendez-vous') : '<p>Personne n’est encore choisi.</p>'}</section>
    ${infosClient({ nom: [l.contact, l.entreprise].filter((v, i, t) => v && t.indexOf(v) === i).join(' · '), telephone: l.telephone, courriel: l.courriel, adresse: l.adresse })}
    ${note ? `<section><h4>Dernière note</h4><p>${e(note.slice(0, 300))}</p></section>` : ''}
    ${bulles(l, l, bulle('Fiche', 'personne', false))}`, l);
  f.querySelector('[data-ouvrir]').onclick = () => { f.close(); outils.aller('tab-pipeline', l.id); };
}

// Depuis quand : le pointage ouvert d’abord, sinon les heures déjà faites sur ce chantier
function equipeSurPlace(a, c) {
  const q = equipeDe(a.equipe_id), sur = presents(c.id);
  const ids = [...new Set([...membresDe(a.equipe_id).map((x) => x.id), ...sur.map((h) => h.employe_id)])];
  const gens = ids.map((id) => {
    const x = employeDe(id), h = sur.find((p) => p.employe_id === id), faites = somme(dans('heures', 'chantier_id', c.id).filter((p) => p.employe_id === id), heuresDe);
    const depuis = h && (ymd(new Date(h.debut)) === ymd() ? heureCourte(h.debut) : `${dateCourte(ymd(new Date(h.debut)))} à ${heureCourte(h.debut)}`);
    return personne(x?.nom || 'Employé', h ? `<span class="etat bon"><i class="vivant"></i>Sur place</span> depuis ${depuis} · ${chrono(h)}` : faites ? `${heuresTexte(faites)} sur ce chantier` : 'Pas encore pointé');
  });
  return `<section><h4>${e(q?.nom || 'Équipe à choisir')}</h4>${gens.join('') || `<p>${q?.sous_traitant ? 'Sous-traitant.' : 'Aucun employé dans cette équipe.'}</p>`}</section>`;
}

function voirAffectation(id) {
  const a = S.affectations.find((x) => x.id === id), c = chantierDe(a.chantier_id);
  if (!c) { if (!estEquipe()) planifier(null, a); return; }
  const client = c.client || {};
  const f = resume(nomChantier(c), `<p><b>${dateLongue(a.debut)}${a.fin !== a.debut ? ` au ${dateLongue(a.fin)}` : ''}${a.heure_debut ? ` · ${heureTexte(a.heure_debut)}` : ''}</b></p>${a.note ? `<p>${e(a.note)}</p>` : ''}${enTrop(a) ? `<p class="bandeau">${e(motConflit(a))}</p>` : ''}
    ${equipeSurPlace(a, c)}
    ${infosClient({ nom: client.nom, telephone: client.telephone, courriel: client.courriel, adresse: c.adresse })}
    ${estEquipe() ? '' : '<button type="button" class="ui-btn ui-btn-outline" data-modifier>Changer l’horaire</button>'}
    ${bulles(client, c, estVendeur() ? bulle('Courriel', 'courriel', client.courriel && `mailto:${encodeURIComponent(client.courriel).replace('%40', '@')}`) : bulle('Chantier', 'maison', false))}`, c);
  if (f.querySelector('[data-ouvrir]')) f.querySelector('[data-ouvrir]').onclick = () => { f.close(); outils.ouvrirChantier(c.id); };
  if (f.querySelector('[data-modifier]')) f.querySelector('[data-modifier]').onclick = () => { f.close(); planifier(null, a); };
}

export function demarrer(fournis) {
  outils = fournis;
  if (estEquipe()) jour = ymd();
  zone.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.vue) { vue = d.vue; return dessiner(); }
    if (d.pas) { const n = Number(d.pas); jour = !n ? ymd() : vue === 'mois' ? ymd(new Date(midi(jour).getFullYear(), midi(jour).getMonth() + n, 1, 12)) : plusJours(jour, vue === 'jour' ? n : n * 7); return dessiner(); }
    if (d.jour) { jour = d.jour; vue = 'jour'; return dessiner(); }
    if (d.semaine) { jour = d.semaine; vue = 'semaine'; return dessiner(); }
    if (d.pluie) return pluie(d.pluie);
    // Un projet du mois mène à la fiche du client ; sans fiche, à son résumé
    if (d.rdvFiche) return estEquipe() ? voirRdv(d.rdvFiche) : outils.aller('tab-pipeline', d.rdvFiche);
    if (d.mois) { const c = chantierDe(S.affectations.find((a) => a.id === d.mois)?.chantier_id), fiche = !estEquipe() && c?.lead_id && (S.leads || []).find((l) => l.id === c.lead_id); return fiche ? outils.aller('tab-pipeline', fiche.id) : voirAffectation(d.mois); }
    if (d.rdv) return voirRdv(d.rdv);
    if (d.affectation) return voirAffectation(d.affectation);
    if (d.chantier) return planifier(d.chantier);
    if ('ajouter' in d) return planifier(null, null, { debut: jour >= ymd() ? jour : ymd() });
    if ('equipes' in d) return outils.aller('p-equipe');
  });
  zone.addEventListener('change', (ev) => {
    const k = ev.target.dataset.voir;
    if (!k) return;
    if (ev.target.checked) caches.delete(k); else caches.add(k);
    try { localStorage.setItem(CLE, JSON.stringify([...caches])); } catch (x) { console.warn(x); }
    dessiner();
    zone.querySelector(`[data-voir="${k}"]`)?.focus();
  });
  zone.addEventListener('dragstart', (ev) => {
    const b = ev.target.closest('[data-affectation], [data-chantier]');
    if (!b) return;
    glisse = b.dataset.chantier ? { chantier: b.dataset.chantier } : { affectation: b.dataset.affectation, depuis: b.dataset.depuis };
    if (!glisse.chantier) { const r = b.getBoundingClientRect(), long = Number(b.style.gridColumnEnd.replace(/\D/g, '')) || 1; glisse.depuis = plusJours(b.dataset.depuis, Math.min(long - 1, Math.max(0, Math.floor(((ev.clientX - r.left) / r.width) * long)))); }
    ev.dataTransfer.setData('text/plain', 'horaire');
    setTimeout(() => zone.classList.add('glisse'));
  });
  zone.addEventListener('dragover', (ev) => { if (glisse && ev.target.closest('.cal-jours[data-equipe]')) ev.preventDefault(); });
  zone.addEventListener('drop', (ev) => { const r = ev.target.closest('.cal-jours[data-equipe]'); if (!r || !glisse) return; ev.preventDefault(); poser(ev, r); glisse = null; zone.classList.remove('glisse'); });
  zone.addEventListener('dragend', () => { glisse = null; zone.classList.remove('glisse'); });
  let large = innerWidth < 768;
  addEventListener('resize', () => { if (large !== innerWidth < 768) { large = innerWidth < 768; if (zone.checkVisibility()) dessiner(); } });
}
export const monEquipe = () => moi()?.equipe_id;
