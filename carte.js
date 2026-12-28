// Carte : où est chaque chantier, quelle équipe y est, depuis combien de temps. La liste marche même sans la carte.
import { ymd, semaineDe, dateCourte, heuresDe, heuresTexte, travaille, nombre, somme } from './calcul.js';
import { $, e, ico, dire, essayer, confirmer, onglets, tel, vide } from './outils.js';
import { S, chantierDe, employeDe, equipeDe, dans, nomChantier, presents, estEquipe, moi, modifierChantier, nomStatut } from './donnees.js';
import { chercherAdresse } from './base.js';
import { affectationsDe, equipesDe, joursPrevus, rangJour, lienItineraire, pastilleEquipe } from './chantiers.js';
import { chrono, heureCourte, arreter } from './heures.js';

export const tables = ['chantiers', 'affectations', 'equipes', 'employes', 'heures', 'budgets'];
const zone = $('p-carte'), GRIS = '#8d8a80';
// Fond de carte libre : OpenFreeMap (données OpenStreetMap), sans clé ; bibliothèque MapLibre, version figée et vérifiée
const LIB = 'https://cdn.jsdelivr.net/npm/maplibre-gl@5.9.0/dist/maplibre-gl';
const SIGNATURES = { js: 'sha384-81ppUWZZO+pveTPk4qU9cZuScEFULHfuOMHVJHFZ7xVBlWQTG1zsPrVIMGAl1WMb', css: 'sha384-gNYNsUmuZqDYiT3gbirWTV5K7rt71RoveS/yXAaU09d4ZUmeDVTD3XoqB6uJAIFR' };
const style = () => `https://tiles.openfreemap.org/styles/${document.documentElement.classList.contains('dark') ? 'dark' : 'liberty'}`;
let outils = {}, carte = null, chargement = null, styleMis = '', reperes = new Map(), filtre = 'jour', vue = 'chantiers', equipe = '', choisi = null, aPlacer = null, cadre = '';

// ---------- Ce qui se passe sur chaque chantier ----------
function situation(c) {
  const auj = ymd(), sur = presents(c.id).sort((a, b) => new Date(a.debut) - new Date(b.debut)), prevues = affectationsDe(c).filter((a) => travaille(a, auj)), jours = joursPrevus(c);
  const presentes = [...new Set(sur.map((h) => employeDe(h.employe_id)?.equipe_id).filter(Boolean))].map(equipeDe).filter(Boolean);
  const equipes = presentes.length ? presentes : prevues.length ? prevues.map((a) => equipeDe(a.equipe_id)).filter(Boolean) : equipesDe(c);
  return { c, sur, prevues, equipes, jours, total: somme(dans('heures', 'chantier_id', c.id), heuresDe), budget: nombre(dans('budgets', 'chantier_id', c.id)[0]?.heures), couleur: equipes[0]?.couleur || GRIS };
}
const FILTRES = { jour: (s) => s.sur.length || s.prevues.length, semaine: (s) => { const j = semaineDe(ymd()); return s.sur.length || s.jours.some((x) => j.includes(x)); }, tous: (s) => s.c.statut !== 'termine' };
const visibles = () => S.chantiers.filter((c) => c.statut !== 'annule').map(situation).filter((s) => FILTRES[filtre](s) && (!equipe || s.equipes.some((q) => q.id === equipe)))
  .sort((a, b) => b.sur.length - a.sur.length || (a.jours[0] || '9').localeCompare(b.jours[0] || '9'));

