// Calendrier des équipes : la semaine, le mois, la pluie. Une barre se glisse d'un jour ou d'une équipe à l'autre.
import { ymd, plusJours, ecartJours, semaineDe, debutSemaine, midi, dateCourte, dateLongue, heureTexte, travaille, joursDe, ouvrable, decaler, enConflit, resumerMeteo, ferme, conge, nombre } from './calcul.js';
import { $, e, ico, dire, essayer, fenetre, enTete, peindre, onglets, vide } from './outils.js';
import { S, garder, relire, chantierDe, equipeDe, dans, nomChantier, membresDe, presents, estEquipe as estTerrain, estVendeur, moi, modifierChantier, suivreEquipes } from './donnees.js';
// L'équipe et le vendeur regardent l'horaire ; le bureau le change
const estEquipe = () => estTerrain() || estVendeur();
import { planifier, dureeSuggeree, lienItineraire } from './chantiers.js';

export const tables = ['affectations', 'chantiers', 'equipes', 'employes', 'heures', 'budgets', 'leads'];
let outils = {}, vue = 'semaine', jour = ymd(), glisse = null, meteo = {}, ville = '', meteoLe = 0, passes = false;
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
const tousRdv = () => (estTerrain() ? [] : (S.leads || []).filter((l) => l.activite === 'Rencontre' && l.relance_le && l.etape !== 'perdu'));
const rdvLe = (j) => (caches.has('rdv') ? [] : tousRdv().filter((l) => l.relance_le === j).sort((a, b) => String(a.relance_heure || '').localeCompare(String(b.relance_heure || ''))));
const nomRdv = (l) => l.entreprise || l.contact || 'Client';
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
const caseMeteo = (j) => { const m = meteo[j]; return m ? `<span class="meteo ${m.genre}${m.rafales >= 60 ? ' vent' : ''}" title="${e(m.texte)}${m.rafales ? ` · rafales de ${m.rafales} km/h` : ''}">${ico(m.genre)}${m.degres === null ? '' : `${m.degres}°`}${m.mm ? ` · ${m.mm} mm` : ''}</span>` : ''; };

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
// Sur téléphone, la semaine se lit comme une liste
function agenda() {
  // La semaine en cours commence aujourd'hui : les jours passés restent à un clic
  const auj = ymd(), semaine = semaineDe(jour), cache = !passes && semaine.includes(auj) && semaine[0] < auj, jours = cache ? semaine.filter((j) => j >= auj) : semaine;
  return `<div class="agenda">${cache ? '<button type="button" class="ui-btn ui-btn-ghost" data-passes>Voir les jours passés</button>' : ''}${jours.map((j) => { const l = affichees().filter((a) => travaille(a, j)), r = rdvLe(j); return `<section class="ui-card${j === auj ? ' auj' : ''}"><h2>${midi(j).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric' })}${conge(j) ? `<small class="nom-conge">${e(conge(j))}</small>` : ''}${caseMeteo(j)}${meteo[j]?.genre === 'pluie' && j >= auj && l.length && !estEquipe() ? `<button type="button" data-pluie="${j}">Décaler</button>` : ''}</h2>${l.map((a) => `<button type="button" class="doc-lien" data-affectation="${e(a.id)}"><b><i class="point" style="--c:${e(equipeDe(a.equipe_id)?.couleur || '#9c998f')}"></i> ${e(titreDe(a))}</b><small>${e(equipeDe(a.equipe_id)?.nom || 'Équipe à choisir')}${a.heure_debut ? ` · ${heureTexte(a.heure_debut)}` : ''}${chantierDe(a.chantier_id)?.adresse ? ` · ${e(chantierDe(a.chantier_id).adresse)}` : ''}</small></button>`).join('') + r.map((x) => `<button type="button" class="doc-lien" data-rdv="${e(x.id)}"><b><i class="point" style="--c:#3b6fd4"></i> Rendez-vous : ${e(nomRdv(x))}</b><small>${e(detailRdv(x))}</small></button>`).join('') || `<p class="aide">${conge(j) ? 'Congé.' : 'Rien de prévu.'}</p>`}</section>`; }).join('')}</div>`;
}
function mois() {
  const premier = `${jour.slice(0, 7)}-01`, debut = debutSemaine(premier), auj = ymd(), cases = Array.from({ length: 42 }, (_, i) => plusJours(debut, i)).filter((j, i, t) => t[Math.floor(i / 7) * 7].slice(0, 7) <= jour.slice(0, 7));
  return `<section class="ui-card mois-grille">${['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'].map((d) => `<b class="mois-nom">${d}</b>`).join('')}${cases.map((j) => { const l = [...rdvLe(j).map((x) => ({ c: '#3b6fd4', t: nomRdv(x) })), ...affichees().filter((a) => travaille(a, j)).map((a) => ({ c: equipeDe(a.equipe_id)?.couleur || '#9c998f', t: titreDe(a) }))]; return `<button type="button" class="mois-jour${j.slice(0, 7) !== jour.slice(0, 7) ? ' hors' : ''}${j === auj ? ' auj' : ''}" data-semaine="${j}" aria-label="${dateLongue(j)}${conge(j) ? `, ${e(conge(j))}` : ''} : ${l.length} à l’horaire"><b>${midi(j).getDate()}${conge(j) ? `<small class="nom-conge">${e(conge(j))}</small>` : ''}</b>${l.slice(0, 3).map((x) => `<span style="--c:${e(x.c)}">${e(x.t)}</span>`).join('')}${l.length > 3 ? `<em>+ ${l.length - 3}</em>` : ''}</button>`; }).join('')}</section>`;
}
function bacAPlanifier() {
  const l = S.chantiers.filter((c) => c.statut === 'a_planifier');
  if (estEquipe() || !l.length) return '';
  return `<section class="ui-card bac"><h2 class="ui-title">À planifier <em>${l.length}</em></h2><p class="aide">Glissez un chantier sur une journée, ou cliquez dessus.</p><div>${l.map((c) => { const h = nombre(dans('budgets', 'chantier_id', c.id)[0]?.heures); return `<button type="button" draggable="true" data-chantier="${e(c.id)}"><b>${e(nomChantier(c))}</b><small>${h ? `${h} h prévues · environ ${dureeSuggeree(h)} j` : 'Durée à estimer'}</small></button>`; }).join('')}</div></section>`;
}

export function dessiner() {
  const jours = semaineDe(jour), telephone = innerWidth < 768;
  peindre(zone, `<div class="tete"><div><h1>Calendrier</h1><p>${vue === 'mois' ? midi(jour).toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' }) : `${dateCourte(jours[0])} au ${dateCourte(jours[6])}`}</p></div>
      ${onglets([['semaine', 'Semaine'], ['mois', 'Mois']], vue, 'data-vue')}<div class="pas"><button type="button" class="rond" data-pas="-1" aria-label="Précédent">${ico('gauche')}</button><button type="button" class="ui-btn ui-btn-outline" data-pas="0">Aujourd’hui</button><button type="button" class="rond" data-pas="1" aria-label="Suivant">${ico('droite')}</button></div>
      ${estEquipe() ? '' : '<button type="button" class="ui-btn ui-btn-primary" data-ajouter>+ À l’horaire</button>'}</div>
    ${filtres()}${vue === 'mois' ? mois() : telephone ? agenda() : semaine()}${bacAPlanifier()}`);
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

// Un rendez-vous s'ouvre d'abord en résumé : la fiche complète reste à un toucher
function voirRdv(id) {
  const l = (S.leads || []).find((x) => x.id === id);
  if (!l) return;
  const note = [...(l.historique || [])].reverse().find((h) => h.type === 'note' && h.texte)?.texte || '';
  const ligne = (titre, valeur) => (valeur ? `<p><small>${titre}</small><br><b>${e(valeur)}</b></p>` : '');
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete(nomRdv(l))}<p><b>${dateLongue(l.relance_le)}${l.relance_heure ? ` · ${heureTexte(l.relance_heure)}${l.relance_fin > l.relance_heure ? ` à ${heureTexte(l.relance_fin)}` : ''}` : ''}</b></p>
    ${ligne('Représentant', qui(l))}${ligne('Personne à rencontrer', l.contact !== l.entreprise ? l.contact : '')}${ligne('Téléphone', l.telephone)}${ligne('Courriel', l.courriel)}${ligne('Adresse', l.adresse)}${ligne('Dernière note', note.slice(0, 300))}
    <div class="kx-pipe-avenir">${l.telephone ? `<a class="ui-btn ui-btn-outline" href="tel:${e(String(l.telephone).replace(/[^\d+]/g, ''))}">${ico('telephone')} Appeler</a>` : ''}${l.adresse ? `<a class="ui-btn ui-btn-outline" href="${lienItineraire(l)}" target="_blank" rel="noopener">${ico('boussole')} Itinéraire</a>` : ''}<button type="button" class="ui-btn ui-btn-primary" data-fiche>Ouvrir la fiche</button></div></div>`, 'petite resume-rdv');
  f.querySelector('[data-fiche]').onclick = () => { f.close(); outils.aller('tab-pipeline', l.id); };
}

function voirAffectation(id) {
  const a = S.affectations.find((x) => x.id === id), c = chantierDe(a.chantier_id);
  if (!c) { if (!estEquipe()) planifier(null, a); return; }
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete(nomChantier(c))}<p>${e(c.adresse || 'Aucune adresse')}</p><p><b>${e(equipeDe(a.equipe_id)?.nom || 'Équipe à choisir')}</b> · ${dateLongue(a.debut)}${a.fin !== a.debut ? ` au ${dateLongue(a.fin)}` : ''}${a.heure_debut ? ` · ${heureTexte(a.heure_debut)}` : ''}</p>${a.note ? `<p>${e(a.note)}</p>` : ''}${enTrop(a) ? `<p class="bandeau">${e(motConflit(a))}</p>` : ''}
    <div class="kx-pipe-avenir">${c.adresse ? `<a href="${lienItineraire(c)}" target="_blank" rel="noopener" class="ui-btn ui-btn-outline">${ico('boussole')} Itinéraire</a>` : ''}${estVendeur() ? '' : '<button type="button" class="ui-btn ui-btn-outline" data-chantier>Ouvrir le chantier</button>'}${estEquipe() ? '' : '<button type="button" class="ui-btn ui-btn-primary" data-modifier>Changer l’horaire</button>'}</div></div>`);
  if (f.querySelector('[data-chantier]')) f.querySelector('[data-chantier]').onclick = () => { f.close(); outils.ouvrirChantier(c.id); };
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
    if (d.pas) { const n = Number(d.pas); jour = !n ? ymd() : vue === 'mois' ? ymd(new Date(midi(jour).getFullYear(), midi(jour).getMonth() + n, 1, 12)) : plusJours(jour, n * 7); return dessiner(); }
    if ('passes' in d) { passes = true; return dessiner(); }
    if (d.semaine) { jour = d.semaine; vue = 'semaine'; return dessiner(); }
    if (d.pluie) return pluie(d.pluie);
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
