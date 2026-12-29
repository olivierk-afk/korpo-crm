// Courriel : une vraie boîte. Dossiers, conversations, réponse et transfert dans la page.
// L'envoi passe par le Gmail relié ; sans Gmail, la fenêtre habituelle ouvre la messagerie de la personne.
import { dateCourte } from './calcul.js';
import { $, e, ico, initiales, essayer, confirmer, dire, onglets, fenetre } from './outils.js';
import { S, relire, garderReglages, estVendeur } from './donnees.js';
import { lireInfos } from './infos.js';

export const tables = ['courriels', 'leads'];
const DOSSIERS = [['tous', 'Tous'], ['recus', 'Réception'], ['envoyes', 'Envoyés'], ['archives', 'Archivés']];
let outils = null, dossier = 'tous', ouverte = null, cherche = '', redige = null, canal = 'tout', brouillon = '', nouveauClient = false;
// Messenger et Instagram arrivent dans la même boîte : une conversation par client, ou par personne tant qu'elle n'a pas de fiche
const CANAUX = [['tout', 'Tous'], ['courriel', 'Courriel'], ['messenger', 'Meta'], ['instagram', 'Instagram'], ['whatsapp', 'WhatsApp'], ['texto', 'Textos']];
// Le client a un problème et personne ne lui a encore répondu
const attend = (ms) => { const i = ms.findLastIndex((m) => m.urgent); return i >= 0 && !ms.slice(i + 1).some((m) => m.sens === 'envoye'); };
const canalDe = (m) => m.canal || 'courriel';
const DE = { courriel: 'Courriel', messenger: 'Messenger', instagram: 'Instagram', whatsapp: 'WhatsApp', texto: 'Texto' };
const social = (m) => canalDe(m) !== 'courriel';
const aSocial = () => (S.courriels || []).some(social);
const deplies = new Set();
export const demarrer = (o) => { outils = o; };
export const nonLus = () => (S.courriels || []).filter((m) => m.sens === 'recu' && !m.lu && !m.archive).length;
const avecPastille = ([c, nom]) => { const n = (S.courriels || []).filter((m) => m.sens === 'recu' && !m.lu && !m.archive && (c === 'tout' || canalDe(m) === c)).length; return [c, n ? `${nom} <b class="kx-pastille" aria-label="${n} non lu${n > 1 ? 's' : ''}">${n > 99 ? '99+' : n}</b>` : nom]; };