function ligneDuree(s) {
  const fin = s.jours.at(-1), rang = rangJour(s.c), heures = s.total ? `${heuresTexte(s.total)}${s.budget ? ` sur ${heuresTexte(s.budget)} prévues` : ' au total'}` : '';
  return [rang, fin && fin >= ymd() ? `se termine le ${dateCourte(fin)}` : '', heures].filter(Boolean).join(' · ');
}
const presence = (s) => (s.sur.length ? `<span class="etat bon"><i class="vivant"></i>${s.sur.length} sur place</span> depuis ${heureCourte(s.sur[0].debut)} · ${chrono(s.sur[0])}` : s.prevues.length ? `<span class="etat attention">Prévue, personne de pointé</span>` : `<span class="etat">${nomStatut(s.c.statut)}</span>${s.jours[0] > ymd() ? ` commence le ${dateCourte(s.jours.find((j) => j > ymd()))}` : ''}`);
function carteChantier(s) {
  const numero = tel(s.c.client?.telephone), ouvert = choisi === s.c.id;
  return `<article class="lieu${ouvert ? ' on' : ''}" style="--c:${e(s.couleur)}"><button type="button" data-lieu="${e(s.c.id)}" aria-expanded="${ouvert}"><b>${e(nomChantier(s.c))}</b><small>${e(s.c.adresse || 'Aucune adresse')}</small><span class="equipes">${s.equipes.map(pastilleEquipe).join('') || '<span class="equipe"><i class="point"></i>Équipe à choisir</span>'}</span><p>${presence(s)}</p><small>${ligneDuree(s)}</small></button>
    ${ouvert ? `<div class="lieu-plus">${s.sur.map((h) => `<div class="rang"><span>${e(employeDe(h.employe_id)?.nom || '')}</span><span>${heureCourte(h.debut)} · ${chrono(h)}</span></div>`).join('')}<div class="kx-pipe-avenir">${s.c.adresse || s.c.lat ? `<a class="ui-btn ui-btn-outline" href="${lienItineraire(s.c)}" target="_blank" rel="noopener">${ico('boussole')} Itinéraire</a>` : ''}${numero ? `<a class="ui-btn ui-btn-outline" href="tel:${e(numero)}">${ico('telephone')} Client</a>` : ''}<button type="button" class="ui-btn ui-btn-outline" data-ouvrir="${e(s.c.id)}">Ouvrir le chantier</button></div></div>` : ''}
    ${!s.c.lat && !estEquipe() ? `<button type="button" class="placer" data-placer="${e(s.c.id)}">${aPlacer === s.c.id ? 'Cliquez à l’endroit voulu sur la carte' : 'Placer sur la carte'}</button>` : ''}</article>`;
}
// Un pointage resté ouvert sur un chantier fini ou annulé
const clos = (id) => ({ termine: 'terminé', annule: 'annulé' }[chantierDe(id)?.statut] || '');
// Vue par équipe : où est-elle maintenant ?
function carteEquipe(q) {
  const gens = S.employes.filter((x) => x.equipe_id === q.id && x.actif !== false), pointes = gens.map((x) => S.heures.find((h) => !h.fin && h.employe_id === x.id)).filter(Boolean).sort((a, b) => new Date(a.debut) - new Date(b.debut));
  const par = new Map();
  for (const h of pointes) par.set(h.chantier_id, [...(par.get(h.chantier_id) || []), h]);
  const prevu = S.affectations.filter((a) => a.equipe_id === q.id && travaille(a, ymd()) && chantierDe(a.chantier_id));
  return `<article class="lieu" style="--c:${e(q.couleur)}"><div class="corps"><b><i class="point" style="--c:${e(q.couleur)}"></i> ${e(q.nom)}</b><small>${gens.map((x) => e(x.nom.split(' ')[0])).join(', ') || 'Aucun membre'}</small>
    ${[...par].map(([id, l]) => `<button type="button" class="doc-lien" data-lieu="${e(id || '')}"><b>${e(id ? nomChantier(chantierDe(id)) : 'Hors chantier')}${clos(id) ? ` · chantier ${clos(id)}` : ''}</b><small>${l.length} sur ${gens.length} · depuis ${heureCourte(l[0].debut)} · ${chrono(l[0])}</small></button>${clos(id) && !estEquipe() ? l.map((h) => `<button type="button" class="ui-btn ui-btn-outline" data-arreter="${e(h.id)}">Arrêter le pointage de ${e((employeDe(h.employe_id)?.nom || '').split(' ')[0])}</button>`).join('') : ''}`).join('') || `<p>${prevu.length ? `<span class="etat attention">Personne de pointé</span> prévue sur ${e(nomChantier(chantierDe(prevu[0].chantier_id)))}` : '<span class="etat">Libre aujourd’hui</span>'}</p>`}</div></article>`;
}
// Trajet du jour dans l'ordre de l'horaire : au plus dix arrêts dans un lien
function trajet() {
  const arrets = visibles().filter((s) => s.c.lat || s.c.adresse).slice(0, 10).map((s) => (s.c.lat ? `${Number(s.c.lat)},${Number(s.c.lng)}` : String(s.c.adresse).replaceAll('|', ' ')));
  return arrets.length > 1 ? `https://www.google.com/maps/dir/?${new URLSearchParams({ api: 1, destination: arrets.at(-1), waypoints: arrets.slice(0, -1).join('|') })}` : '';
}

