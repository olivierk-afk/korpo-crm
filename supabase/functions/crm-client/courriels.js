// La boîte Courriel : ce qui part du CRM et ce que les clients répondent. Aucune lecture de la boîte Gmail :
// la réponse arrive à une adresse du CRM (Reply-To), reçue par Resend, puis une copie est envoyée à l'entreprise.
import { abonne, garderBranchement, membreDe } from './commun.js';

const domaine = (x) => x.deps.config?.depots_domaine || '';
const offert = (x) => Boolean(domaine(x) && x.deps.lireCourriel && x.deps.secrets?.resend);
const adresses = (t) => (String(t || '').toLowerCase().match(/[^\s<>,;"]+@[^\s<>,;"]+/g) || []);

export async function adresseReponses(x, c) {
  if (!offert(x)) return '';
  const deja = await x.db.un('branchements', { compagnie_id: c.id, genre: 'courriels' });
  const b = deja?.actif ? deja : await garderBranchement(x, c.id, 'courriels', { cle: x.hasard(12), actif: true, donnees: {} });
  return `reponses-${b.cle}@${domaine(x)}`;
}

export const inscrireCourriel = (x, champs) => x.essayer(() => x.db.inserer('courriels', { cree_le: x.le, archive: false, ...champs }));

const enTexte = (m) => String(m.text || String(m.html || '').replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')).replace(/\r/g, '').trim();

// Appelée après la vérification de la signature de Resend
export async function recevoirReponses(x, d) {
  const fin = `@${domaine(x)}`;
  const cles = new Set([d.to, d.received_for, d.cc, d.bcc].flat().flatMap(adresses).filter((y) => y.endsWith(fin)).map((y) => /^reponses-([0-9a-f]{24})$/.exec(y.slice(0, -fin.length))?.[1]).filter(Boolean));
  for (const cle of [...cles].slice(0, 3)) {
    const b = await x.db.un('branchements', { genre: 'courriels', cle, actif: true }), c = b && (await x.db.un('compagnies', { id: b.compagnie_id }));
    if (!c || c.actif === false || (await x.db.un('courriels', { compagnie_id: c.id, ref: d.email_id }))) continue;
    if (!(await x.place(`courriels:${c.id}`, 200, 1))) return false;
    const m = await x.deps.lireCourriel(d.email_id), de = adresses(m.from)[0] || '';
    if (!de || de.endsWith(fin)) continue;
    const l = (await x.db.tous('leads', { compagnie_id: c.id })).find((y) => String(y.courriel || '').trim().toLowerCase() === de);
    const objet = x.ligne(m.subject, 200) || '(sans objet)', texte = enTexte(m).slice(0, 8000), qui = l ? l.entreprise || l.contact : de;
    await x.db.inserer('courriels', { compagnie_id: c.id, lead_id: l?.id || null, sens: 'recu', de, a: `reponses-${cle}${fin}`, objet, texte, cc: adresses([d.cc].flat().join(' ')).join(', ').slice(0, 500), lu: false, archive: false, ref: d.email_id, cree_le: x.le });
    if (l) await x.modifier('leads', l.id, (y) => ({ historique: [...(y.historique || []), { le: x.le, par: qui, type: 'courriel', texte: `Réponse reçue : ${objet}\n${texte.slice(0, 600)}` }] }));
    await x.prevenir(c, null, `Réponse de ${qui} : ${objet}`, texte.slice(0, 3000), '#/courriels', de);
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