const FORMATS = [['bold', 'Gras', '<b>G</b>'], ['italic', 'Italique', '<i>I</i>'], ['underline', 'Souligné', '<u>S</u>'], ['insertUnorderedList', 'Liste à puces', '• —'], ['insertOrderedList', 'Liste numérotée', '1. —'], ['createLink', 'Lien', '🔗'], ['removeFormat', 'Effacer la mise en forme', '⌫']];
const enHtml = (t) => e(t).replace(/\n/g, '<br>');
const poids = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1e3))} Ko`);
const enBase64 = (f) => new Promise((ok, non) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = non; r.readAsDataURL(f); });
let plage = null; // l'endroit choisi dans le message, pour y poser le lien
const nomDe = (l) => l?.entreprise || l?.contact || '';
const client = (id) => S.leads.find((x) => x.id === id);
const moment = (m) => {
  const h = new Date(m.cree_le).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
  return new Date(m.cree_le).toDateString() === new Date().toDateString() ? h : dateCourte(m.cree_le.slice(0, 10));
};
function conversations() {
  const c = new Map();
  for (let m of [...S.courriels].sort((a, b) => String(a.cree_le).localeCompare(String(b.cree_le)))) {
    // Un courriel arrivé avant la fiche la rejoint dès qu'elle existe
    const lie = !m.lead_id && !social(m) && (S.leads || []).find((y) => String(y.courriel || '').trim().toLowerCase() === (m.sens === 'recu' ? m.de : m.a));
    if (lie) m = { ...m, lead_id: lie.id };
    const cle = m.lead_id || (social(m) ? `${m.canal}:${m.contact}` : m.sens === 'recu' ? m.de : m.a);
    if (!c.has(cle)) c.set(cle, []);
    c.get(cle).push(m);
  }
  return [...c].sort((a, b) => String(b[1].at(-1).cree_le).localeCompare(String(a[1].at(-1).cree_le)));
}
const rangee = ([, ms], d) => (d === 'archives' ? ms.every((m) => m.archive) : !ms.every((m) => m.archive) && (d === 'tous' || ms.some((m) => !m.archive && m.sens === (d === 'recus' ? 'recu' : 'envoye'))));
const personne = (ms) => { const r = ms.findLast((m) => m.sens === 'recu'); return r ? r.de : ms.at(-1).a; };
const quiDe = ([cle, ms]) => (social(ms.at(-1)) ? personne(ms) : nomDe(client(ms.at(-1).lead_id)) || cle);
const visibles = () => {
  const q = cherche.trim().toLowerCase();
  // Une recherche fouille tous les dossiers, comme dans Gmail
  return conversations().filter((c) => (canal === 'tout' || c[1].some((m) => canalDe(m) === canal)) && (q || rangee(c, dossier)) && (!q || `${quiDe(c)} ${c[1].map((m) => `${m.de} ${m.a} ${m.objet} ${m.texte}`).join(' ')}`.toLowerCase().includes(q)));
};

// Avec Outlook, la page va chercher les nouveaux messages sans attendre l’horloge du serveur
let releve = 0;
async function relever() {
  if (S.branchements?.gmail?.fournisseur !== 'outlook' || !S.branchements.gmail.actif || Date.now() - releve < 6e4) return;
  releve = Date.now();
  const r = await outils.base.appelClient({ action: 'courriels_relever', compagnie: S.compagnie.id }).catch(() => null);
  if (r?.ok && r.nouveaux) { await relire(...tables); dessiner(); }
}
export function rendre() { return essayer(async () => { await relire(...tables); dessiner(); relever(); }, 'Vos courriels ne s’affichent pas. Vérifiez votre connexion et réessayez.'); }

export function dessiner() {
  const zone = $('p-courriels'), choisie = ouverte && conversations().find(([k]) => k === ouverte);
  zone.onmousedown = (ev) => { if (ev.target.closest('[data-format]')) ev.preventDefault(); }; // le texte choisi le reste
  zone.onpaste = (ev) => { if (!ev.target.closest?.('.kx-editeur')) return; ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain')); };
  zone.onclick = clic; zone.oninput = saisie; zone.onchange = changement; zone.onsubmit = envoyerForm;
  // Entrée envoie le message ; Maj + Entrée passe à la ligne
  zone.onkeydown = (ev) => { if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing || !ev.target.matches('.kx-msg-bas textarea')) return; ev.preventDefault(); ev.target.form.requestSubmit(); };
  const n = nonLus();
  const haut = zone.querySelector('.kx-msg-gauche')?.scrollTop || 0;
  zone.innerHTML = `<div class="tete"><div><h1>${aSocial() ? 'Messages' : 'Courriel'}</h1><p>${n ? `${n} non lu${n > 1 ? 's' : ''}` : 'Vos échanges avec vos clients'}</p></div>
      </div>
    <div class="filtres kx-msg-canaux">${onglets(CANAUX.map(avecPastille), canal, 'data-canal')}</div>
    <div class="kx-boite-corps kx-msg${choisie || redige?.neuf ? ' ouverte' : ''}"><div class="kx-msg-gauche">${liste()}</div>
      <div class="kx-msg-droite">${redige?.neuf ? composeur() : choisie ? conversation(choisie) : '<p class="aide kx-msg-vide">Choisissez une conversation à gauche.</p>'}</div></div>`;
  const fil = zone.querySelector('.kx-bulles'); if (fil) fil.scrollTop = fil.scrollHeight;
  zone.querySelector('.kx-msg-gauche').scrollTop = haut;
}

// Les modèles de l'entreprise : on les écrit ici, ils s'offrent partout où l'on écrit à un client
function mesModeles() {
  const tous = () => S.reglages.messages || [];
  const f = fenetre('<div class="kx-pipe-fiche"></div>'), boite = f.firstElementChild;
  const montrer = (cle = '') => {
    const pret = outils.modelesPrets().find((x) => x.cle === cle), m = tous().find((x) => x.cle === cle) || pret || { nom: '', objet: '', texte: 'Bonjour {prenom},\n\n\n\n{moi}\n{compagnie}\n{numero}' };
    boite.innerHTML = `<header class="modele-tete"><h2>Mes modèles</h2><button type="button" class="ui-btn ui-btn-ghost" data-fermer aria-label="Fermer">✕</button></header>
      ${tous().map((x) => `<button type="button" class="doc-lien" data-modele="${e(x.cle)}" aria-pressed="${x.cle === cle}"><b>${e(x.nom)}</b><small>${x.texto ? 'Texto' : 'Courriel'}</small></button>`).join('')}
      <h3>Déjà prêts</h3>
      ${outils.modelesPrets().map((x) => `<button type="button" class="doc-lien" data-modele="${e(x.cle)}" aria-pressed="${x.cle === cle}"><b>${e(x.nom)}</b><small>${x.texto ? 'Texto' : 'Courriel'}</small></button>`).join('')}
      <form class="champs" novalidate><h3>${pret ? 'Adapter ce modèle prêt' : cle ? 'Modifier le modèle' : 'Nouveau modèle'}</h3>
        <label>Nom du modèle<input class="ui-input" name="nom" maxlength="60" value="${e(m.nom)}"></label>
        <label>Pour<select class="ui-input" name="sorte"><option value="">Un courriel</option><option value="texto"${m.texto ? ' selected' : ''}>Un texto</option></select></label>
        <label>Objet du courriel<input class="ui-input" name="objet" maxlength="200" value="${e(m.objet)}"></label>
        <label>Message<textarea class="ui-input" name="texte" rows="9" maxlength="3000">${e(m.texte)}</textarea></label>
        <p class="aide">Ces mots se remplissent tout seuls. Client : {prenom}, {nom}, {entreprise}, {adresse}, {telephone}, {courriel_client}, {service}, {montant}, {representant}, {date}. Vous : {moi}, {compagnie}, {numero}, {courriel}.</p>
        <div class="kx-pipe-avenir">${cle && !pret ? '<button type="button" class="ui-btn ui-btn-ghost" data-oter>Retirer</button><button type="button" class="ui-btn ui-btn-outline" data-neuf>Nouveau</button>' : ''}<button type="submit" class="ui-btn ui-btn-primary">Enregistrer</button></div></form>`;
    const form = boite.querySelector('form');
    form.onsubmit = (ev) => {
      ev.preventDefault();
      const v = Object.fromEntries(new FormData(form)), neuf = { cle: (!pret && cle) || `p_${Date.now().toString(36)}`, nom: v.nom.trim(), texto: v.sorte === 'texto', objet: v.objet.trim(), texte: v.texte.trim() };
      if (!neuf.nom || !neuf.texte) return dire('Donnez un nom et un message à votre modèle.', 'error');
      essayer(async () => { await garderReglages({ messages: [...tous().filter((x) => x.cle !== neuf.cle), neuf] }); dire('Modèle enregistré.'); montrer(neuf.cle); });
    };
    boite.querySelector('[data-neuf]')?.addEventListener('click', () => montrer());
    boite.querySelector('[data-oter]')?.addEventListener('click', async () => { if (await confirmer('Retirer ce modèle ?', `« ${m.nom} » ne sera plus offert.`, 'Retirer')) essayer(async () => { await garderReglages({ messages: tous().filter((x) => x.cle !== cle) }); montrer(); }); });
    boite.querySelectorAll('[data-modele]').forEach((b) => { b.onclick = () => montrer(b.dataset.modele); });
  };
  montrer();
  return f;
}

function liste() {
  const l = visibles();
  return `<div class="kx-msg-cherche"><input type="search" class="ui-input kx-mail-cherche" data-cherche placeholder="Chercher dans tous les courriels" aria-label="Chercher un courriel" value="${e(cherche)}"><button type="button" data-nouveau title="Écrire un courriel" aria-label="Écrire un courriel">${ico('crayon')}</button></div>
    <div class="filtres">${onglets(DOSSIERS.map(([c, n]) => [c, c === 'recus' && nonLus() ? `${n} (${nonLus()})` : n]), dossier, 'data-dossier')}</div>
    <div class="ui-card kx-mail-liste">${canal === 'whatsapp' ? '<p class="aide">WhatsApp n’est pas encore branché.</p>' : rangees(l)}</div>`;
}
const vite = (quoi, k, nom, signe) => `<button type="button" data-vite="${quoi}" data-cle="${e(k)}" title="${nom}" aria-label="${nom}">${signe}</button>`;
const rangees = (l) => l.map((c) => {
  const [k, ms] = c, d = ms.at(-1), neufs = ms.filter((m) => m.sens === 'recu' && !m.lu).length, range = ms.every((m) => m.archive);
  return `<div class="kx-rang ${neufs ? 'neuve' : ''}"><button type="button" data-conv="${e(k)}"><i>${e(initiales(quiDe(c)))}</i><b>${e(quiDe(c))}${ms.length > 1 ? ` <em>${ms.length}</em>` : ''}</b><span>${attend(ms) ? '<b class="kx-urgent">Demande une personne</b> ' : ''}${[...new Set(ms.map(canalDe))].map((c) => `<mark class="kx-de ${c}">${DE[c] || c}</mark> `).join('')}${social(d) ? '' : `<strong>${e(d.objet)}</strong> — `}${e(d.texte.slice(0, 120))}</span><small>${moment(d)}</small></button>
    <div class="kx-vite">${vite(range ? 'sortir' : 'archiver', k, range ? 'Sortir des archives' : 'Archiver', ico(range ? 'boite' : 'archive'))}${vite('supprimer', k, 'Supprimer', ico('poubelle'))}${ms.some((m) => m.sens === 'recu' && !neufs) ? vite('non_lu', k, 'Marquer non lu', ico('courriel')) : ''}</div></div>`;
}).join('') || `<p class="aide">${cherche ? 'Aucun courriel ne correspond.' : dossier === 'recus' ? 'Aucune réponse de client pour l’instant.' : 'Rien ici pour l’instant.'}</p>`;

function conversation([cle, ms]) {
  const l = client(ms.at(-1).lead_id), dernier = ms.at(-1), adresse = social(dernier) ? l?.courriel || '' : l?.courriel || (dernier.sens === 'recu' ? dernier.de : dernier.a);
  const nom = social(dernier) ? personne(ms) : nomDe(l) || adresse, numero = l?.telephone || (dernier.canal === 'texto' ? dernier.contact : ''), range = ms.every((m) => m.archive);
  const action = (quoi, titre, signe) => `<button type="button" data-ranger="${quoi}" title="${titre}" aria-label="${titre}">${signe}</button>`;
  return `<header class="kx-msg-tete"><button type="button" data-retour aria-label="Retour">‹</button><i>${e(initiales(nom))}</i>
      <div><b>${e(nom)}</b><small>${social(dernier) ? e(dernier.objet) : e(adresse)}${l?.adresse ? ` · ${e(l.adresse)}` : ''}</small></div>
      ${numero ? `<a href="tel:${e(String(numero).replace(/[^\d+]/g, ''))}" title="Appeler" aria-label="Appeler">${ico('telephone')}</a>` : ''}${l ? `<button type="button" class="texte" data-fiche="${e(l.id)}">Fiche</button>` : social(dernier) && !estVendeur() ? '<button type="button" class="texte" data-client>+ Client</button>' : !estVendeur() ? '<button type="button" class="texte" data-nouvelle-fiche>+ Client</button>' : ''}
      ${action(range ? 'sortir' : 'archiver', range ? 'Sortir des archives' : 'Archiver', ico(range ? 'boite' : 'archive'))}${action('non_lu', 'Marquer non lu', '●')}${action('supprimer', 'Supprimer', ico('poubelle'))}</header>
    ${attend(ms) ? '<p class="kx-alerte"><b>Demande une personne.</b> Aucune réponse automatique n’a été envoyée.</p>' : ''}
    ${!l && nouveauClient && social(dernier) ? formClient(ms, nom) : ''}
    <div class="kx-bulles">${ms.map((m) => message(m, l)).join('')}${!social(dernier) && redige ? composeur() : ''}</div>
    ${social(dernier) ? reponseSociale(ms) : redige ? '' : '<div class="kx-repondre"><button type="button" class="ui-btn ui-btn-primary" data-repondre>↩ Répondre</button><button type="button" class="ui-btn ui-btn-outline" data-transferer>➦ Transférer</button></div>'}`;
}
// Ce qu'on a appris dans la conversation devient une fiche
function formClient(ms, nom) {
  const d = ms.at(-1), i = lireInfos(ms), tel = i.telephone || (d.canal === 'texto' ? d.contact : '');
  const champ = (cle, titre, val, plus = '') => `<label>${titre}<input class="ui-input" name="${cle}" value="${e(val)}"${plus}></label>`;
  return `<form class="kx-msg-client champs" data-lead="${e(d.canal)}" data-contact="${e(d.contact)}"><p class="aide">Rempli d’après la conversation : vérifiez avant de créer.</p>${champ('nom', 'Nom', i.nom || (nom === d.contact ? '' : nom), ' maxlength="120" required')}${champ('entreprise', 'Entreprise', i.entreprise, ' maxlength="120"')}${champ('telephone', 'Téléphone', tel, ' type="tel" maxlength="40"')}${champ('courriel', 'Courriel', i.courriel, ' type="email" maxlength="160"')}${champ('adresse', 'Adresse', i.adresse, ' maxlength="200"')}${champ('note', 'Quand rappeler', i.note, ' maxlength="300"')}<input type="hidden" name="heure" value="${e(i.heure)}"><button type="submit" class="ui-btn ui-btn-primary">Créer le client</button></form>`;
}
function reponseSociale(ms) {
  const d = ms.findLast((m) => social(m) && m.sens === 'recu'), texto = d?.canal === 'texto', nom = d?.objet || ms.at(-1).objet;
  if (!d || (!texto && Date.now() - new Date(d.cree_le) >= 864e5)) return `<p class="aide kx-msg-bas">Plus de 24 heures depuis son dernier message : Meta ne permet plus de répondre d’ici. Répondez dans ${nom}.</p>`;
  return `<form class="kx-msg-bas" data-social="${e(d.canal)}" data-contact="${e(d.contact)}"><textarea class="ui-input" name="texte" rows="1" maxlength="1000" aria-label="Répondre ${texto ? 'par texto' : `dans ${nom}`}" placeholder="Aa">${e(brouillon)}</textarea><button type="submit" class="ui-btn ui-btn-primary" aria-label="Envoyer">${ico('envoi')}</button></form>`;
}
// Une bulle par message : les siens à gauche, les nôtres à droite
function message(m, l) {
  const qui = m.sens === 'recu' ? (social(m) ? m.de : nomDe(l) || m.de) : m.par || 'Vous';
  const pieces = (m.pieces || []).length ? `<div class="kx-pieces">${m.pieces.map((x) => (m.sens === 'recu' ? `<button type="button" data-piece="${e(x.id)}" data-de="${e(m.id)}">📎 ${e(x.nom)} <small>${poids(x.taille)}</small></button>` : `<span>📎 ${e(x.nom)} <small>${poids(x.taille)}</small></span>`)).join('')}</div>` : '';
  return `<article class="${m.sens}">${social(m) ? '' : `<b class="objet">${e(m.objet)}</b>${m.cc ? `<small>Cc : ${e(m.cc)}</small>` : ''}`}${m.sens === 'envoye' && m.html ? `<div class="kx-mail-corps">${m.html}</div>` : `<p>${e(m.texte)}</p>`}${pieces}<small>${e(qui)} · ${moment(m)}</small></article>`;
}

function composeur() {
  const r = redige, p = r.prep;
  return `<form class="ui-card kx-composeur${r.rapide ? ' kx-reponse-courte' : ''}" novalidate><header><h2 class="ui-title">${r.rapide ? `Répondre à ${e(r.a)}` : r.titre}</h2><button type="button" data-annuler aria-label="Fermer">✕</button></header>
    <label><span>De</span><output>${e(p.de || 'Courriel non branché')}</output></label>
    <label><span>À</span><input class="ui-input" name="a" list="kx-clients" autocomplete="off" placeholder="Nom ou adresse courriel" value="${e(r.a)}"></label>
    <label><span>Cc</span><input class="ui-input" name="cc" autocomplete="off" value="${e(r.cc)}"></label>
    <label><span>Objet</span><input class="ui-input" name="objet" maxlength="200" value="${e(r.objet)}"></label>
    <div class="kx-composeur-outils">${p.modeles.length ? `<select class="ui-input" name="modele" aria-label="Modèle"><option value="">Choisir un modèle</option>${p.modeles.map((m) => `<option value="${e(m.cle)}"${m.cle === r.modele ? ' selected' : ''}>${e(m.nom)}</option>`).join('')}</select>` : ''}
      <select class="ui-input" name="champ" aria-label="Insérer un champ"><option value="">Insérer un champ</option>${p.champs.map(([n, v]) => `<option value="${e(v)}">${e(n)}</option>`).join('')}</select>${estVendeur() ? '' : '<button type="button" class="ui-btn ui-btn-outline" data-modeles>Mes modèles</button>'}</div>
    <div class="kx-zone"><div class="kx-format" role="toolbar" aria-label="Mise en forme">${FORMATS.map(([c, n, s]) => `<button type="button" data-format="${c}" title="${n}" aria-label="${n}">${s}</button>`).join('')}
      <label class="kx-joindre">📎 Joindre<input type="file" name="fichiers" multiple hidden></label></div>
    <div class="kx-editeur" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Message" data-vide="Écrivez votre message">${r.html || enHtml(r.texte)}</div></div>
    ${r.lien ? '<div class="kx-lien"><input class="ui-input" name="adresseLien" placeholder="https://…" aria-label="Adresse du lien"><button type="button" class="ui-btn ui-btn-outline" data-poser-lien>Ajouter le lien</button></div>' : ''}
    <div class="kx-pieces">${r.fichiers.map((x, i) => `<span>${e(x.name)} <small>${poids(x.size)}</small><button type="button" data-retirer="${i}" aria-label="Retirer ${e(x.name)}">✕</button></span>`).join('')}</div>
    

    <datalist id="kx-clients">${S.leads.filter((l) => l.courriel && !l.ne_pas_appeler).map((l) => `<option value="${e(l.courriel)}">${e(nomDe(l))}</option>`).join('')}</datalist>
    <footer>${p.direct ? `<button type="submit" class="ui-btn ui-btn-primary">${ico('envoi')} Envoyer</button>` : '<p class="aide">Pour envoyer d’ici, connectez votre courriel dans la page Automatisations.</p>'}</footer></form>`;
}

// Le modèle choisi remplit l'objet et le message ; choisi avant le client, il se remplit de nouveau avec sa fiche
function appliquerModele() {
  const m = redige?.prep.modeles.find((x) => x.cle === redige.modele), f = $('p-courriels').querySelector('.kx-composeur');
  if (!m || !f) return;
  redige.objet = f.elements.objet.value = m.objet; redige.texte = m.texte; redige.html = enHtml(m.texte); f.querySelector('.kx-editeur').innerHTML = redige.html;
}
// Un modèle ajouté ou changé pendant qu'on écrit s'offre tout de suite, sans toucher au message
async function relireModeles() {
  if (!redige) return;
  garder();
  redige.prep = await outils.preparerCourriel(redige.lead);
  if (redige) dessiner();
}

async function ecrire(titre, plus = {}) {
  const prep = await outils.preparerCourriel(plus.lead || null);
  if (!prep.direct && plus.lead && titre === 'Répondre') return outils.ecrireAu(plus.lead);
  redige = { titre, lead: null, a: '', cc: '', objet: '', texte: '', html: '', fichiers: [], lien: false, modele: '', prep, ...plus };
  dessiner();
  $('p-courriels').querySelector(redige.a ? '.kx-editeur' : 'input[name=a]')?.focus({ preventScroll: !redige.neuf });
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
  ouverte = cle; redige = null; brouillon = ''; deplies.clear();
  const neufs = (conversations().find(([k]) => k === cle)?.[1] || []).filter((m) => m.sens === 'recu' && !m.lu);
  for (const m of neufs) m.lu = true;
  dessiner(); outils.menus();
  const lus = neufs.length && outils.base.appelClient({ action: 'courriels_lus', compagnie: S.compagnie.id, ids: neufs.map((m) => m.id) });
  await repondreRapide(cle);
  await lus;
}
// La réponse est déjà ouverte au bas de la conversation, sans prendre le curseur
async function repondreRapide(cle) {
  const dernier = conversations().find(([k]) => k === cle)?.[1].at(-1);
  if (dernier?.sens !== 'recu' || social(dernier)) return;
  const prep = await outils.preparerCourriel(dernier.lead_id || null);
  if (!prep.direct || ouverte !== cle || redige) return;
  redige = { titre: 'Répondre', lead: dernier.lead_id, a: dernier.de, cc: '', objet: sujet(dernier, 'Re :'), texte: '', html: '', fichiers: [], lien: false, modele: '', prep, rapide: true };
  dessiner();
}
const sujet = (m, prefixe) => (m.objet.startsWith(prefixe) ? m.objet : `${prefixe} ${m.objet}`).slice(0, 200);

async function clic(ev) {
  const b = ev.target.closest('button');
  if (!b || b.type === 'submit') return;
  const d = b.dataset, ms = conversations().find(([k]) => k === ouverte)?.[1] || [], dernier = ms.at(-1);
  if ('modeles' in d) return mesModeles().addEventListener('close', relireModeles);
  if ('nouveau' in d) { ouverte = null; return ecrire('Nouveau courriel', { neuf: true }); }
  if (d.canal) { canal = d.canal; ouverte = null; redige = null; return dessiner(); }
  if (d.dossier) { dossier = d.dossier; ouverte = null; redige = null; return dessiner(); }
  if (d.conv) { nouveauClient = false; return ouvrir(d.conv); }
  if (d.vite) return ranger(d.vite, conversations().find(([k]) => k === d.cle)?.[1] || []);
  if ('retour' in d) { ouverte = null; redige = null; return dessiner(); }
  if ('annuler' in d) { redige = null; return dessiner(); }
  if ('client' in d) { nouveauClient = !nouveauClient; return dessiner(); }
  if ('nouvelleFiche' in d) { const de = dernier.sens === 'recu' ? dernier.de : dernier.a; return outils.nouveauLead({ courriel: de }); }
  if (d.fiche) return outils.ouvrirClient(d.fiche);
  if (d.voisin) { const l = visibles(), c = l[l.findIndex(([k]) => k === ouverte) + Number(d.voisin)]; return c && ouvrir(c[0]); }
  if (d.deplier) { if (!deplies.delete(d.deplier)) deplies.add(d.deplier); return dessiner(); }
  if (d.format) {
    if (d.format !== 'createLink') { document.execCommand(d.format); return garder(); }
    const s = getSelection();
    plage = s.rangeCount && $('p-courriels').querySelector('.kx-editeur').contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
    redige.lien = !redige.lien; dessiner(); return $('p-courriels').querySelector('[name=adresseLien]')?.focus();
  }
  if ('poserLien' in d) return poserLien();
  if (d.retirer) { redige.fichiers.splice(Number(d.retirer), 1); return dessiner(); }
  if (d.piece) {
    const w = window.open('', '_blank'), r = await outils.base.appelClient({ action: 'courriel_piece', compagnie: S.compagnie.id, id: d.de, piece: d.piece });
    if (!r.ok) { w?.close(); return dire(r.erreur, 'error'); }
    if (w) { w.opener = null; w.location = r.url; }
    return;
  }
  if (d.ranger) return ranger(d.ranger, ms);
  const objet = (prefixe) => sujet(dernier, prefixe);
  if ('repondre' in d) return ecrire('Répondre', { lead: dernier.lead_id, a: dernier.sens === 'recu' ? dernier.de : dernier.a, objet: objet('Re :') });
  if ('transferer' in d) return ecrire('Transférer', { lead: dernier.lead_id, objet: objet('Tr :'), texte: `\n\n---------- Message transféré ----------\nDe : ${dernier.de}\nÀ : ${dernier.a}\nObjet : ${dernier.objet}\n\n${dernier.texte}`.slice(0, 3000) });
}

function garder() {
  const z = $('p-courriels').querySelector('.kx-editeur');
  if (z && redige) { redige.html = z.innerHTML; redige.texte = z.innerText; }
}
function poserLien() {
  let url = $('p-courriels').querySelector('[name=adresseLien]').value.trim();
  if (!url) return;
  if (!/^(https?:\/\/|mailto:)/i.test(url)) url = url.includes('@') ? `mailto:${url}` : `https://${url}`;
  redige.lien = false; dessiner();
  const z = $('p-courriels').querySelector('.kx-editeur'), a = document.createElement('a');
  a.href = url; a.textContent = plage?.toString() || url;
  // La page vient d'être redessinée : le lien s'ajoute à la place du texte choisi, sinon à la fin
  const choisi = a.textContent, i = z.innerHTML.indexOf(e(choisi));
  if (plage && !plage.collapsed && i >= 0) z.innerHTML = z.innerHTML.slice(0, i) + a.outerHTML + z.innerHTML.slice(i + e(choisi).length); else z.append(' ', a);
  garder();
}
function saisie(ev) {
  const t = ev.target;
  if ('cherche' in t.dataset) { cherche = t.value; $('p-courriels').querySelector('.kx-mail-liste').innerHTML = rangees(visibles()); return; }
  if (t.classList.contains('kx-editeur')) return garder();
  if (redige && ['a', 'cc', 'objet'].includes(t.name)) redige[t.name] = t.value;
  if (t.form?.dataset.social) brouillon = t.value;
}
async function changement(ev) {
  const t = ev.target, f = t.form;
  if (!redige || !f) return;
  if (t.name === 'fichiers') {
    const tous = [...redige.fichiers, ...t.files];
    if (tous.length > 5 || tous.reduce((n, x) => n + x.size, 0) > 5e6) return dire('5 fichiers et 5 Mo au maximum.', 'error');
    redige.fichiers = tous; return dessiner();
  }
  // Une adresse de client choisie : ses modèles deviennent disponibles
  if (t.name === 'a') {
    const l = S.leads.find((x) => String(x.courriel || '').toLowerCase() === t.value.trim().toLowerCase() && x.courriel);
    if (redige.titre !== 'Transférer' && (l?.id || null) !== redige.lead) { redige.lead = l?.id || null; redige.a = t.value; redige.prep = await outils.preparerCourriel(redige.lead); dessiner(); appliquerModele(); $('p-courriels').querySelector('input[name=objet]').focus(); }
    return;
  }
  if (t.name === 'modele') {
    redige.modele = t.value; appliquerModele();
  }
  if (t.name === 'champ' && t.value) {
    const z = f.querySelector('.kx-editeur'), s = getSelection();
    z.focus();
    if (!s.rangeCount || !z.contains(s.anchorNode)) { s.selectAllChildren(z); s.collapseToEnd(); }
    document.execCommand('insertText', false, t.value); t.value = ''; garder();
  }
}

