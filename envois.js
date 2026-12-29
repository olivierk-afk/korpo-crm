// Envoyer un document au client, le relancer, lui répondre, copier son lien ; et montrer ce qu'il en a fait.
// Seul le serveur (fonction crm-client) crée les liens et change l'état d'un document envoyé.
import { EN_ATTENTE, dateCourte, ecartJours, etatFacture, taxes, totauxSoumission, ymd , AVIS_SANS_TAXES } from './calcul.js';
import { courrielPropose } from './doc/messages.js';
import { e, ico, dire, enTete, essayer, fenetre, formulaire, tel } from './outils.js';
import { S, relire, garder, dans, chantierDe, soumissionDe, factureDe, nomChantier, modifierChantier } from './donnees.js';

let outils = {};
const DOCS = {
  soumission: { table: 'soumissions', lire: soumissionDe, titre: (d) => `Soumission n° ${d.numero}`, neuf: (d) => d.statut === 'brouillon', client: (d) => d.client || {}, garderClient: (d, client) => garder('soumissions', { id: d.id, client, maj_le: new Date().toISOString() }), faits: (d) => ({ total: totauxSoumission(d).total }) },
  extra: { table: 'extras', lire: (id) => S.extras.find((x) => x.id === id), titre: (d) => `Extra « ${d.titre} »`, neuf: (d) => !d.envoye_le, client: (d) => chantierDe(d.chantier_id)?.client || {}, garderClient: (d, client) => modifierChantier(d.chantier_id, () => ({ client })), faits: (d) => ({ total: taxes(Number(d.montant)).total, chantier: nomChantier(chantierDe(d.chantier_id)) }) },
  facture: { table: 'factures', lire: factureDe, titre: (d) => `Facture n° ${d.numero}`, neuf: (d) => d.statut === 'brouillon', client: (d) => d.client || {}, garderClient: (d, client) => garder('factures', { id: d.id, client }), faits: (d) => { const t = etatFacture(d, dans('paiements', 'facture_id', d.id)), c = chantierDe(d.chantier_id); return { total: t.total, solde: t.solde, retard: t.retard, chantier: c && nomChantier(c) }; } }
};

