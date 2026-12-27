// Courriel : une vraie boîte. Dossiers, conversations, réponse et transfert dans la page.
// L'envoi passe par le Gmail relié ; sans Gmail, la fenêtre habituelle ouvre la messagerie de la personne.
import { dateCourte } from './calcul.js';
import { $, e, ico, initiales, essayer, confirmer, dire } from './outils.js';
import { S, relire } from './donnees.js';

export const tables = ['courriels', 'leads'];
const DOSSIERS = [['recus', 'Réception'], ['envoyes', 'Envoyés'], ['archives', 'Archivés']];
let outils = null, dossier = 'recus', ouverte = null, cherche = '', redige = null;
const deplies = new Set();
export const demarrer = (o) => { outils = o; };
export const nonLus = () => (S.courriels || []).filter((m) => m.sens === 'recu' && !m.lu && !m.archive).length;

const nomDe = (l) => l?.entreprise || l?.contact || '';
const client = (id) => S.leads.find((x) => x.id === id);
const moment = (m) => {
  const h = new Date(m.cree_le).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
  return new Date(m.cree_le).toDateString() === new Date().toDateString() ? h : dateCourte(m.cree_le.slice(0, 10));
};
function conversations() {
  const c = new Map();
  for (const m of [...S.courriels].sort((a, b) => String(a.cree_le).localeCompare(String(b.cree_le)))) {
    const cle = m.lead_id || (m.sens === 'recu' ? m.de : m.a);
    if (!c.has(cle)) c.set(cle, []);
    c.get(cle).push(m);
  }
  return [...c].sort((a, b) => String(b[1].at(-1).cree_le).localeCompare(String(a[1].at(-1).cree_le)));
}
const rangee = ([, ms], d) => (d === 'archives' ? ms.every((m) => m.archive) : !ms.every((m) => m.archive) && ms.some((m) => !m.archive && m.sens === (d === 'recus' ? 'recu' : 'envoye')));
const quiDe = ([cle, ms]) => nomDe(client(ms.at(-1).lead_id)) || cle;
const visibles = () => {
  const q = cherche.trim().toLowerCase();
  return conversations().filter((c) => rangee(c, dossier) && (!q || `${quiDe(c)} ${c[1].map((m) => `${m.de} ${m.a} ${m.objet} ${m.texte}`).join(' ')}`.toLowerCase().includes(q)));
};

export function rendre() { return essayer(async () => { await relire(...tables); dessiner(); }, 'Vos courriels ne s’affichent pas. Vérifiez votre connexion et réessayez.'); }

export function dessiner() {
  const zone = $('p-courriels'), choisie = ouverte && conversations().find(([k]) => k === ouverte);
  zone.onclick = clic; zone.oninput = saisie; zone.onchange = changement; zone.onsubmit = envoyerForm;
  zone.innerHTML = `<div class="kx-boite">
    <nav class="kx-dossiers"><button type="button" class="kx-mail-neuf" data-nouveau>+ Nouveau courriel</button>
      ${DOSSIERS.map(([c, n]) => { const k = c === 'recus' ? nonLus() : 0; return `<button type="button" data-dossier="${c}" class="${c === dossier ? 'choisi' : ''}">${n}${k ? `<i class="pastille">${k}</i>` : ''}</button>`; }).join('')}</nav>
    <div class="kx-boite-corps">${redige?.neuf ? composeur() : choisie ? conversation(choisie) : liste()}</div></div>`;
}

