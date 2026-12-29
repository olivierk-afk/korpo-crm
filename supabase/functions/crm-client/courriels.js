// La boîte Courriel : ce qui part du CRM et ce que les clients répondent. Aucune lecture de la boîte Gmail :
// la réponse arrive à une adresse du CRM (Reply-To), reçue par Resend, puis une copie est envoyée à l'entreprise.
import { abonne, garderBranchement, membreDe } from './commun.js';

const domaine = (x) => x.deps.config?.depots_domaine || '';
const offert = (x) => Boolean(domaine(x) && x.deps.lireCourriel && x.deps.secrets?.resend);
const adresses = (t) => (String(t || '').toLowerCase().match(/[^\s<>,;"]+@[^\s<>,;"]+/g) || []);

// Seule la mise en forme permise reste : gras, italique, souligné, listes, paragraphes et liens. Aucun autre attribut, aucun script.
const BALISES = ['b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'br', 'p', 'div', 'a'];
export function htmlPropre(html) {
  return String(html || '').replace(/<(script|style)\b[\s\S]*?(<\/\1>|$)/gi, '').split(/(<[^<>]*>)/).map((bout, i) => {
    if (!(i % 2)) return bout.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const t = /^<(\/?)([a-z0-9]+)\b([^<>]*)>$/i.exec(bout), nom = t?.[2].toLowerCase();
    if (!t || !BALISES.includes(nom)) return '';
    const lien = nom === 'a' && !t[1] && /\shref\s*=\s*"((https?:\/\/|mailto:)[^"<>\s]+)"/i.exec(t[3]);
    return `<${t[1]}${nom}${lien ? ` href="${lien[1]}" target="_blank" rel="noopener noreferrer"` : ''}>`;
  }).join('');
}
// 5 fichiers, 5 Mo en tout
export function piecesValides(x, liste) {
  const l = Array.isArray(liste) ? liste : [];
  x.exiger(l.length <= 5, 'Joignez au maximum 5 fichiers.');
  const pieces = l.map((p) => ({ nom: String(p?.nom || 'fichier').replace(/[\r\n"\\/]/g, '_').slice(0, 120), type: /^[\w.+-]+\/[\w.+-]+$/.test(p?.type) ? p.type : 'application/octet-stream', base64: String(p?.base64 || '') }));
  x.exiger(pieces.every((p) => p.base64 && /^[A-Za-z0-9+/]+={0,2}$/.test(p.base64)), 'Un fichier joint est illisible.');
  x.exiger(pieces.reduce((n, p) => n + p.base64.length, 0) <= 7000000, 'Les fichiers joints dépassent 5 Mo.');
  return pieces;
}

export async function adresseReponses(x, c) {
  if (!offert(x)) return '';
  const deja = await x.db.un('branchements', { compagnie_id: c.id, genre: 'courriels' });
  const b = deja?.actif ? deja : await garderBranchement(x, c.id, 'courriels', { cle: x.hasard(12), actif: true, donnees: {} });
  return `reponses-${b.cle}@${domaine(x)}`;
}

export const inscrireCourriel = (x, champs) => x.essayer(() => x.db.inserer('courriels', { cree_le: x.le, archive: false, ...champs }));

const enTexte = (m) => String(String(m.text || '').slice(0, 100000) || String(m.html || '').slice(0, 100000).replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')).replace(/\r/g, '').trim();

// « STOP » coche « ne pas appeler » sur la fiche : plus de relance, de reprise ni de demande d'avis. Seule une personne la décoche
export const MOT_STOP = /^\s*(stop|arr[eêÊ]t(er)?|unsubscribe|d[eé]sabonner|d[eé]sabonnement)[\s.!,]*$/i;
export async function cocherStop(x, fiches, par) {
  for (const l of fiches.filter((y) => !y.ne_pas_appeler)) await x.modifier('leads', l.id, (y) => ({ ne_pas_appeler: true, historique: [...(y.historique || []), { le: x.le, par, type: 'note', texte: 'A répondu STOP : « ne pas appeler » coché automatiquement.' }] }));
}

// Appelée après la vérification de la signature de Resend
// La vraie adresse de l'expéditeur : celle entre les derniers crochets, jamais celle glissée dans le nom affiché
export const expediteur = (f) => {
  const s = String(f || '').trim().toLowerCase().replace(/"(?:\\.|[^"\\])*"/g, ''), a = adresses(/<([^<>]*)>$/.exec(s)?.[1] ?? s);
  return a.length === 1 ? a[0] : '';
};
export async function recevoirReponses(x, d) {
  const fin = `@${domaine(x)}`;
  const cles = new Set([d.to, d.received_for, d.cc, d.bcc].flat().flatMap(adresses).filter((y) => y.endsWith(fin)).map((y) => /^reponses-([0-9a-f]{24})$/.exec(y.slice(0, -fin.length))?.[1]).filter(Boolean));
  for (const cle of [...cles].slice(0, 3)) {
    const b = await x.db.un('branchements', { genre: 'courriels', cle, actif: true }), c = b && (await x.db.un('compagnies', { id: b.compagnie_id }));
    if (!c || c.actif === false || (await x.db.un('courriels', { compagnie_id: c.id, ref: d.email_id }))) continue;
    if (!(await x.place(`courriels:${c.id}`, 200, 1))) return false;
    const m = await x.deps.lireCourriel(d.email_id), de = expediteur(m.from);
    // Transféré par la boîte de l'entreprise : notre adresse n'est pas parmi les destinataires écrits
    const transfere = ![d.to, d.cc].flat().flatMap(adresses).includes(`reponses-${cle}${fin}`);
    if (!de || de.endsWith(fin)) continue;
    const fiches = (await x.db.tous('leads', { compagnie_id: c.id })).filter((y) => String(y.courriel || '').trim().toLowerCase() === de), l = fiches[0];
    // D'une boîte transférée, on garde seulement les clients : le reste, et nos propres copies, ne concerne pas le CRM
    if (transfere && (de === x.deps.config?.expediteur || (!l && !b.donnees?.tout))) continue;
    const objet = x.ligne(m.subject, 200) || '(sans objet)', texte = enTexte(m).slice(0, 8000), qui = l ? l.entreprise || l.contact : de;
    const pieces = (Array.isArray(m.attachments) ? m.attachments : []).slice(0, 20).map((p) => ({ id: String(p.id), nom: x.ligne(p.filename, 120) || 'fichier', taille: Number(p.size) || 0 }));
    await x.db.inserer('courriels', { html: '', pieces, compagnie_id: c.id, lead_id: l?.id || null, sens: 'recu', de, a: `reponses-${cle}${fin}`, objet, texte, cc: adresses([d.cc].flat().join(' ')).join(', ').slice(0, 500), lu: false, archive: false, ref: d.email_id, cree_le: x.le });
    if (l) await x.modifier('leads', l.id, (y) => ({ historique: [...(y.historique || []), { le: x.le, par: qui, type: 'courriel', texte: `${transfere ? 'Courriel reçu' : 'Réponse reçue'}${m.authentication?.dmarc === 'pass' ? '' : ' (expéditeur non vérifié)'} : ${objet}\n${texte.slice(0, 600)}` }] }));
    // La première ligne écrite par la personne, pas le message cité en dessous
    if (MOT_STOP.test(texte.split('\n').find((y) => y.trim()) || '')) await cocherStop(x, fiches, qui);
    // Un courriel transféré est déjà dans leur boîte : seulement l'alerte, sinon la copie tournerait en rond
    if (transfere) { await x.surTelephones(c, null, `Courriel de ${qui} : ${objet}`, texte.slice(0, 300), '#/courriels'); continue; }
    await x.prevenir(c, null, `Réponse de ${qui} : ${objet}`, `${texte.slice(0, 3000)}${pieces.length ? `\n\nPièces jointes (à ouvrir dans le CRM) : ${pieces.map((p) => p.nom).join(', ')}` : ''}`, '#/courriels', de);
  }
  return true;
}

export const ACTIONS_COURRIELS = {
  // Archiver, remettre non lu ou supprimer : seulement les courriels de son entreprise (un vendeur : ceux de ses clients)
  courriels_ranger: async (x, corps) => {
    const { c, m } = await membreDe(x, corps.compagnie, true), quoi = String(corps.quoi);
    x.exiger(['archiver', 'sortir', 'non_lu', 'supprimer'].includes(quoi), 'Geste inconnu.');
    const ids = new Set((Array.isArray(corps.ids) ? corps.ids : []).slice(0, 200).map(String));
    for (const y of await x.db.tous('courriels', { compagnie_id: c.id })) {
      if (!ids.has(String(y.id)) || (m.role === 'vendeur' && !y.lead_id)) continue;
      if (quoi === 'supprimer') await x.db.retirer('courriels', { id: y.id });
      else await x.db.maj('courriels', y.id, quoi === 'non_lu' ? { lu: false } : { archive: quoi === 'archiver', ...(quoi === 'archiver' ? { lu: true } : {}) });
    }
    return x.bien();
  },
  // Un fichier reçu d'un client : Resend donne une adresse temporaire pour le télécharger
  courriel_piece: async (x, corps) => {
    const { c, m } = await membreDe(x, corps.compagnie, true), y = await x.db.un('courriels', { id: String(corps.id || ''), compagnie_id: c.id });
    x.exiger(y && y.sens === 'recu' && (m.role !== 'vendeur' || y.lead_id) && x.deps.piecesRecues, 'Ce fichier n’est pas disponible.', 404);
    const url = (await x.deps.piecesRecues(y.ref)).find((p) => p.id === String(corps.piece))?.download_url;
    x.exiger(/^https:\/\//.test(url || ''), 'Ce fichier n’est plus disponible.', 404);
    return x.bien({ url });
  },
  // Ouvrir une conversation la marque lue
  courriels_lus: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie, true);
    const ids = new Set((Array.isArray(corps.ids) ? corps.ids : []).slice(0, 200).map(String));
    for (const m of await x.db.tous('courriels', { compagnie_id: c.id })) if (ids.has(String(m.id)) && !m.lu) await x.db.maj('courriels', m.id, { lu: true });
    return x.bien();
  },
  courriels_etat: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie, true);
    x.exiger(abonne(c, x.auj), 'Votre essai est terminé. Abonnez-vous pour utiliser les courriels.', 402);
    return x.bien({ reception: offert(x) });
  }
};