// ---------- Ce qui s'est passé ----------
export function ilYA(le) {
  const min = Math.round((Date.now() - new Date(le)) / 6e4), jour = ymd(new Date(le)), jours = ecartJours(jour, ymd());
  return min < 1 ? 'à l’instant' : min < 60 ? `il y a ${min} min` : !jours ? `il y a ${Math.round(min / 60)} h` : jours === 1 ? 'hier' : jours < 30 ? `il y a ${jours} jours` : `le ${dateCourte(jour)}`;
}
const FAITS = { envoi: ['envoi', 'Envoi'], relance: ['envoi', 'Relance'], lien: ['lien', 'Lien donné au client'], ouverture: ['courriel', 'Ouverture par le client'], lecture: ['coche', 'Lecture au complet'], question: ['bulle', 'Question du client'], reponse: ['bulle', 'Réponse envoyée'], repondu: ['bulle', 'Réponse donnée autrement'], refus: ['poubelle', 'Refus du client'], signature: ['crayon', 'Signature'], paiement: ['dollar', 'Paiement reçu'] };
export const suivisDe = (genre, id) => dans('suivis', 'cible', id).filter((x) => x.genre === genre).sort((a, b) => (a.le < b.le ? -1 : 1));
export function questionOuverte(genre, id) { const x = suivisDe(genre, id).filter((y) => ['question', 'reponse', 'repondu'].includes(y.type)).at(-1); return x?.type === 'question' ? x : null; }
// Un envoi fait à la main n'a pas de trace au serveur : la date du document la remplace
const evenements = (genre, d) => { const l = suivisDe(genre, d.id), le = d.envoyee_le || d.envoye_le; return le && !l.some((x) => ['envoi', 'lien'].includes(x.type)) ? [{ type: 'envoi', texte: '', par: '', le }, ...l] : l; };
export const traces = (genre, d) => evenements(genre, d).map((x) => ({ ...x, mot: FAITS[x.type]?.[1] || x.type }));
export function resumeSuivi(genre, d) { const x = evenements(genre, d).at(-1); return x ? `${FAITS[x.type]?.[1] || ''} · ${ilYA(x.le)}` : ''; }
// Trois jours sans nouvelles, et le client n'attend pas une réponse de nous
export const aRelancer = (s) => EN_ATTENTE.includes(s.statut) && !questionOuverte('soumission', s.id) && Date.now() - new Date(evenements('soumission', s).at(-1)?.le || s.cree_le) >= 3 * 864e5;
export const zoneEnvoi = (genre, id) => `data-doc="${genre}" data-doc-id="${e(id)}"`;
export const boiteQuestion = (q) => (q ? `<div class="question"><p>${e(q.texte)}</p><small>${e(q.par)} · ${ilYA(q.le)}</small><button type="button" class="ui-btn ui-btn-primary" data-envoi="reponse">Répondre</button></div>` : '');
export function blocSuivi(genre, d) {
  const liste = evenements(genre, d), q = questionOuverte(genre, d.id);
  return liste.length ? `<section class="ui-card champs" ${zoneEnvoi(genre, d.id)}><h2 class="ui-title">Suivi</h2>
    ${boiteQuestion(q)}
    <button type="button" class="ui-btn ui-btn-outline" data-envoi="voir">Voir le document du client</button>
    <ul class="suivi">${[...liste].reverse().map((x) => { const [icone, mot] = FAITS[x.type] || ['cloche', x.type]; return `<li>${ico(icone)}<div><b>${mot}</b>${x.texte ? `<p>${e(x.texte)}</p>` : ''}<small>${x.par ? `${e(x.par)} · ` : ''}${ilYA(x.le)}</small></div></li>`; }).join('')}</ul></section>` : '';
}