function liste() {
  const l = visibles();
  return `<input type="search" data-cherche placeholder="Chercher un courriel" aria-label="Chercher un courriel" value="${e(cherche)}">
    <div class="kx-mail-liste">${rangees(l)}</div>`;
}
const rangees = (l) => l.map((c) => {
  const [k, ms] = c, d = ms.at(-1), neufs = ms.filter((m) => m.sens === 'recu' && !m.lu).length;
  return `<button type="button" data-conv="${e(k)}" class="${neufs ? 'neuve' : ''}"><b>${e(quiDe(c))}${ms.length > 1 ? ` <em>${ms.length}</em>` : ''}</b><span><strong>${e(d.objet)}</strong> — ${e(d.texte.slice(0, 120))}</span><small>${moment(d)}</small></button>`;
}).join('') || `<p class="aide">${cherche ? 'Aucun courriel ne correspond.' : dossier === 'recus' ? 'Aucune réponse de client pour l’instant.' : 'Rien ici pour l’instant.'}</p>`;

function conversation([cle, ms]) {
  const l = client(ms.at(-1).lead_id), toutes = visibles(), i = toutes.findIndex(([k]) => k === cle);
  const adresse = l?.courriel || (ms.at(-1).sens === 'recu' ? ms.at(-1).de : ms.at(-1).a);
  return `<div class="kx-outils-mail"><button type="button" data-retour>‹ Retour</button>
      <button type="button" data-ranger="${ms.every((m) => m.archive) ? 'sortir' : 'archiver'}">${ms.every((m) => m.archive) ? 'Sortir des archives' : 'Archiver'}</button>
      <button type="button" data-ranger="supprimer">Supprimer</button><button type="button" data-ranger="non_lu">Marquer non lu</button>
      ${i >= 0 ? `<span>${i + 1} de ${toutes.length}</span><button type="button" data-voisin="-1" aria-label="Précédent"${i ? '' : ' disabled'}>▲</button><button type="button" data-voisin="1" aria-label="Suivant"${i < toutes.length - 1 ? '' : ' disabled'}>▼</button>` : ''}</div>
    <h2 class="kx-sujet">${e(ms.at(-1).objet)}</h2>
    <div class="kx-fil-deux"><div class="kx-mail-fil">
      ${ms.map((m, k) => message(m, l, k === ms.length - 1 || deplies.has(m.id))).join('')}
      ${redige ? composeur() : '<div class="kx-repondre"><button type="button" data-repondre>↩ Répondre</button><button type="button" data-transferer>➦ Transférer</button></div>'}</div>
    <aside class="kx-fiche-mail"><h3>${e(nomDe(l) || adresse)}</h3>
      <p>${ico('courriel')} ${e(adresse)}</p>${l?.telephone ? `<p>${ico('telephone')} <a href="tel:${e(l.telephone.replace(/[^\d+]/g, ''))}">${e(l.telephone)}</a></p>` : ''}${l?.adresse ? `<p>${ico('epingle')} ${e(l.adresse)}</p>` : ''}
      ${l ? `<button type="button" data-fiche="${e(l.id)}">Voir la fiche</button><button type="button" data-fiche="${e(l.id)}">+ Ajouter une activité</button>` : '<p class="aide">Aucune fiche client n’a cette adresse.</p>'}</aside></div>`;
}
function message(m, l, ouvert) {
  const qui = m.sens === 'recu' ? nomDe(l) || m.de : m.par || 'Vous';
  return `<article class="${m.sens}${ouvert ? ' deplie' : ''}"><button type="button" data-deplier="${e(m.id)}"><i>${e(initiales(qui))}</i><b>${e(qui)}</b>${ouvert ? '' : `<span>${e(m.texte.slice(0, 140))}</span>`}<small>${moment(m)}</small></button>
    ${ouvert ? `<dl><div><dt>À :</dt><dd>${e(m.a)}</dd></div>${m.cc ? `<div><dt>Cc :</dt><dd>${e(m.cc)}</dd></div>` : ''}<div><dt>De :</dt><dd>${e(m.de)}</dd></div></dl><p>${e(m.texte)}</p>` : ''}</article>`;
}