// Une adresse tapée sans choisir de suggestion (ou importée) n'a pas de position : on la cherche, une fois.
// On ne place que si le numéro, la rue et la ville concordent ; sinon « Placer sur la carte » reste là.
const simple = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9,]+/g, ' ');
export function bonneAdresse(tapee, trouvees) {
  const [rue, reste = ''] = simple(tapee).split(',').map((x) => x.trim()), ville = reste.replace(/ ?\b[a-z]\d[a-z] ?\d[a-z]\d\b/, '').replace(/ (qc|quebec)$/, '').trim(), numero = rue.match(/^\d+/)?.[0];
  const mots = rue.split(' ').filter((m) => m.length > 2 && !/^(\d+|rue|avenue|ave|boulevard|boul|chemin|rang|route|place|des|les)$/.test(m));
  if (!numero || !mots.length) return null;
  const bonnes = trouvees.filter((a) => { const x = ` ${simple(a.nom).replaceAll(',', ' ')} `; return x.startsWith(` ${numero} `) && mots.every((m) => x.includes(` ${m} `)) && (!ville || x.includes(` ${ville} `)); });
  // Le service répond parfois deux fois la même adresse, à quelques mètres près
  return bonnes.every((a) => Math.abs(a.lat - bonnes[0].lat) < 0.003 && Math.abs(a.lng - bonnes[0].lng) < 0.003) ? bonnes[0] || null : null;
}
const cherchees = new Set();
async function situer() {
  if (estEquipe() || S.horsLigne) return;
  for (const c of S.chantiers.filter((x) => !x.lat && x.adresse && x.statut !== 'annule')) {
    const cle = `${c.id} ${c.adresse}`;
    if (cherchees.has(cle)) continue;
    cherchees.add(cle);
    try {
      const a = bonneAdresse(c.adresse, await chercherAdresse(c.adresse));
      if (a) { await modifierChantier(c.id, () => ({ lat: a.lat, lng: a.lng })); dessiner(); }
    } catch (x) { console.warn(x); }
  }
}
export function dessiner() {
  situer();
  const l = visibles(), dehors = S.chantiers.filter((c) => presents(c.id).length).length, lien = equipe || estEquipe() ? trajet() : '';
  if (!$('carte')) zone.innerHTML = `<div class="tete" id="carte-tete"></div><div class="carte-page"><div id="carte" role="application" aria-label="Carte des chantiers"><p class="aide">Chargement de la carte…</p></div><div id="carte-liste"></div></div>`;
  $('carte-tete').innerHTML = `<div><h1>Carte des équipes</h1><p>${somme(S.chantiers, (c) => presents(c.id).length)} personnes sur ${dehors} chantier${dehors > 1 ? 's' : ''} en ce moment</p></div>${onglets([['jour', 'Aujourd’hui'], ['semaine', 'Semaine'], ['tous', 'Tous']], filtre, 'data-filtre')}
    ${S.equipes.length ? `<select class="ui-input" id="carte-equipe" aria-label="Équipe"><option value="">Toutes les équipes</option>${S.equipes.filter((q) => q.actif !== false).map((q) => `<option value="${e(q.id)}"${q.id === equipe ? ' selected' : ''}>${e(q.nom)}</option>`).join('')}</select>` : ''}${lien ? `<a class="ui-btn ui-btn-outline" href="${e(lien)}" target="_blank" rel="noopener">${ico('boussole')} Trajet complet</a>` : ''}`;
  const haut = $('carte-liste').scrollTop;
  $('carte-liste').innerHTML = `${onglets([['chantiers', `Chantiers (${l.length})`], ['equipes', 'Équipes']], vue, 'data-vue')}${vue === 'equipes' ? S.equipes.filter((q) => q.actif !== false && (!equipe || q.id === equipe)).map(carteEquipe).join('') || vide('Aucune équipe.') : l.map(carteChantier).join('') || vide(filtre === 'jour' ? 'Aucun chantier aujourd’hui.' : 'Aucun chantier à montrer.')}`;
  $('carte-liste').scrollTop = haut;
  preparer().then((pret) => { if (pret) placer(visibles()); });
}