// ---------- Envoyer ----------
async function apres(genre, id) {
  await relire(DOCS[genre].table, 'suivis');
  const d = DOCS[genre].lire(id);
  if (genre === 'soumission' && d?.lead_id) await outils.noterEnvoi(d.lead_id);
  if (genre === 'facture') outils.suivreQb(id);
  outils.rafraichir();
}
// Le courriel saisi pour un premier envoi reste dans la fiche : il resservira aux relances
export function envoyer(genre, id, type = 'envoi') {
  const g = DOCS[genre], d = g.lire(id), client = g.client(d), neuf = g.neuf(d), question = type === 'reponse' && questionOuverte(genre, id), dernier = suivisDe(genre, id).filter((x) => ['envoi', 'relance'].includes(x.type)).at(-1)?.texte;
  const propose = courrielPropose(genre, type, d, { nom: client.nom, moi: S.profil.nom, compagnie: S.compagnie.nom, ...g.faits(d) });
  return formulaire({
    titre: { envoi: `Envoyer : ${g.titre(d)}`, relance: 'Relancer le client', reponse: 'Répondre au client' }[type], bouton: 'Envoyer le courriel',
    aide: question ? `« ${question.texte} »` : `${d.sans_taxes ? `${AVIS_SANS_TAXES} ` : ''}${type === 'envoi' ? 'Le montant, les dates et un bouton vers le document sont ajoutés sous votre message. Vous verrez ici quand le client l’ouvre, le lit et répond.' : ''}${S.branchements?.gmail?.actif ? ` Part de ${S.branchements.gmail.adresse}.` : ''}`.trim(),
    champs: [{ nom: 'courriel', titre: 'Courriel du client', type: 'email', requis: true, max: 160, valeur: dernier || client.courriel }, { nom: 'objet', titre: 'Objet', requis: true, max: 150, valeur: propose.objet }, { nom: 'message', titre: 'Message', type: 'texte', lignes: 10, max: 3000, requis: true, valeur: propose.message }],
    envoyer: async (v) => {
      if (type === 'reponse' && v.message.replace(/\s+/g, ' ').trim() === propose.message.replace(/\s+/g, ' ').trim()) { dire('Écrivez votre réponse avant d’envoyer.', 'error'); return false; }
      if (neuf && v.courriel !== client.courriel) await g.garderClient(d, { ...client, courriel: v.courriel });
      const r = await outils.base.appelClient({ action: 'envoyer', genre, id, ...v, reponse: type === 'reponse' });
      if (!r.ok) { dire(r.erreur, 'error'); return false; }
      if (r.perdu) { S.branchements.gmail.actif = false; dire('Reconnectez votre courriel dans la page Automatisations.', 'error'); } else dire(`Courriel envoyé à ${v.courriel}.`);
      await apres(genre, id);
    },
    autre: question ? ['J’ai déjà répondu autrement', async () => { await garder('suivis', { genre, cible: id, type: 'repondu', texte: '', par: S.profil.nom, le: new Date().toISOString() }); outils.rafraichir(); }]
      : type === 'envoi' ? ['Obtenir plutôt un lien, pour un texto', () => lien(genre, id)] : null
  });
}
// La page du client telle qu'elle est en ce moment, brouillon compris : rien n'est envoyé ni noté
export async function voirPage(genre, id) {
  const w = window.open('about:blank', '_blank');
  const r = await outils.base.appelClient({ action: 'envoyer', genre, id, lienSeul: true, apercu: true });
  if (!r.ok) { w?.close(); return dire(r.erreur, 'error'); }
  const page = r.lien.replace('client.html#', 'client.html?apercu#');
  if (!w) return location.assign(page);
  w.opener = null; w.location.href = page;
}
export async function lien(genre, id) {
  const r = await outils.base.appelClient({ action: 'envoyer', genre, id, lienSeul: true });
  if (!r.ok) { dire(r.erreur, 'error'); return false; }
  await apres(genre, id);
  const g = DOCS[genre], d = g.lire(id), client = g.client(d), numero = tel(client.telephone), texto = `Bonjour${client.nom ? ` ${client.nom}` : ''}, voici le lien vers votre document (${g.titre(d)}) : ${r.lien}\n${S.compagnie.nom}`;
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete('Lien du client')}<p>Toute personne qui a ce lien peut lire et accepter le document. Donnez-le seulement à votre client.</p><label>Lien<input readonly value="${e(r.lien)}"></label>
    <button type="button" class="ui-btn ui-btn-primary" data-copier>Copier le lien</button>${numero ? `<a class="ui-btn ui-btn-outline" href="sms:${numero}?&body=${encodeURIComponent(texto)}">Envoyer par texto</a>` : ''}<a class="ui-btn ui-btn-ghost" href="${e(r.lien.replace('#', '?apercu#'))}" target="_blank" rel="noopener">Voir la page du client</a></div>`);
  const champ = f.querySelector('input');
  champ.onfocus = () => champ.select();
  f.querySelector('[data-copier]').onclick = async (ev) => { try { await navigator.clipboard.writeText(r.lien); ev.target.textContent = 'Copié'; } catch { champ.select(); dire('Copiez le lien sélectionné.', 'error'); } };
}

export function demarrerEnvois(fournis) {
  outils = fournis;
  // Un bouton « data-envoi » fonctionne partout, dans un bloc qui dit de quel document il s'agit
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-envoi]'), doc = b?.closest('[data-doc]');
    if (!doc) return;
    if (b.dataset.envoi === 'voir') essayer(() => voirPage(doc.dataset.doc, doc.dataset.docId)); else if (b.dataset.envoi === 'lien') essayer(() => lien(doc.dataset.doc, doc.dataset.docId)); else envoyer(doc.dataset.doc, doc.dataset.docId, b.dataset.envoi);
  });
}