function composeur() {
  const r = redige, p = r.prep;
  return `<form class="kx-composeur" novalidate><header><b>${r.titre}</b><button type="button" data-annuler aria-label="Fermer">✕</button></header>
    <label><span>De</span><output>${e(p.de || 'Gmail non relié')}</output></label>
    <label><span>À</span><input name="a" list="kx-clients" autocomplete="off" placeholder="Nom ou adresse courriel" value="${e(r.a)}"></label>
    <label><span>Cc</span><input name="cc" autocomplete="off" value="${e(r.cc)}"></label>
    <label><span>Objet</span><input name="objet" maxlength="200" value="${e(r.objet)}"></label>
    <div class="kx-composeur-outils">${p.modeles.length ? `<select name="modele" aria-label="Modèle"><option value="">Choisir un modèle</option>${p.modeles.map((m) => `<option value="${m.cle}"${m.cle === r.modele ? ' selected' : ''}>${e(m.nom)}</option>`).join('')}</select>` : ''}
      <select name="champ" aria-label="Insérer un champ"><option value="">Insérer un champ</option>${p.champs.map(([n, v]) => `<option value="${e(v)}">${e(n)}</option>`).join('')}</select></div>
    <textarea name="texte" maxlength="3000" rows="9" aria-label="Message" placeholder="Écrivez votre message">${e(r.texte)}</textarea>
    <datalist id="kx-clients">${S.leads.filter((l) => l.courriel && !l.ne_pas_appeler).map((l) => `<option value="${e(l.courriel)}">${e(nomDe(l))}</option>`).join('')}</datalist>
    <footer>${p.direct ? `<button type="submit" class="kx-mail-neuf">${ico('envoi')} Envoyer</button>` : '<p class="aide">Pour envoyer d’ici, connectez votre Gmail dans Réglages, Options.</p>'}</footer></form>`;
}

async function ecrire(titre, plus = {}) {
  const prep = await outils.preparerCourriel(plus.lead || null);
  if (!prep.direct && plus.lead && titre === 'Répondre') return outils.ecrireAu(plus.lead);
  redige = { titre, lead: null, a: '', cc: '', objet: '', texte: '', modele: '', prep, ...plus };
  dessiner();
  $('p-courriels').querySelector(redige.a ? 'textarea[name=texte]' : 'input[name=a]')?.focus({ preventScroll: !redige.neuf });
}

async function ranger(quoi, ms) {
  if (quoi === 'supprimer' && !(await confirmer('Supprimer la conversation', `${ms.length} courriel${ms.length > 1 ? 's' : ''} seront effacés du CRM pour de bon. Votre Gmail n’est pas touché.`))) return;
  const r = await outils.base.appelClient({ action: 'courriels_ranger', compagnie: S.compagnie.id, quoi, ids: ms.map((m) => m.id) });
  if (!r.ok) return dire(r.erreur, 'error');
  ouverte = null; redige = null;
  await relire('courriels'); dessiner(); outils.menus();
  dire({ archiver: 'Archivé', sortir: 'Remis dans la boîte', non_lu: 'Marqué non lu', supprimer: 'Supprimé' }[quoi]);
}

async function ouvrir(cle) {
  ouverte = cle; redige = null; deplies.clear();
  const neufs = (conversations().find(([k]) => k === cle)?.[1] || []).filter((m) => m.sens === 'recu' && !m.lu);
  for (const m of neufs) m.lu = true;
  dessiner(); outils.menus();
  if (neufs.length) await outils.base.appelClient({ action: 'courriels_lus', compagnie: S.compagnie.id, ids: neufs.map((m) => m.id) });
}

