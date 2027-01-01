// Ce que le client d'une entreprise peut faire sans compte : lire, questionner, refuser, signer, demander.
// Et ce que le bureau demande au serveur : envoyer un document. Aucune dépendance : essayé dans tests/essai.html.
import { verifie, compterEnvoi, AVANT } from './verification.js';
import { nombre, cent, argentCents, taxes, totauxSoumission, totauxFacture, etatFacture, venteLead, encre, avisChoisis } from '../../../calcul.js';
import { echapper as e } from '../../../doc/texte.js';
import { soumissionHtml, extraHtml, styleDocument, decidee, dateEcrite } from '../../../doc/documents.js';
import { courrielHtml as gabarit, courrielTexte } from './courriel.js';
import { courrielPropose } from '../../../doc/messages.js';
import { enviesAuto } from './automatisations.js';
import { boitePrete, envoyerGmail } from './gmail.js';
import { alerterTelephones } from './telephone.js';
import { ACTIONS, abonne, payer, paiementOffert, recevoir, textoAuto } from './canaux.js';
import { proposerVisite, rappelsVeille } from './suivi.js';
import { suivreQuickBooks } from './quickbooks.js';
import { adresseReponses } from './courriels.js';

const hexa = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (t) => hexa(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const hasard = (n) => hexa(crypto.getRandomValues(new Uint8Array(n)));
class Refus extends Error { constructor(m, statut = 400, plus = {}) { super(m); Object.assign(this, { statut, plus }); } }
const exiger = (ok, m, statut, plus) => { if (!ok) throw new Refus(m, statut, plus); };
const ligne = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const texte = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);
export const courrielValide = (c) => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/.test(c);
const trace = (v) => { const t = String(v || ''); exiger(t.length > 500 && t.length < 300000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(t), 'Signez dans le cadre.'); return t; };
const jourIci = (d) => d.toLocaleDateString('fr-CA', { timeZone: 'America/Toronto' });
const couleur = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);
const PERIME = 'Ce lien n’est plus valide. Demandez-en un nouveau à l’entreprise.';