// ---------- La carte ----------
// Les noms de lieux en français quand ils existent ; les numéros de route ne changent pas
const enFrancais = (vue = carte) => { for (const c of vue.getStyle().layers) if (JSON.stringify(c.layout?.['text-field'] || '').includes('name')) vue.setLayoutProperty(c.id, 'text-field', ['coalesce', ['get', 'name:fr'], ['get', 'name']]); };
const ajouter = (balise, champs) => new Promise((ok, non) => { const x = Object.assign(document.createElement(balise), champs, { crossOrigin: 'anonymous', onload: ok, onerror: () => non(new Error('Carte injoignable')) }); document.head.append(x); });
// La bibliothèque de carte ne se télécharge qu’une fois
let librairie = null;
const bibliotheque = () => (librairie ||= Promise.all([ajouter('link', { rel: 'stylesheet', href: `${LIB}.css`, integrity: SIGNATURES.css }), ajouter('script', { src: `${LIB}.js`, integrity: SIGNATURES.js })]).catch((x) => { librairie = null; throw x; }));

// Petite carte d’un seul endroit, pour le résumé du calendrier
export async function miniCarte(boite, lieu) {
  let { lat, lng } = lieu;
  if (!lat || !lng) [{ lat, lng } = {}] = await chercherAdresse(lieu.adresse);
  if (!lat || !lng) throw new Error('Adresse introuvable');
  await bibliotheque();
  const m = window.maplibregl, point = [Number(lng), Number(lat)], vue = new m.Map({ container: boite, style: style(), center: point, zoom: 14, interactive: false, attributionControl: { compact: true } });
  new m.Marker().setLngLat(point).addTo(vue);
  vue.on('style.load', () => enFrancais(vue));
  vue.once('load', () => boite.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')); // la mention reste derrière le « i »
  return vue;
}

function preparer() {
  chargement ||= (async () => {
    try {
      await bibliotheque();
      const boite = $('carte');
      boite.innerHTML = '';
      const m = window.maplibregl;
      carte = new m.Map({ container: boite, style: styleMis = style(), center: [-73.5, 45.5], zoom: 8, attributionControl: { compact: true }, cooperativeGestures: matchMedia('(hover: none)').matches, dragRotate: false, pitchWithRotate: false,
        locale: { 'NavigationControl.ZoomIn': 'Agrandir', 'NavigationControl.ZoomOut': 'Réduire', 'GeolocateControl.FindMyLocation': 'Me situer', 'CooperativeGesturesHandler.MobileHelpText': 'Utilisez deux doigts pour bouger la carte' } });
      carte.addControl(new m.NavigationControl({ showCompass: false }), 'top-right');
      carte.on('click', (ev) => poserIci(ev.lngLat));
      carte.on('style.load', () => enFrancais()); // aussi après un changement de mode clair ou sombre
      new ResizeObserver(() => carte.resize()).observe(boite);
      await new Promise((ok) => carte.once('style.load', ok));
      return true;
    } catch (x) {
      console.warn(x);
      $('carte').innerHTML = '<div class="vide"><p>La carte ne peut pas s’afficher ici. La liste, elle, reste à jour.</p></div>';
      chargement = null; carte = null;
      return false;
    }
  })();
  return chargement;
}
function placer(l) {
  if (!carte) return;
  if (styleMis !== style()) carte.setStyle(styleMis = style());
  const places = l.filter((s) => s.c.lat && s.c.lng), gardes = new Set(places.map((s) => s.c.id));
  for (const [id, r] of reperes) if (!gardes.has(id)) { r.remove(); reperes.delete(id); }
  for (const s of places) {
    let r = reperes.get(s.c.id);
    if (!r) {
      const el = document.createElement('button');
      el.type = 'button';
      el.onclick = (ev) => { ev.stopPropagation(); choisir(s.c.id, false); };
      r = new window.maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([Number(s.c.lng), Number(s.c.lat)]).addTo(carte);
      reperes.set(s.c.id, r);
    }
    r.setLngLat([Number(s.c.lng), Number(s.c.lat)]);
    const el = r.getElement();
    el.className = `repere maplibregl-marker maplibregl-marker-anchor-bottom${s.sur.length ? ' present' : ''}${s.c.id === choisi ? ' on' : ''}`;
    el.style.setProperty('--c', s.couleur);
    el.setAttribute('aria-label', `${nomChantier(s.c)}, ${s.equipes.map((q) => q.nom).join(', ') || 'sans équipe'}${s.sur.length ? `, ${s.sur.length} sur place` : ''}`);
    el.innerHTML = `<span><i></i>${e(s.equipes[0]?.nom || nomChantier(s.c))}${s.sur.length ? `<b>${s.sur.length}</b>` : ''}</span>`;
  }
  // On recadre seulement quand la sélection change, jamais pendant qu'on regarde
  const nouveau = [filtre, equipe, places.length].join();
  if (nouveau === cadre || !places.length) return;
  cadre = nouveau;
  const bornes = new window.maplibregl.LngLatBounds();
  places.forEach((s) => bornes.extend([Number(s.c.lng), Number(s.c.lat)]));
  carte.fitBounds(bornes, { padding: innerWidth < 768 ? { top: 70, bottom: 40, left: 95, right: 95 } : { top: 80, bottom: 60, left: 110, right: 110 }, maxZoom: 13, duration: 0 });
}
function choisir(id, centrer = true) {
  choisi = choisi === id && centrer ? null : id; vue = 'chantiers';
  const c = chantierDe(id);
  if (c && !visibles().some((s) => s.c.id === id)) { filtre = 'tous'; equipe = ''; }
  dessiner();
  if (centrer && choisi && carte && c?.lat) carte.easeTo({ center: [Number(c.lng), Number(c.lat)], zoom: Math.max(carte.getZoom(), 12), duration: 500 });
  if (!centrer) $('carte-liste').querySelector('.lieu.on')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// Adresse introuvable : on place le chantier à la main
async function poserIci({ lng, lat }) {
  const c = aPlacer && chantierDe(aPlacer);
  if (!c) return;
  aPlacer = null;
  zone.classList.remove('placement');
  if (await confirmer('Placer le chantier ici ?', `« ${nomChantier(c)} » apparaîtra à cet endroit sur la carte.`, 'Placer ici')) await essayer(async () => { await modifierChantier(c.id, () => ({ lat, lng })); dire('Chantier placé sur la carte.'); });
  dessiner();
}
export async function ouvrir(id) { if (id && chantierDe(id)) { choisi = id; if (!FILTRES[filtre](situation(chantierDe(id)))) filtre = 'tous'; } }

export function demarrer(fournis) {
  outils = fournis;
  if (estEquipe()) equipe = moi()?.equipe_id || '';
  zone.addEventListener('change', (ev) => { if (ev.target.id === 'carte-equipe') { equipe = ev.target.value; dessiner(); } });
  zone.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.filtre) { filtre = d.filtre; return dessiner(); }
    if (d.vue) { vue = d.vue; return dessiner(); }
    if (d.ouvrir) return outils.ouvrirChantier(d.ouvrir);
    if (d.arreter) { const h = S.heures.find((x) => String(x.id) === d.arreter && !x.fin); return h && arreter(h); }
    if (d.lieu) return choisir(d.lieu);
    if (d.placer) {
      if (!carte) return dire('La carte n’est pas disponible : inscrivez plutôt l’adresse dans la fiche du chantier.', 'error');
      aPlacer = aPlacer === d.placer ? null : d.placer;
      zone.classList.toggle('placement', Boolean(aPlacer));
      dessiner();
      if (aPlacer) $('carte').scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  });
}
