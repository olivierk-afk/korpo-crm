// Messenger et Instagram : les messages de la page reliée arrivent dans la même boîte que les courriels.
// Éteint tant que Meta n'a pas approuvé l'application (META_MESSAGES=oui).
import { abonne, devoiler, membreDe } from './commun.js';
import { envoyerTexto } from './lignes.js';
import { URGENT } from './suivi.js';

const NOMS = { messenger: 'Messenger', instagram: 'Instagram', texto: 'Texto' };
const UN_JOUR = 864e5; // Meta : réponse libre pendant 24 heures après le message du client

const pageDe = async (x, canal, id) => (canal === 'messenger' ? x.db.un('branchements', { genre: 'meta', cle: id, actif: true }) : (await x.db.tous('branchements', { genre: 'meta', actif: true })).find((y) => y.donnees?.ig === id));
const inscrire = (x, champs) => x.db.inserer('courriels', { cree_le: x.le, archive: false, cc: '', html: '', pieces: [], ...champs });

// Appelée après la vérification de la signature de Meta
export async function recevoirMessages(x, corps) {
  const canal = corps.object === 'instagram' ? 'instagram' : 'messenger';
  for (const entree of corps.entry || []) for (const m of entree.messaging || []) {
    // « echo » : une réponse écrite directement dans Messenger ou Instagram
    const ref = String(m.message?.mid || '').slice(0, 300), echo = Boolean(m.message?.is_echo), contact = String((echo ? m.recipient : m.sender)?.id || '');
    if (!ref || !/^\d{1,40}$/.test(contact)) continue;
    const b = await pageDe(x, canal, String(entree.id || '')), c = b && (await x.db.un('compagnies', { id: b.compagnie_id }));
    if (!c || c.actif === false || (await x.db.un('courriels', { compagnie_id: c.id, ref })) || !(await x.place(`messages:${c.id}`, 500, 1))) continue;
    const avant = await x.db.un('courriels', { compagnie_id: c.id, canal, contact, sens: 'recu' });
    let nom = avant?.de;
    if (!nom) try { const p = await x.deps.meta('GET', contact, { fields: canal === 'instagram' ? 'name,username' : 'name', access_token: await devoiler(x, b.donnees.jeton) }); nom = x.ligne(p.name || p.username, 120); } catch { /* Meta ne donne pas toujours le nom */ }
    nom ||= `Client ${NOMS[canal]}`;
    const texte = String(m.message.text || '').slice(0, 8000) || `(Fichier ou image : ouvrez-le dans ${NOMS[canal]}.)`;
    await inscrire(x, { compagnie_id: c.id, lead_id: avant?.lead_id || null, sens: echo ? 'envoye' : 'recu', canal, contact, de: echo ? b.donnees.page : nom, a: echo ? nom : b.donnees.page, objet: NOMS[canal], texte, ref, lu: echo, par: '', urgent: !echo && URGENT.test(texte) });
    // Un avis par heure et par personne, pas un par message
    if (!echo && (await x.place(`avis-message:${c.id}:${contact}`, 1, 1))) await x.prevenir(c, null, `Message ${NOMS[canal]} de ${nom}`, texte.slice(0, 3000), '#/courriels');
  }
}