// Une fiche a déjà ces coordonnées : on le dit, la personne choisit
function avertirDoublon(f, fiche) {
  f.querySelector('.kx-doublon')?.remove();
  f.querySelector('[type=submit]').insertAdjacentHTML('beforebegin', `<div class="kx-doublon kx-alerte" role="alert"><p><b>Une fiche a déjà ce téléphone ou ce courriel : ${e(fiche.nom)}.</b></p><input type="hidden" name="fiche" value="${e(fiche.id)}"><button type="submit" class="ui-btn ui-btn-primary" name="choix" value="fusionner">Fusionner avec cette fiche</button><button type="submit" class="ui-btn ui-btn-outline" name="choix" value="creer">Créer quand même</button></div>`);
  f.querySelector(':scope > [type=submit]').hidden = true;
  f.querySelector('.kx-doublon').scrollIntoView({ block: 'nearest' });
}
async function creerClient(f, b) {
  if (b.disabled) return;
  b.disabled = true;
  await essayer(async () => {
    const r = await outils.base.appelClient({ action: 'message_client', compagnie: S.compagnie.id, canal: f.dataset.lead, contact: f.dataset.contact, ...Object.fromEntries(new FormData(f)), ...(b.name === 'choix' ? { choix: b.value } : {}) });
    if (!r.ok) return dire(r.erreur, 'error');
    if (r.double) return avertirDoublon(f, r.double);
    nouveauClient = false; ouverte = r.lead;
    await relire('courriels', 'leads'); dessiner(); outils.menus();
    dire(r.existait ? 'Conversation reliée à la fiche de ce client.' : 'Client créé.');
  }, 'Le client n’a pas été créé. Réessayez.');
  b.disabled = false;
}
async function envoyerForm(ev) {
  ev.preventDefault();
  const f = ev.target, b = f.querySelector('[type=submit]'), r = redige;
  if (f.dataset.social) return envoyerSocial(f, b);
  if (f.dataset.lead) return creerClient(f, ev.submitter || b);
  if (!b || b.disabled) return;
  const z = f.querySelector('.kx-editeur'), v = { ...Object.fromEntries(['a', 'cc', 'objet'].map((n) => [n, f.elements[n].value.trim()])), texte: z.innerText.trim(), html: z.innerHTML };
  if (!v.a) return dire('Inscrivez l’adresse du destinataire.', 'error');
  if (!v.objet || !v.texte) return dire('Écrivez un objet et un message.', 'error');
  b.disabled = true;
  await essayer(async () => {
    const pieces = await Promise.all(r.fichiers.map(async (x) => ({ nom: x.name, type: x.type, base64: await enBase64(x) })));
    const rep = await outils.base.appelClient({ pieces, action: 'courriel_lead', compagnie: S.compagnie.id, lead: r.lead || '', ...v, modele: r.modele });
    if (!rep.ok) return dire(rep.erreur, 'error');
    redige = null;
    if (r.neuf) { dossier = 'envoyes'; ouverte = null; }
    await relire(...tables); dessiner();
    dire('Courriel envoyé ✓');
  }, 'Le courriel n’a pas été confirmé. Regardez vos messages envoyés avant de réessayer.');
  b.disabled = false;
}

async function envoyerSocial(f, b) {
  const texte = f.elements.texte.value.trim();
  if (!texte || b.disabled) return;
  b.disabled = true;
  await essayer(async () => {
    const r = await outils.base.appelClient({ action: 'message_repondre', compagnie: S.compagnie.id, canal: f.dataset.social, contact: f.dataset.contact, texte });
    if (!r.ok) return dire(r.erreur, 'error');
    brouillon = '';
    await relire(...tables); dessiner();
    dire('Message envoyé ✓');
    $('p-courriels').querySelector('.kx-msg-bas textarea')?.focus();
  }, 'Le message n’a pas été confirmé. Regardez la conversation avant de réessayer.');
  b.disabled = false;
}