// ---------- Les trois documents ----------
// Ce que le client revoit d'une signature : jamais l'adresse IP ni l'appareil
const vue = (s) => (s ? { nom: s.nom, image: s.image, date: s.date } : null);
const extrasAcceptes = async (db, d, chantierId, sauf) => (await db.tous('extras', { compagnie_id: d.compagnie_id, chantier_id: chantierId })).filter((x) => x.statut === 'accepte' && x.id !== sauf).sort((a, b) => (String(a.accepte_le) < String(b.accepte_le) ? -1 : 1)).map((x) => ({ titre: x.titre, description: x.description || '', montant: cent(Number(x.montant)), accepte_par: x.accepte_par || '', signature: vue(x.signature) }));
const DOCS = {
  soumission: {
    table: 'soumissions', nom: (d) => `Soumission n° ${d.numero}`, bouton: 'Voir ma soumission', depart: ['brouillon'], ouverts: ['envoyee', 'ouverte', 'lue'], refuse: 'refusee', page: 'soumissions',
    premier: (d) => d.statut === 'brouillon', envoi: (le) => ({ statut: 'envoyee', envoyee_le: le, ouverte_le: null, lue_le: null }),
    motif: (d, auj) => (!ligne(d.client?.nom) ? 'Inscrivez le nom du client.' : totauxSoumission(d, d.lignes || []).net <= 0 ? 'Le total doit être plus grand que zéro.' : d.valide_jusqua && d.valide_jusqua < auj ? 'Cette soumission est échue : changez sa date de validité.' : ''),
    fiche: async (d) => { const t = totauxSoumission(d), options = (d.lignes || []).filter((l) => l.optionnel).length; return { titre: `Soumission n° ${d.numero}`, etiquette: options ? 'Total sans les options' : 'Total', montant: argentCents(t.total), sous: 'taxes comprises', lignes: [d.valide_jusqua && ['Valide jusqu’au', dateEcrite(d.valide_jusqua)], t.depot > 0 && ['Dépôt à la signature', argentCents(t.depot)], options > 0 && ['Options à choisir', String(options)]].filter(Boolean) }; },
    // Jamais le coûtant ni les heures : seulement ce que le document montre
    contenu: async (d, db) => ({ extras: await (async () => { const ch = db && decidee(d) ? await db.un('chantiers', { compagnie_id: d.compagnie_id, soumission_id: d.id }) : null; return ch ? extrasAcceptes(db, d, ch.id) : []; })(), numero: d.numero, client: { nom: d.client?.nom || '', adresse: d.client?.adresse || '' }, lignes: (d.lignes || []).map((l) => ({ ...(l.inclus ? { inclus: true } : {}), nom: l.nom, description: l.description || '', quantite: Number(l.quantite), prix: Number(l.prix), optionnel: Boolean(l.optionnel) })), rabais: nombre(d.rabais), depot_pct: nombre(d.depot_pct), valide_jusqua: d.valide_jusqua || null, debut_prevu: d.debut_prevu || null, note: d.note || '', conditions: d.conditions || '', style: d.style || '', photos: d.photos || [] })
  },
  extra: {
    table: 'extras', nom: (d) => `Extra : ${d.titre}`, bouton: 'Voir le changement', depart: ['propose'], ouverts: ['propose'], refuse: 'refuse', page: 'chantiers',
    premier: (d) => !d.envoye_le, envoi: (le) => ({ envoye_le: le }), motif: (d) => (nombre(d.montant) > 0 ? '' : 'Le prix doit être plus grand que zéro.'),
    fiche: async (d, db) => { const c = await db.un('chantiers', { id: d.chantier_id }); return { titre: d.titre, etiquette: 'Prix du changement', montant: argentCents(taxes(cent(Number(d.montant)), d.sans_taxes).total), sous: 'taxes comprises', lignes: [c?.nom && ['Chantier', c.nom]].filter(Boolean) }; },
    contenu: async (d, db) => { const c = await db.un('chantiers', { id: d.chantier_id }); const s = c?.soumission_id ? await db.un('soumissions', { id: c.soumission_id }) : null; return { soumission: s && decidee(s) ? { ...(await DOCS.soumission.contenu(s)), statut: s.statut, options_choisies: s.options_choisies || [], signature: vue(s.signature) } : null, autres: await extrasAcceptes(db, d, d.chantier_id, d.id), titre: d.titre, description: d.description || '', montant: cent(Number(d.montant)), chantier: { numero: c?.numero, nom: c?.nom || '' }, client: { nom: c?.client?.nom || '' } }; }
  },
  facture: {
    table: 'factures', nom: (d) => `Facture n° ${d.numero}`, bouton: 'Voir ma facture', depart: ['brouillon'], ouverts: ['envoyee'], page: 'factures',
    premier: (d) => d.statut === 'brouillon', envoi: (le) => ({ statut: 'envoyee', envoyee_le: le }), motif: (d) => (totauxFacture(d).total > 0 ? '' : 'Le total doit être plus grand que zéro.'),
    fiche: async (d, db, auj) => {
      const c = await db.un('chantiers', { id: d.chantier_id }), t = etatFacture(d, await db.tous('paiements', { compagnie_id: d.compagnie_id, facture_id: d.id }), auj), payee = t.solde <= 0 && t.paye > 0;
      return { titre: `Facture n° ${d.numero}`, etiquette: payee ? 'Payée au complet' : t.paye > 0 ? 'Solde à payer' : 'Montant à payer', montant: argentCents(payee ? t.total : t.solde), sous: 'taxes comprises', lignes: [!payee && d.echeance && ['À payer d’ici le', dateEcrite(d.echeance)], c?.nom && ['Chantier', c.nom], !payee && t.paye > 0 && ['Total de la facture', argentCents(t.total)], !payee && t.paye > 0 && ['Déjà payé', argentCents(t.paye)]].filter(Boolean) };
    },
    contenu: async (d, db) => { const c = await db.un('chantiers', { id: d.chantier_id }); return { numero: d.numero, type: d.type, client: { nom: d.client?.nom || '', adresse: d.client?.adresse || '' }, lignes: (d.lignes || []).map((l) => ({ nom: l.nom, montant: Number(l.montant), ...(l.description ? { description: l.description } : {}), ...(l.quantite ? { quantite: Number(l.quantite), prix: Number(l.prix) } : {}) })), retenue_pct: nombre(d.retenue_pct), le: d.le, echeance: d.echeance, note: d.note || '', chantier: c && { nom: c.nom || '', adresse: c.adresse || '' } }; }
  }
};
const vitrine = (c) => Object.fromEntries(['nom', 'logo', 'photo', 'adresse', 'telephone', 'courriel', 'site', 'rbq', 'ecriture'].map((k) => [k, c[k] || '']).concat([['couleur', couleur(c.couleur, '#242426')], ['accent', couleur(c.accent, '#ffd65a')]]));
const coordonneesClient = async (genre, d, db) => (genre === 'extra' ? (await db.un('chantiers', { id: d.chantier_id }))?.client : d.client) || {};

// ---------- Courriels ----------
const base64 = (t) => btoa(Array.from(new TextEncoder().encode(t), (o) => String.fromCharCode(o)).join(''));
const courrielHtml = (c, message, lien, bouton, plus) => gabarit(vitrine(c), message, lien, bouton, plus);
const pageSignee = (titre, c, corps) => { const v = vitrine(c); return `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(titre)}</title><style>body{max-width:820px;margin:24px auto;padding:0 16px;background:#f1f0ea}@media print{body{margin:0;background:#fff}}${styleDocument(v.couleur, v.accent, encre(v.couleur), encre(v.accent))}</style>${corps}</html>`; };


// ---------- Formulaire web ----------
const SOURCES = { meta: 'Publicité Meta', google: 'Publicité Google', reference: 'Référence', porte: 'Porte-à-porte', autre: 'Autre outil' };
const enTelephone = (v) => { const n = String(v || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); return n.length === 10 ? `${n.slice(0, 3)} ${n.slice(3, 6)}-${n.slice(6)}` : ''; };
const ecritures = (t) => { const [a, b, c] = t.split(/[ -]/); return [t, `${a}-${b}-${c}`, `(${a}) ${b}-${c}`, `${a} ${b} ${c}`, `${a}.${b}.${c}`, `${a}${b}${c}`, `1 ${a} ${b}-${c}`, `+1${a}${b}${c}`]; };