export const ACTIONS_MESSAGES = {
  // La conversation devient un client : même numéro ou même courriel, on la relie à la fiche qui existe déjà
  message_client: async (x, corps) => {
    const { c, m } = await membreDe(x, corps.compagnie, true), canal = String(corps.canal), contact = String(corps.contact || '');
    const nom = x.ligne(corps.nom, 120), tel = x.ligne(corps.telephone, 40), courriel = x.ligne(corps.courriel, 160).toLowerCase(), adresse = x.ligne(corps.adresse, 200);
    const entreprise = x.ligne(corps.entreprise, 120), note = x.ligne(corps.note, 300), heure = /^([01]\d|2[0-3]):[0-5]\d$/.test(corps.heure) ? corps.heure : '';
    x.exiger(abonne(c, x.auj), 'Votre essai est terminé. Abonnez-vous pour ajouter des clients.', 402);
    x.exiger(m.role !== 'vendeur', 'Cette conversation n’est pas disponible.', 404);
    x.exiger(Object.hasOwn(NOMS, canal) && nom, 'Écrivez le nom du client.');
    x.exiger(!courriel || x.courrielValide(courriel), 'Ce courriel n’est pas valide.');
    x.exiger(!tel || tel.replace(/\D/g, '').length >= 10, 'Ce numéro de téléphone est incomplet.');
    const lignes = await x.db.tous('courriels', { compagnie_id: c.id, canal, contact });
    x.exiger(lignes.length, 'Cette conversation n’est pas disponible.', 404);
    const dix = (t) => String(t || '').replace(/\D/g, '').slice(-10), par = m.nom || m.courriel;
    // Mêmes coordonnées qu'une fiche existante : rien ne se fait sans le choix de la personne (fusionner ou créer)
    const pareils = (await x.db.tous('leads', { compagnie_id: c.id })).filter((l) => (tel && dix(l.telephone) === dix(tel)) || (courriel && String(l.courriel || '').toLowerCase() === courriel))
      .sort((a, b) => ['service', 'perdu'].includes(a.etape) - ['service', 'perdu'].includes(b.etape) || String(b.maj_le || '').localeCompare(String(a.maj_le || '')));
    if (pareils.length && !['creer', 'fusionner'].includes(corps.choix)) return x.bien({ double: { id: pareils[0].id, nom: pareils[0].entreprise || pareils[0].contact || 'Client sans nom' } });
    const deja = corps.choix === 'fusionner' ? pareils.find((l) => l.id === corps.fiche) || pareils[0] : null;
    // La fiche déjà ouverte reçoit ce qui lui manquait
    if (deja) await x.modifier('leads', deja.id, (l) => ({ telephone: l.telephone || tel, courriel: l.courriel || courriel, adresse: l.adresse || adresse, historique: [...(l.historique || []), { le: x.le, par, type: 'note', texte: `Conversation ${NOMS[canal]} reliée à la fiche.${note ? ` Quand rappeler : ${note}` : ''}` }] }));
    const lead = deja || (await x.db.inserer('leads', { id: crypto.randomUUID(), compagnie_id: c.id, entreprise: entreprise || nom, contact: nom, telephone: tel, courriel, adresse, source: NOMS[canal], etape: 'nouveau', etape_depuis: x.le, activite: 'Appel', relance_le: x.auj, relance_heure: heure, consentement: true, services: [], historique: [{ le: x.le, par, type: 'creation', texte: `Client créé à partir d’une conversation ${NOMS[canal]}`, etape: 'nouveau' }, ...(note ? [{ le: x.le, par, type: 'note', texte: `Quand rappeler : ${note}` }] : [])], cree_le: x.le, maj_le: x.le }));
    for (const y of lignes) await x.db.maj('courriels', y.id, { lead_id: lead.id });
    return x.bien({ lead: lead.id, existait: Boolean(deja) });
  },
  message_repondre: async (x, corps) => {
    const { c, m } = await membreDe(x, corps.compagnie, true), canal = String(corps.canal), contact = String(corps.contact || ''), texte = String(corps.texte || '').trim();
    x.exiger(abonne(c, x.auj), 'Votre essai est terminé. Abonnez-vous pour répondre aux messages.', 402);
    x.exiger(Object.hasOwn(NOMS, canal) && texte, 'Écrivez votre réponse.');
    x.exiger(texte.length <= 1000, 'Votre message dépasse 1 000 caractères.');
    const recus = (await x.db.tous('courriels', { compagnie_id: c.id, canal, contact, sens: 'recu' })).sort((a, b) => String(a.cree_le).localeCompare(String(b.cree_le))), dernier = recus.at(-1);
    x.exiger(dernier && (m.role !== 'vendeur' || dernier.lead_id), 'Cette conversation n’est pas disponible.', 404);
    // Texto : par la ligne de l'entreprise, sans délai de Meta ; l'envoi s'inscrit lui-même dans la boîte
    if (canal === 'texto') { await envoyerTexto(x, c, contact, texte); return x.bien(); }
    x.exiger(x.maintenant - new Date(dernier.cree_le) < UN_JOUR, `Plus de 24 heures ont passé : Meta ne permet plus de répondre d’ici. Répondez dans ${NOMS[canal]}.`, 409);
    const b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'meta', actif: true });
    x.exiger(b && x.deps.meta && x.deps.config.meta_messages, 'Reliez votre page Facebook dans les Réglages.', 409);
    x.exiger(await x.place(`envoi-message:${c.id}`, 300, 24), 'Limite de messages atteinte pour aujourd’hui.', 429);
    let r;
    try { r = await x.deps.meta('POST', `${b.cle}/messages`, { recipient: JSON.stringify({ id: contact }), messaging_type: 'RESPONSE', message: JSON.stringify({ text: texte }), access_token: await devoiler(x, b.donnees.jeton) }); }
    catch { x.exiger(false, `${NOMS[canal]} a refusé le message. Reliez de nouveau votre page ou répondez dans ${NOMS[canal]}.`, 502); }
    await x.essayer(() => inscrire(x, { compagnie_id: c.id, lead_id: dernier.lead_id || null, sens: 'envoye', canal, contact, de: b.donnees.page, a: dernier.de, objet: NOMS[canal], texte, ref: r?.message_id || null, lu: true, par: m.nom || m.courriel }));
    return x.bien();
  }
};