async function clic(ev) {
  const b = ev.target.closest('button');
  if (!b || b.type === 'submit') return;
  const d = b.dataset, ms = conversations().find(([k]) => k === ouverte)?.[1] || [], dernier = ms.at(-1);
  if ('nouveau' in d) { ouverte = null; return ecrire('Nouveau courriel', { neuf: true }); }
  if (d.dossier) { dossier = d.dossier; ouverte = null; redige = null; return dessiner(); }
  if (d.conv) return ouvrir(d.conv);
  if ('retour' in d) { ouverte = null; redige = null; return dessiner(); }
  if ('annuler' in d) { redige = null; return dessiner(); }
  if (d.fiche) return outils.ouvrirClient(d.fiche);
  if (d.voisin) { const l = visibles(), c = l[l.findIndex(([k]) => k === ouverte) + Number(d.voisin)]; return c && ouvrir(c[0]); }
  if (d.deplier) { if (!deplies.delete(d.deplier)) deplies.add(d.deplier); return dessiner(); }
  if (d.ranger) return ranger(d.ranger, ms);
  const objet = (prefixe) => (dernier.objet.startsWith(prefixe) ? dernier.objet : `${prefixe} ${dernier.objet}`).slice(0, 200);
  if ('repondre' in d) return ecrire('Répondre', { lead: dernier.lead_id, a: dernier.sens === 'recu' ? dernier.de : dernier.a, objet: objet('Re :') });
  if ('transferer' in d) return ecrire('Transférer', { lead: dernier.lead_id, objet: objet('Tr :'), texte: `\n\n---------- Message transféré ----------\nDe : ${dernier.de}\nÀ : ${dernier.a}\nObjet : ${dernier.objet}\n\n${dernier.texte}`.slice(0, 3000) });
}

function saisie(ev) {
  const t = ev.target;
  if ('cherche' in t.dataset) { cherche = t.value; $('p-courriels').querySelector('.kx-mail-liste').innerHTML = rangees(visibles()); return; }
  if (redige && ['a', 'cc', 'objet', 'texte'].includes(t.name)) redige[t.name] = t.value;
}
async function changement(ev) {
  const t = ev.target, f = t.form;
  if (!redige || !f) return;
  // Une adresse de client choisie : ses modèles deviennent disponibles
  if (t.name === 'a') {
    const l = S.leads.find((x) => String(x.courriel || '').toLowerCase() === t.value.trim().toLowerCase() && x.courriel);
    if (redige.titre !== 'Transférer' && (l?.id || null) !== redige.lead) { redige.lead = l?.id || null; redige.a = t.value; redige.prep = await outils.preparerCourriel(redige.lead); dessiner(); $('p-courriels').querySelector('input[name=objet]').focus(); }
    return;
  }
  if (t.name === 'modele') {
    const m = redige.prep.modeles.find((x) => x.cle === t.value);
    redige.modele = t.value;
    if (m) { redige.objet = f.elements.objet.value = m.objet; redige.texte = f.elements.texte.value = m.texte; }
  }
  if (t.name === 'champ' && t.value) {
    const z = f.elements.texte;
    z.setRangeText(t.value, z.selectionStart, z.selectionEnd, 'end'); redige.texte = z.value; t.value = ''; z.focus();
  }
}

async function envoyerForm(ev) {
  ev.preventDefault();
  const f = ev.target, b = f.querySelector('[type=submit]'), r = redige;
  if (!b || b.disabled) return;
  const v = Object.fromEntries(['a', 'cc', 'objet', 'texte'].map((n) => [n, f.elements[n].value.trim()]));
  if (!v.a) return dire('Inscrivez l’adresse du destinataire.', 'error');
  if (!v.objet || !v.texte) return dire('Écrivez un objet et un message.', 'error');
  b.disabled = true;
  await essayer(async () => {
    const rep = await outils.base.appelClient({ action: 'courriel_lead', compagnie: S.compagnie.id, lead: r.lead || '', ...v, modele: r.modele });
    if (!rep.ok) return dire(rep.erreur, 'error');
    redige = null;
    if (r.neuf) { dossier = 'envoyes'; ouverte = null; }
    await relire(...tables); dessiner();
    dire('Courriel envoyé ✓');
  }, 'Le courriel n’a pas été confirmé. Regardez vos messages envoyés avant de réessayer.');
  b.disabled = false;
}