// Une photo du formulaire : un JPEG réduit par la page. Le serveur vérifie le contenu, pas seulement son nom.
const PHOTOS_MAX = 5;
function photoRecue(t) {
  exiger(typeof t === 'string' && t.length < 1400000 && /^\/9j\/[A-Za-z0-9+/]+=*$/.test(t), 'Une photo ne peut pas être lue. Retirez-la et réessayez.');
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
}

// deps : { db, courriel(message), membre (courriel connecté ou null), cron, ip, agent, site, maintenant() }
//   facultatifs, selon les clés du serveur : televerser(chemin, octets), stripe, texto, meta, intuit, coffre, creerCompte, config, secrets, adresse,
//   plusTard(travail) : finir après avoir répondu
// db : un(table, filtre), tous(table, filtre), maj(table, id, champs, conditions), inserer(table, ligne), retirer(table, filtre), prendre(cle, max, depuis, le)
export async function traiter(corps, deps) {
  const { db, courriel: poster, membre = null, site } = deps, maintenant = deps.maintenant ? deps.maintenant() : new Date(), le = maintenant.toISOString(), auj = jourIci(maintenant), action = corps?.action;
  const bien = (plus = {}) => ({ statut: 200, corps: { ok: true, ...plus } });
  const limiter = async (cle, max, heures, m) => { exiger(await place(cle, max, heures), m, 429); };
  const suivre = (genre, d, type, t, par) => db.inserer('suivis', { compagnie_id: d.compagnie_id, genre, cible: d.id, type, texte: t, par, le });
  const nouveauLien = async (genre, d, courriel, par) => { const jeton = hasard(32); await db.inserer('liens', { compagnie_id: d.compagnie_id, genre, cible: d.id, jeton_hache: await sha256(jeton), courriel, par, cree_le: le }); return `${site}/client.html#${jeton}`; };
  // Deux écritures au même moment : on relit et on recommence, rien n'est écrasé
  const modifier = async (table, id, changer) => { for (let k = 0; k < 4; k += 1) { const x = id && (await db.un(table, { id })); if (!x) return null; const fait = await db.maj(table, id, { ...changer(x), maj_le: le }, { maj_le: x.maj_le }); if (fait) return fait; } return null; };
  // Une alerte ou un courriel qui échoue n'annule jamais une signature déjà enregistrée
  const essayer = async (quoi) => { try { return await quoi(); } catch (x) { console.error(x); return false; } };

  // Compter et noter en un seul geste : deux demandes au même instant ne passent pas toutes les deux
  const place = (cle, max, heures) => db.prendre(cle, max, new Date(maintenant - heures * 36e5).toISOString(), le);
  const boites = async (c) => (c.courriel ? [c.courriel] : (await db.tous('membres', { compagnie_id: c.id, role: 'proprietaire' })).map((m) => m.courriel)).slice(0, 3);
  // Tout s'affiche dans la cloche du CRM ; l'entreprise choisit ce qui part aussi par courriel. Sans genre : toujours envoyé
  const parCourriel = async (c, genre) => !genre || avisChoisis(await db.un('reglages', { compagnie_id: c.id })).includes(genre);
  // Le téléphone de ceux qui l'ont activé sonne pour tout ce que fait un client, que le courriel soit coché ou non
  const surTelephones = (c, genre, titre, message, chemin) => plusTard(() => alerterTelephones(x, c, genre, titre, message, chemin));
  const alerter = async (c, genre, subject, message, chemin, repondreA) => { await surTelephones(c, genre, subject, message, chemin); return essayer(async () => (await parCourriel(c, genre)) && Promise.all((await boites(c)).map((to) => posterPour(c, { de: 'CRM', to, repondreA, subject, html: courrielHtml(c, message, `${site}${chemin}`, 'Ouvrir la fiche') })))); };
  // Une demande, d'où qu'elle vienne : la même personne garde sa fiche, une nouvelle en reçoit une, et l'entreprise est prévenue
  async function creerLead(c, { nom, tel = '', courriel = '', adresse = '', lat = null, lng = null, source, service = null, par = '', creation, ajout, objet, intro, photos = [], garderFiche = false }) {
    const connus = [...(courriel ? await db.tous('leads', { compagnie_id: c.id, courriel }) : []), ...(tel ? await db.tous('leads', { compagnie_id: c.id, telephone: ecritures(tel) }) : [])].sort((a, b) => (a.maj_le < b.maj_le ? 1 : -1)), qui = par || source;
    // Un client déjà vendu qui appelle ou écrit reste dans sa fiche ; pour une nouvelle demande, il en faut une autre
    const deja = connus.find((l) => !['service', 'perdu'].includes(l.etape)) || (garderFiche && connus[0]), id = deja?.id || crypto.randomUUID(), suite = { activite: 'Appel', relance_le: auj, relance_heure: '' }, chemins = [];
    const place15 = photos.length && deps.placePhotos ? await deps.placePhotos(c.id).catch(() => true) : true;
    for (const p of place15 === false ? [] : photos) { const chemin = `${c.id}/demandes/${id}/${crypto.randomUUID()}.jpg`; if (await essayer(async () => { await deps.televerser(chemin, p); return true; })) chemins.push(chemin); }
    const note = { le, par: ajout.recu ? deja?.contact || nom : qui, ...ajout, ...(chemins.length ? { photos: chemins } : {}) };
    const lead = (deja && (await modifier('leads', deja.id, (l) => ({ ...suite, historique: [...(l.historique || []), note], services: [...new Set([...(l.services || []), ...(service ? [service.cle] : [])])] })))) || (await db.inserer('leads', {
      id, compagnie_id: c.id, entreprise: nom, contact: nom, telephone: tel, courriel, adresse, lat, lng, source: SOURCES[source] || source || 'Site web', etape: 'nouveau', etape_depuis: le, consentement: true, ...suite,
      publicite: service?.cle || '', services: service ? [service.cle] : [], historique: [{ le, par: qui, type: 'creation', web: true, texte: creation, etape: 'nouveau' }, note], cree_le: le, maj_le: le }));
    const garnir = (t) => t.replaceAll('{nom}', lead.contact || lead.entreprise || nom);
    await alerter(c, 'demande', garnir(objet), [garnir(intro), [tel, courriel, adresse].filter(Boolean).join('\n'), note.texte, chemins.length && `${chemins.length} photo${chemins.length > 1 ? 's' : ''} dans la fiche.`, 'Rappelez vite : les premières minutes comptent.'].filter(Boolean).join('\n\n'), `/#/pipeline/${lead.id}`, courriel || undefined);
    return lead;
  }
  const plusTard = (travail) => (deps.plusTard ? deps.plusTard(() => essayer(travail)) : essayer(travail));
  // Korpo paie les courriels qui partent de son adresse : 3 500 par entreprise par mois. Ceux aux clients partent de la boîte de l’entreprise
  const posterPour = async (c, m) => (await place(`total:courriels:${c.id}:${auj.slice(0, 7)}`, 3500, 24 * 31)) && poster(m);
  const x = { posterPour, surTelephones, db, deps, membre, site, plusTard, maintenant, le, auj, bien, exiger, limiter, place, modifier, essayer, poster, prevenir: alerter, creerLead, ligne, texte, courrielValide, enTelephone, sha256, hasard, jourIci, courrielHtml };

  // Un courriel au client part de la boîte de l'entreprise, jamais de l'adresse du CRM : sans boîte reliée, rien ne part.
  const parBoite = deps.envoiBoite || envoyerGmail, prete = deps.boitePrete || boitePrete;
  const auClient = async (c, par, to, subject, message, lien, bouton, fiche = null, personnel = true, repondreA = '') => {
    const html = courrielHtml(c, message, lien, bouton, { fiche, repondre: true, personnel }), voie = await essayer(() => parBoite(x, c, par, { de: c.nom, to, subject, html, ...(repondreA ? { repondreA } : {}), texte: courrielTexte(message, lien, bouton, fiche) }));
    return { voie };
  };

  try {
    if (deps.canal) return { statut: 200, brut: await recevoir(x, deps.canal) };
    if (Object.hasOwn(ACTIONS, action || '')) return await ACTIONS[action](x, corps);

    // ---------- Le bureau envoie un document, une relance, une réponse, ou demande un lien ----------
    if (action === 'envoyer') {
      const g = Object.hasOwn(DOCS, corps.genre) && DOCS[corps.genre], d = g && membre && (await db.un(g.table, { id: String(corps.id || '') }));
      const moi = d && (await db.un('membres', { compagnie_id: d.compagnie_id, courriel: membre })), c = moi && (await db.un('compagnies', { id: d.compagnie_id }));
      // Même réponse pour « n'existe pas » et « pas à vous »
      exiger(c && c.actif !== false && moi.role !== 'equipe' && (moi.role !== 'vendeur' || corps.genre === 'soumission'), 'Document introuvable.', 404);
      exiger(d.statut !== 'annulee', 'Ce document est annulé.', 409);
      exiger(abonne(c, auj), 'Votre essai est terminé. Abonnez-vous pour envoyer des documents.', 402);
      // Avant la vérification : seulement à soi-même, pour voir le résultat
      const essai = !verifie(x, c);
      exiger(!essai || (corps.lienSeul !== true && ligne(corps.courriel, 160).toLowerCase() === membre), `${AVANT} En attendant, envoyez le document à votre propre courriel (${membre}) pour voir le résultat.`, 403);
      // Un aperçu montre la page sans rien envoyer : ni statut, ni compte d'envoi, ni trace
      const apercu = corps.apercu === true, premier = g.premier(d) && !apercu, ouvert = g.ouverts.includes(d.statut), seul = apercu || corps.lienSeul === true, adresse = ligne(corps.courriel, 160).toLowerCase();
      const motif = premier || (ouvert && !seul && !corps.reponse) ? g.motif(d, auj) : '';
      exiger(!motif, motif);
      const objet = ligne(corps.objet, 150), message = texte(corps.message, 3000);
      exiger(seul || courrielValide(adresse), 'Courriel invalide.');
      exiger(seul || (objet && message), 'Écrivez un objet et un message.');
      if (!apercu) await compterEnvoi(x, c);
      const fiche = seul || corps.reponse ? null : await g.fiche(d, db, auj);
      // Marqué avant l'envoi, puis remis comme avant si le courriel ne part pas
      const champs = g.envoi(le), avant = Object.fromEntries(Object.keys(champs).map((k) => [k, d[k] ?? null]));
      if (premier) exiger(await db.maj(g.table, d.id, champs, { statut: g.depart }), 'Ce document vient de changer. Rechargez la page.', 409);
      const lien = await nouveauLien(corps.genre, d, apercu ? 'apercu' : adresse, membre);
      // Un essai va à la personne elle-même : il peut partir du CRM, aucun client ne le voit
      const parti = seul ? {} : essai ? ((await essayer(() => posterPour(c, { de: c.nom, to: adresse, repondreA: membre, subject: `[Essai] ${objet}`, html: courrielHtml(c, message, lien, g.bouton, { fiche, repondre: true }) }))) ? { voie: 'crm' } : { voie: 'panne' }) : await auClient(c, membre, adresse, objet, message, lien, g.bouton, fiche);
      if (!seul && !['gmail', 'crm'].includes(parti?.voie)) {
        if (premier) await db.maj(g.table, d.id, avant);
        if (parti?.voie === 'panne') throw new Refus('Le courriel n’a pas pu partir. Rien n’a été envoyé.', 502);
        throw new Refus(`${parti?.voie === 'perdu' ? 'Votre courriel s’est déconnecté. Reconnectez-le' : 'Connectez votre courriel'} dans la page Automatisations, pour envoyer. En attendant, utilisez « Obtenir un lien ». Rien n’a été envoyé.`, 409);
      }
      const type = corps.reponse ? 'reponse' : seul ? 'lien' : premier ? 'envoi' : 'relance';
      if (!apercu) await suivre(corps.genre, d, type, type === 'reponse' ? message : adresse, moi.nom || membre);
      return bien({ lien, ...parti });
    }

    // ---------- Relances automatiques : appelées par l'horloge du serveur, jamais par une page ----------
    if (action === 'relances') {
      exiger(deps.cron === true, 'Action inconnue.', 404);
      const heure = Number(maintenant.toLocaleString('en-CA', { timeZone: 'America/Toronto', hour: 'numeric', hour12: false })), rang = new Date(`${auj}T12:00:00Z`).getUTCDay();
      let parties = 0;
      await essayer(() => rappelsVeille(x, heure));
      if (heure >= 9 && heure < 17 && rang > 0 && rang < 6) for (const r of await db.tous('reglages', { relance_auto: true })) {
        const c = await db.un('compagnies', { id: r.compagnie_id });
        if (!c || c.actif === false || !abonne(c, auj) || !verifie(x, c)) continue;
        for (const s of await db.tous('soumissions', { compagnie_id: c.id, statut: DOCS.soumission.ouverts })) await essayer(async () => {
          // Une personne qui ne veut plus être contactée ne reçoit aucun rappel automatique
          if (s.lead_id && (await db.un('leads', { id: s.lead_id, compagnie_id: c.id }))?.ne_pas_appeler) return;
          const suivis = (await db.tous('suivis', { compagnie_id: c.id, genre: 'soumission', cible: s.id })).filter((x) => x.le >= s.envoyee_le).sort((a, b) => (a.le < b.le ? -1 : 1)), dernier = suivis.at(-1), relances = suivis.filter((x) => x.type === 'relance').length;
          const envoi = (await db.tous('liens', { genre: 'soumission', cible: s.id })).filter((x) => x.courriel).sort((a, b) => (a.cree_le < b.cree_le ? 1 : -1))[0], attente = (maintenant - new Date(dernier?.le || s.envoyee_le)) / 864e5;
          // Trois jours, puis cinq jours de plus ; jamais plus de deux, jamais si le client attend notre réponse
          if (!envoi || relances > 1 || attente < (relances ? 5 : 3) || dernier?.type === 'question' || (s.valide_jusqua && s.valide_jusqua < auj)) return;
          // Sans boîte reliée, rien ne partirait : ne pas entamer la limite du jour à chaque heure
          if (!(await prete(x, c, envoi.par))) return;
          await compterEnvoi(x, c);
          const moi = await db.un('membres', { compagnie_id: c.id, courriel: envoi.par });
          const lien = await nouveauLien('soumission', s, envoi.courriel, envoi.par);
          const m = courrielPropose('soumission', 'relance', s, { nom: s.client?.nom, moi: moi?.nom, compagnie: c.nom });
          if ((await auClient(c, envoi.par, envoi.courriel, m.objet, `${m.message}\n\nPour ne plus recevoir de rappels, répondez simplement STOP.`, lien, DOCS.soumission.bouton, await DOCS.soumission.fiche(s, db, auj), true, await adresseReponses(x, c)))?.voie === 'gmail') { await suivre('soumission', s, 'relance', envoi.courriel, 'Relance automatique'); parties += 1; }
        });
      }
      if (heure >= 9 && heure < 17 && rang > 0 && rang < 6) parties += (await essayer(() => enviesAuto(x, { prete, abonne, verifie, essayer, compterEnvoi, auClient, modifier, nouveauLien, suivre, adresseReponses, ouverts: DOCS.soumission.ouverts, bouton: DOCS.soumission.bouton }))) || 0;
      return bien({ parties, quickbooks: await essayer(() => suivreQuickBooks(x)) });
    }

    // ---------- Formulaire de demande, sur le site de l'entreprise ou dans une publicité ----------
    if (action === 'formulaire' || action === 'demande') {
      const c = await db.un('compagnies', { id: String(corps.compagnie || '') });
      exiger(c && c.actif !== false, 'Ce formulaire n’existe plus.', 404);
      exiger(verifie(x, c), 'Ce formulaire n’est pas encore activé.', 403);
      const services = ((await db.un('reglages', { compagnie_id: c.id }))?.services || []).map(({ cle, nom }) => ({ cle, nom }));
      if (action === 'formulaire') return bien({ compagnie: vitrine(c), services, photos: deps.televerser ? PHOTOS_MAX : 0 });
      if (corps.site_web) return bien(); // champ caché : seul un robot le remplit
      exiger(nombre(corps.duree) >= 3000, 'Un instant : réessayez dans quelques secondes.', 429);
      const nom = ligne(corps.nom, 120), tel = enTelephone(corps.telephone), courriel = ligne(corps.courriel, 160).toLowerCase(), details = texte(corps.details, 2000), service = services.find((x) => x.cle === corps.service);
      exiger(nom.length >= 2, 'Inscrivez votre nom.');
      exiger(tel || !ligne(corps.telephone), 'Vérifiez votre numéro de téléphone : il faut 10 chiffres.');
      exiger(!courriel || courrielValide(courriel), 'Vérifiez votre courriel.');
      exiger(tel || courriel, 'Laissez un téléphone ou un courriel pour qu’on puisse vous répondre.');
      exiger(corps.consentement === true, 'Cochez la case pour qu’on puisse vous répondre.');
      await limiter(`demande:${(await sha256(`${c.id} ${deps.ip || ''}`)).slice(0, 32)}`, 5, 1, 'Vous avez déjà envoyé plusieurs demandes. Appelez-nous plutôt.');
      await limiter(`demandes:${c.id}`, 60, 1, 'Trop de demandes en ce moment. Appelez-nous plutôt.');
      const photos = (deps.televerser && Array.isArray(corps.photos) ? corps.photos : []).slice(0, PHOTOS_MAX).map(photoRecue);
      await creerLead(c, { nom, tel, courriel, adresse: ligne(corps.adresse, 200), lat: (Math.abs(corps.lat) <= 90 && Number(corps.lat)) || null, lng: (Math.abs(corps.lng) <= 180 && Number(corps.lng)) || null, source: Object.hasOwn(SOURCES, corps.source) ? corps.source : 'Site web', service, par: 'Formulaire web', creation: 'Client ajouté par le formulaire web', photos,
        ajout: { type: 'note', texte: [service && `Service demandé : ${service.nom}`, details].filter(Boolean).join('\n') || 'Demande reçue sans détail.' }, objet: 'Nouvelle demande : {nom}', intro: '{nom} vient de remplir votre formulaire.' });
      // N'importe qui peut remplir ce formulaire : deux textos par jour au même numéro, et un prénom fait de lettres seulement
      if (tel) await essayer(async () => (await x.place(`texto-demande:${(await sha256(String(tel).replace(/\D/g, '').slice(-10))).slice(0, 32)}`, 2, 24)) && textoAuto(x, c, 'demande', tel, nom.split(' ')[0].replace(/[^\p{L}'’-]/gu, '').slice(0, 20)));
      if (tel) await essayer(() => proposerVisite(x, c, tel));
      return bien();
    }

    // ---------- Actions du client : le jeton du lien est la seule clé ----------
    const jeton = String(corps?.jeton || '');
    exiger(/^[0-9a-f]{64}$/.test(jeton), PERIME, 404);
    const lien = await db.un('liens', { jeton_hache: await sha256(jeton) });
    // Un lien vit un an ; ensuite l'entreprise renvoie le document
    exiger(lien && !(maintenant - new Date(lien.cree_le) > 365 * 864e5), PERIME, 404);
    const g = DOCS[lien.genre], [d, c, r] = await Promise.all([db.un(g.table, { id: lien.cible }), db.un('compagnies', { id: lien.compagnie_id }), db.un('reglages', { compagnie_id: lien.compagnie_id })]);
    exiger(d && d.compagnie_id === lien.compagnie_id && c && c.actif !== false, PERIME, 404);
    const maison = { compagnie: vitrine(c) }, essai = !verifie(x, c);
    exiger(d.statut !== 'annulee', 'Ce document a été annulé par l’entreprise.', 410, maison);
    exiger(d.statut !== 'brouillon' || (action === 'ouvrir' && corps.apercu === true && lien.courriel === 'apercu'), 'L’entreprise est en train de modifier ce document. Réessayez un peu plus tard.', 409, maison);
    const contenu = await g.contenu(d, db), version = await sha256(JSON.stringify([lien.genre, d.id, contenu])), ouvert = g.ouverts.includes(d.statut), echue = Boolean(ouvert && contenu.valide_jusqua && contenu.valide_jusqua < auj);
    const client = await coordonneesClient(lien.genre, d, db), nomClient = client.nom || 'Votre client';

    if (action === 'ouvrir') {
      if (corps.apercu !== true) {
        if (lien.genre === 'soumission' && d.statut === 'envoyee' && (await db.maj('soumissions', d.id, { statut: 'ouverte', ouverte_le: le }, { statut: ['envoyee'] }))) await suivre('soumission', d, 'ouverture', '', nomClient);
        if (lien.genre === 'facture' && !d.vue_le && (await db.maj('factures', d.id, { vue_le: le }, { vue_le: null }))) await suivre('facture', d, 'ouverture', '', nomClient);
      }
      const s = d.signature, chantier = lien.genre === 'soumission' && decidee(d) ? await db.un('chantiers', { compagnie_id: c.id, soumission_id: d.id }) : null, dates = chantier ? await db.tous('affectations', { compagnie_id: c.id, chantier_id: chantier.id }) : [];
      // Une facture reprend les conditions que le client a signées, sinon celles de l'entreprise
      const vendue = lien.genre === 'facture' && d.chantier_id ? await db.un('soumissions', { id: (await db.un('chantiers', { id: d.chantier_id }))?.soumission_id || '00000000-0000-0000-0000-000000000000' }) : null;
      return bien({ genre: lien.genre, ...maison, essai, version, echue, ouvert, document: { ...contenu, statut: d.statut, options_choisies: d.options_choisies || null, signature: s ? { nom: s.nom, image: s.image, date: s.date } : null },
        reglages: { conditions: lien.genre === 'facture' ? vendue?.conditions || r?.conditions || '' : '', no_tps: r?.no_tps || '', no_tvq: r?.no_tvq || '', paiement_texte: essai ? '' : r?.paiement_texte || '', interac_courriel: essai ? '' : r?.interac_courriel || '' },
        ...(lien.genre === 'facture' ? { etat: { ...etatFacture(d, await db.tous('paiements', { compagnie_id: d.compagnie_id, facture_id: d.id }), auj), enLigne: await paiementOffert(x, c) } } : {}),
        ...(chantier && chantier.statut !== 'annule' ? { chantier: { statut: chantier.statut, debut: dates.map((a) => a.debut).sort()[0] || null, fin: dates.map((a) => a.fin).sort().at(-1) || null } } : {}),
        echanges: (await db.tous('suivis', { compagnie_id: c.id, genre: lien.genre, cible: d.id })).filter((x) => ['question', 'reponse'].includes(x.type)).sort((a, b) => (a.le < b.le ? -1 : 1)).map((x) => ({ type: x.type, texte: x.texte, par: x.par, le: x.le })) });
    }
    if (action === 'lu') {
      if (lien.genre === 'soumission' && corps.apercu !== true && (await db.maj('soumissions', d.id, { statut: 'lue', lue_le: le }, { statut: ['envoyee', 'ouverte'] }))) await suivre('soumission', d, 'lecture', '', nomClient);
      return bien();
    }

    // Un envoi d'essai se regarde, sans plus : ni signature, ni message, ni paiement
    exiger(!essai, 'Ceci est un essai : l’entreprise n’est pas encore vérifiée.', 403);
    // Un membre retiré ne reçoit plus rien : son envoi revient à l'entreprise
    const bureau = courrielValide(lien.par || '') && (await db.un('membres', { compagnie_id: c.id, courriel: lien.par })) ? lien.par : c.courriel, dansCrm = `${site}/#/${g.page}/${lien.genre === 'extra' ? d.chantier_id : d.id}`, titre = g.nom(d);
    const prevenir = async (genre, subject, message, plus = {}) => { await surTelephones(c, genre, subject, message, dansCrm.slice(site.length)); return essayer(async () => (await parCourriel(c, genre)) && Promise.all([...new Set([bureau, plus.tous && c.courriel].filter((x) => courrielValide(x || '')))].map((to) => posterPour(c, { de: 'CRM', to, repondreA: courrielValide(client.courriel || '') ? client.courriel : undefined, subject, html: courrielHtml(c, message, dansCrm, 'Ouvrir dans le CRM'), attachments: plus.attachments })))); };

    if (action === 'question') {
      const q = texte(corps.texte, 2000);
      exiger(q.length > 2, 'Écrivez votre question.');
      await limiter(`question:${lien.cible}`, 20, 24, 'Vous avez envoyé plusieurs messages aujourd’hui. Appelez-nous plutôt.');
      await suivre(lien.genre, d, 'question', q, nomClient);
      await prevenir('question', `Question de ${nomClient} · ${titre}`, `${nomClient} vous demande :\n\n${q}`);
      return bien();
    }

    if (action === 'payer' && lien.genre === 'facture') return await payer(x, { d, c, titre, client });
    exiger(lien.genre !== 'facture', 'Action inconnue.');
    exiger(ouvert, decidee(d) || d.statut === 'accepte' ? 'Ce document est déjà accepté.' : 'Ce document n’attend plus de réponse.', 409);

    if (action === 'refuser') {
      const raison = texte(corps.texte, 1000);
      exiger(await db.maj(g.table, d.id, { statut: g.refuse }, { statut: g.ouverts }), 'Ce document vient de changer. Rechargez la page.', 409);
      await suivre(lien.genre, d, 'refus', raison, nomClient);
      await prevenir('refus', `${titre} : refusé par ${nomClient}`, `${nomClient} a refusé.${raison ? `\n\nRaison donnée : ${raison}` : '\n\nAucune raison donnée. Un appel peut encore tout changer.'}`);
      return bien();
    }

    if (action === 'signer') {
      exiger(corps.consentement === true, 'Cochez la case d’acceptation.');
      const nom = ligne(corps.nom, 120), dessin = trace(corps.signature);
      exiger(nom.length > 2, 'Inscrivez votre nom complet.');
      exiger(corps.version === version, 'Ce document vient d’être modifié. Relisez-le avant de signer.', 409);
      exiger(!echue, 'Cette soumission est échue. Demandez une mise à jour à l’entreprise.', 410);
      const soumission = lien.genre === 'soumission';
      // Les options et les montants sont refaits ici : ce que la page affiche ne compte pas
      const choisies = soumission ? [...new Set(Array.isArray(corps.options) ? corps.options : [])].sort((a, b) => a - b) : [];
      exiger(choisies.every((k) => Number.isInteger(k) && d.lignes[k]?.optionnel), 'Une option n’existe plus. Rechargez la page.', 409);
      const t = soumission ? totauxSoumission({ ...d, options_choisies: choisies }) : { net: cent(Number(d.montant)), ...taxes(cent(Number(d.montant)), d.sans_taxes), depot: 0 };
      exiger(t.net > 0, 'Choisissez au moins une option.');
      const signature = { nom, image: dessin, date: le, ip: deps.ip || 'inconnue', agent: String(deps.agent || '').slice(0, 300), net: t.net, total: t.total, depot: t.depot };
      signature.empreinte = await sha256(JSON.stringify([lien.genre, d.id, contenu, choisies, signature]));
      const signe = await db.maj(g.table, d.id, soumission ? { statut: 'acceptee', acceptee_le: le, options_choisies: choisies, signature } : { statut: 'accepte', accepte_par: nom, accepte_le: le, signature }, { statut: g.ouverts, ...(d.maj_le ? { maj_le: d.maj_le } : {}) });
      exiger(signe, 'Ce document vient de changer. Rechargez la page.', 409);

      await essayer(() => suivre(lien.genre, d, 'signature', argentCents(t.total), nom));
      if (soumission) await essayer(async () => {
        const client2 = (await db.un('etapes', { compagnie_id: c.id, etape: 'service' }))?.nom || 'Client';
        await modifier('leads', d.lead_id, (l) => venteLead(l, t.net, `Soumission n° ${d.numero} acceptée et signée en ligne : ${argentCents(t.net)} avant taxes`, nom, client2, le, d.id));
      }); else await essayer(() => modifier('chantiers', d.chantier_id, (x) => ({ notes: [...(x.notes || []), { le, par: nom, type: 'etape', texte: `Extra « ${d.titre} » : accepté et signé en ligne` }] })));

      const copie = (preuve) => (soumission ? soumissionHtml({ ...contenu, statut: 'acceptee', options_choisies: choisies, signature }, vitrine(c), { preuve, interac: r?.interac_courriel }) : extraHtml({ ...contenu, signature }, vitrine(c), { ...contenu, preuve })), fichier = (preuve) => [{ filename: soumission ? `soumission-${d.numero}-signee.html` : 'extra-signe.html', contenu: pageSignee(`${titre}, signée`, c, copie(preuve)) }];
      const chez = [lien.courriel, client.courriel].find((x) => courrielValide(x || '')), adresseClient = chez && (await essayer(() => nouveauLien(lien.genre, d, chez, lien.par)));
      const envoyes = chez && (await essayer(() => parBoite(x, c, lien.par, { de: c.nom, to: chez, subject: `${titre} : votre copie signée`, html: courrielHtml(c, `Merci ${nom},\n\nVotre accord est enregistré. Total : ${argentCents(t.total)}, taxes comprises.${t.depot ? `\n\nDépôt à la signature : ${argentCents(t.depot)}.${r?.paiement_texte ? `\n${r.paiement_texte}` : ''}` : ''}\n\nVotre copie signée est jointe. Vous pouvez aussi la revoir en ligne.`, adresseClient || `${site}/client.html#${jeton}`, g.bouton), texte: `Votre accord est enregistré. Total : ${argentCents(t.total)}, taxes comprises. Votre copie signée est jointe.`, pieces: fichier(false).map((f) => ({ type: 'text/html', nom: f.filename, base64: base64(f.contenu) })) }))) === 'gmail';
      await prevenir('vente', `Signé : ${titre} · ${nomClient}`, `${nom} vient de signer.\n\nTotal : ${argentCents(t.total)}, taxes comprises (${argentCents(t.net)} avant taxes).${t.depot ? `\nDépôt attendu : ${argentCents(t.depot)}.` : ''}`, { tous: true, attachments: fichier(true) });
      return bien({ courriel: Boolean(envoyes) });
    }
    throw new Refus('Action inconnue.');
  } catch (x) {
    if (x instanceof Refus) return { statut: x.statut, corps: { ok: false, erreur: x.message, ...x.plus } };
    console.error(x);
    // Korpo est averti des pannes, au plus une fois par heure. Aucun détail de client dans le courriel
    try { if (await place('alerte:panne', 1, 1)) await poster({ de: 'CRM Korpo', to: 'info@korposolutions.com', subject: 'CRM : une erreur sur le serveur', html: `<p>Action : ${String(action || deps.canal?.canal || 'inconnue').replace(/[^\w-]/g, '')}</p><p>Type : ${String(x?.code || x?.name || 'Error').replace(/[^\w-]/g, '')}</p><p>Détail dans les journaux de la fonction crm-client, à ${le}.</p>` }); } catch (_e) { /* l’alerte ne doit jamais aggraver la panne */ }
    return { statut: 500, corps: { ok: false, erreur: 'Le serveur n’a pas pu répondre. Réessayez dans un instant.' } };
  }
}
