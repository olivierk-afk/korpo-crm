// Les données de l'entreprise connectée, gardées en mémoire et relues à chaque page.
// Chaque tableau est remplacé (jamais modifié sur place) : les regroupements se recalculent seuls.
import { HEURES_JOUR, rentabilite, facturation, partFrais, tauxEquipes, heuresJour, joursDe, cent, nombre, ymd, travaille, heuresDe, poserConges, rabaisAccordes } from './calcul.js';

// L'équipe sur le chantier ne lit jamais ce qui parle d'argent ; la base le refuse aussi (règles « bureau »)
const BUREAU = ['membres', 'leads', 'soumissions', 'articles', 'taux', 'budgets', 'extras', 'factures', 'paiements', 'suivis', 'quickbooks', 'virements', 'courriels'];
const PRODUCTION = ['equipes', 'employes', 'chantiers', 'affectations', 'depenses', 'heures', 'photos'];
const RECENT = { heures: 'debut', depenses: 'le' }; // le reste de l'année se charge d'un coup, l'ancien à l'ouverture du chantier
export const S = { compagnie: null, profil: null, reglages: {}, preferences: null };
for (const t of [...BUREAU, ...PRODUCTION]) S[t] = [];

let base;
export const estEquipe = () => S.profil?.role === 'equipe';
// Le vendeur : ses clients, ses soumissions et l'horaire. La base ne lui envoie aucun coût, taux ni profit
export const estVendeur = () => S.profil?.role === 'vendeur';
export const estPatron = () => S.profil?.role === 'proprietaire';
const VENDEUR = ['membres', 'courriels', 'leads', 'soumissions', 'articles', 'suivis', 'equipes', 'employes', 'chantiers', 'affectations'];
export const avecProduction = () => S.compagnie?.production !== false;
// Peut planifier et facturer : le bureau, si l'entreprise a la production
export const planifie = () => avecProduction() && !estVendeur();
export function ouvrirDonnees(b, compagnie, profil) { base = b; Object.assign(S, { compagnie, profil }); }

const permis = (t) => (estEquipe() ? PRODUCTION : estVendeur() ? VENDEUR : [...BUREAU, ...(avecProduction() ? PRODUCTION : [])]).includes(t);
export async function relire(...tables) {
  await Promise.all(tables.map(async (t) => {
    if (t === 'reglages') { S.reglages = (await base.reglages(S.compagnie.id)) || {}; poserConges(S.reglages.conges); return; }
    if (!permis(t)) return;
    const depuis = RECENT[t] && { champ: RECENT[t], depuis: `${new Date().getFullYear() - 1}-01-01` };
    const lus = await base.lire(t, S.compagnie.id, depuis);
    // Les lignes plus anciennes déjà chargées pour un vieux chantier restent
    S[t] = depuis ? [...(t === 'heures' ? superposer(lus) : lus), ...S[t].filter((x) => String(x[depuis.champ]) < depuis.depuis && !lus.some((y) => y.id === x.id))] : lus;
  }));
}
export const toutRelire = () => relire('reglages', ...BUREAU, ...PRODUCTION);
export async function completer(chantier) {
  if (ymd(new Date(chantier.cree_le)) >= `${new Date().getFullYear() - 1}-01-01`) return;
  for (const t of ['heures', 'depenses']) {
    const lus = await base.lire(t, S.compagnie.id, { egal: ['chantier_id', chantier.id] });
    S[t] = [...S[t].filter((x) => x.chantier_id !== chantier.id), ...lus];
  }
}

// Un courriel ou un cellulaire ajouté sur une soumission, un chantier ou une facture remplit aussi la fiche du client.
// La fiche garde le sien, sauf s'il manque ou si on vient de le corriger sur le document.
async function completerFiche(table, doc, avant) {
  if (!['soumissions', 'chantiers', 'factures'].includes(table) || !doc?.client || estEquipe()) return;
  const c = doc.client, numero = (v) => String(v || '').replace(/\D/g, '').slice(-10), mail = (v) => String(v || '').trim().toLowerCase();
  if (!c.courriel && !c.telephone) return;
  try {
    if (!S.leads?.length) await relire('leads');
    const lie = doc.lead_id || chantierDe(doc.chantier_id)?.lead_id;
    const fiche = lie ? S.leads.find((l) => l.id === lie) : S.leads.find((l) => (mail(c.courriel) && mail(l.courriel) === mail(c.courriel)) || (numero(c.telephone).length === 10 && numero(l.telephone) === numero(c.telephone)));
    if (!fiche) return;
    const champs = {};
    for (const k of ['courriel', 'telephone']) {
      const neuf = String(c[k] || '').trim(), ancien = String(avant?.client?.[k] || '').trim();
      if (neuf && neuf !== (fiche[k] || '') && (!fiche[k] || (avant && neuf !== ancien))) champs[k] = neuf;
    }
    if (Object.keys(champs).length) await garder('leads', { id: fiche.id, ...champs });
  } catch (x) { console.warn(x); } // le document, lui, est enregistré
}
export async function garder(table, ligne) {
  const avant = ligne.id ? S[table].find((x) => x.id === ligne.id) : null;
  const recu = await base.garder(table, ligne.id ? ligne : { ...ligne, compagnie_id: S.compagnie.id });
  S[table] = S[table].some((x) => x.id === recu.id) ? S[table].map((x) => (x.id === recu.id ? recu : x)) : [...S[table], recu];
  await completerFiche(table, recu, avant);
  return recu;
}
// ---------- Pointage sans réseau ----------
// Chaque pointage passe par une file gardée sur l'appareil, avec son heure réelle ; elle se vide dès que le réseau répond.
const enMemoire = new Map();
const lireLocal = (cle, defaut) => { try { return JSON.parse(enMemoire.get(cle) ?? localStorage.getItem(cle)) ?? defaut; } catch { return defaut; } };
const ecrireLocal = (cle, v) => { const t = JSON.stringify(v); try { localStorage.setItem(cle, t); enMemoire.delete(cle); } catch { enMemoire.set(cle, t); } };
const cleDe = (quoi) => `crm_${quoi}:${S.compagnie.id}:${S.profil.courriel}`;
export const enAttente = () => lireLocal(cleDe('file'), []), refuses = () => lireLocal(cleDe('refus'), []);
export const oublierRefus = (id) => ecrireLocal(cleDe('refus'), refuses().filter((x) => x.ligne.id !== id));
const superposer = (lignes) => enAttente().reduce((l, x) => (l.some((y) => y.id === x.ligne.id) ? l.map((y) => (y.id === x.ligne.id ? { ...y, ...x.ligne } : y)) : x.neuf ? [...l, x.ligne] : l), lignes);
const poserHeure = (h) => { S.heures = superposer(S.heures.some((x) => x.id === h.id) ? S.heures.map((x) => (x.id === h.id ? { ...x, ...h } : x)) : [...S.heures, h]); };
// Sans code, le serveur n'a pas répondu : on garde et on réessaiera. Avec un code, il a refusé.
export const sansReponse = (x) => !x?.code || /^(PGRST30|PGRST00)/.test(x.code);
const directs = new Map(), suite = { envoi: Promise.resolve(), quand: null };
export const quandEnvoye = (f) => { suite.quand = f; };
async function vider() {
  for (let l = enAttente(); l.length; l = enAttente()) {
    const x = l[0], { id } = x.ligne;
    try {
      if ((await base.session())?.user.email.toLowerCase() !== S.profil.courriel) return;
      const recu = x.neuf ? await base.inserer('heures', x.ligne) : await base.garder('heures', x.ligne);
      ecrireLocal(cleDe('file'), enAttente().slice(1));
      if (recu) poserHeure(recu);
      if (x.neuf) await suite.quand?.(x.ligne);
    } catch (err) {
      if (sansReponse(err)) return;
      console.error(err);
      // Refusé : on le montre avec ses heures, pour que rien ne se perde en silence
      const ligne = Object.assign({}, ...l.filter((y) => y.ligne.id === id).map((y) => y.ligne));
      ecrireLocal(cleDe('file'), enAttente().filter((y) => y.ligne.id !== id));
      if (directs.has(id)) directs.set(id, err); else ecrireLocal(cleDe('refus'), [...refuses(), { ligne: { ...S.heures.find((y) => y.id === id), ...ligne }, raison: err.code === 'P0001' ? err.message : err.code === '23505' ? 'Un autre pointage était déjà ouvert.' : 'Le serveur l’a refusé.' }]);
      await relire('heures').catch(() => { S.heures = S.heures.filter((y) => y.id !== id || !x.neuf); });
    }
  }
}
// Deux onglets ouverts ne vident pas la file en même temps
export const envoyerFile = () => (suite.envoi = suite.envoi.then(() => (navigator.locks ? navigator.locks.request('crm_file', vider) : vider())).catch(console.error));
export async function noterHeure(ligne) {
  const l = ligne.id ? ligne : { ...ligne, id: crypto.randomUUID(), compagnie_id: S.compagnie.id };
  ecrireLocal(cleDe('file'), [...enAttente(), { neuf: !ligne.id, ligne: l }]);
  poserHeure(l);
  directs.set(l.id, null);
  if (navigator.onLine !== false) await envoyerFile();
  const refus = directs.get(l.id);
  directs.delete(l.id);
  if (refus) throw refus;
  return S.heures.find((x) => x.id === l.id);
}
export async function retirerHeure(id) {
  if (navigator.onLine !== false) await envoyerFile();
  if (!enAttente().some((x) => x.ligne.id === id)) return retirer('heures', id);
  if (!enAttente().some((x) => x.ligne.id === id && x.neuf)) throw new Error('Pas de réseau');
  ecrireLocal(cleDe('file'), enAttente().filter((x) => x.ligne.id !== id));
  S.heures = S.heures.filter((x) => x.id !== id);
}
// Le nécessaire pour ouvrir le pointage sans réseau : ni clients, ni prix. Effacé à la déconnexion.
const INSTANTANE = 'crm_instantane', LOCALES = ['equipes', 'employes', 'chantiers', 'affectations', 'heures'];
export function garderInstantane() {
  if (!avecProduction() || S.horsLigne) return;
  const mois = Date.now() - 14 * 864e5, tri = { chantiers: (c) => !['termine', 'annule'].includes(c.statut), heures: (h) => !h.fin || +new Date(h.debut) > mois, affectations: (a) => +new Date(a.fin) > mois };
  const { id, nom, couleur, accent, production } = S.compagnie;
  ecrireLocal(INSTANTANE, { compagnie: { id, nom, couleur, accent, production }, profil: S.profil, reglages: { services: S.reglages.services, heures_semaine: S.reglages.heures_semaine, conges: S.reglages.conges }, tables: Object.fromEntries(LOCALES.map((t) => [t, S[t].filter(tri[t] || (() => true)).map((x) => (t === 'chantiers' ? { ...x, client: { nom: x.client?.nom, telephone: x.client?.telephone }, notes: [] } : x))])) });
}
export const lireInstantane = () => lireLocal(INSTANTANE, null);
export const effacerInstantane = () => { enMemoire.delete(INSTANTANE); try { localStorage.removeItem(INSTANTANE); } catch { /* stockage refusé */ } };
export function ouvrirInstantane(x) { S.horsLigne = true; S.reglages = x.reglages; poserConges(S.reglages.conges); for (const t of LOCALES) S[t] = x.tables[t] || []; S.heures = superposer(S.heures); }

// Écrit seulement si personne n'a changé la ligne depuis sa lecture. Sinon : null, et la version à jour est relue.
export async function garderSi(table, id, champs, lu) {
  const avant = S[table].find((x) => x.id === id);
  const plus = { ...champs, maj_le: new Date().toISOString() };
  const fait = await base.modifierSi(table, id, plus, lu);
  if (!fait) { await relire(table); return null; }
  if (fait !== true) Object.assign(plus, fait);
  S[table] = S[table].map((x) => (x.id === id ? { ...x, ...plus } : x));
  await completerFiche(table, S[table].find((x) => x.id === id), avant);
  return S[table].find((x) => x.id === id);
}
export async function garderTous(table, ids, champs) {
  const recus = new Map((await base.garderTous(table, ids, champs)).map((x) => [x.id, x]));
  S[table] = S[table].map((x) => recus.get(x.id) || x);
}
export async function retirer(table, id) {
  await base.retirer(table, id);
  S[table] = S[table].filter((x) => x.id !== id);
}
// Numéro suivant, relu juste avant : deux créations au même moment ne prennent pas le même
export async function creerNumerote(table, ligne, depart) {
  for (let essai = 0; ; essai += 1) {
    await relire(table);
    try { return await garder(table, { ...ligne, numero: Math.max(depart, ...S[table].map((x) => Number(x.numero) || 0)) + 1 }); } catch (x) { if (x?.code !== '23505' || essai > 2) throw x; }
  }
}
// Deux personnes sur le même chantier : on relit et on réapplique, aucune case cochée n'est perdue
export async function modifierChantier(id, changer) {
  // Sur le terrain, seuls les chantiers de son équipe, ou ceux où l'on a pointé
  if (estEquipe() && !aMonEquipe(id)) { throw new Error('Ce chantier n’est pas à votre équipe'); }
  for (let essai = 0; essai < 4; essai += 1) {
    const actuel = chantierDe(id), champs = { ...changer(actuel), maj_le: new Date().toISOString() };
    if (await base.modifierSi('chantiers', id, champs, actuel.maj_le)) { S.chantiers = S.chantiers.map((x) => (x.id === id ? { ...x, ...champs } : x)); if (champs.client) await completerFiche('chantiers', chantierDe(id), actuel); return chantierDe(id); }
    await relire('chantiers');
    if (!chantierDe(id)) break;
  }
  throw new Error('Chantier modifié par quelqu’un d’autre');
}
export async function garderReglages(champs) {
  await base.garderReglages({ compagnie_id: S.compagnie.id, ...champs });
  S.reglages = { ...S.reglages, ...champs };
  poserConges(S.reglages.conges);
}
// Où va l'argent : seul le serveur l'écrit, pour un propriétaire, et il en avertit tous les propriétaires
export async function garderConsignes(champs) {
  const r = await base.appelClient({ action: 'consignes_paiement', compagnie: S.compagnie.id, ...champs });
  if (!r.ok) throw Object.assign(new Error(r.erreur), { code: 'P0001' });
  for (const k of ['interac_courriel', 'paiement_texte']) if (k in r) S.reglages[k] = r[k];
}
export const fichiers = {
  envoyer: async (dossier, blob) => { const chemin = `${S.compagnie.id}/${dossier}/${crypto.randomUUID()}.jpg`; await base.televerser(chemin, blob); return chemin; },
  lien: (chemin) => base.lienFichier(chemin),
  retirer: (chemin) => base.retirerFichier(chemin)
};
export const preferences = {
  lire: async () => { S.preferences = await base.preferences(S.compagnie.id, S.profil.courriel); return S.preferences; },
  garder: async (tableau) => { S.preferences = await base.garderPreferences({ compagnie_id: S.compagnie.id, courriel: S.profil.courriel, tableau }); }
};

// ---------- Recherches ----------
const trouver = (t) => (id) => S[t].find((x) => x.id === id);
export const chantierDe = trouver('chantiers'), equipeDe = trouver('equipes'), employeDe = trouver('employes'), leadDe = trouver('leads'), soumissionDe = trouver('soumissions'), factureDe = trouver('factures');
const groupes = new WeakMap();
export function dans(table, champ, id) {
  let par = groupes.get(S[table]);
  if (!par) groupes.set(S[table], par = {});
  if (!par[champ]) { par[champ] = new Map(); for (const x of S[table]) { const l = par[champ].get(x[champ]); if (l) l.push(x); else par[champ].set(x[champ], [x]); } }
  return par[champ].get(id) || [];
}
export const nomChantier = (c) => (c ? c.nom || c.client?.nom || `Chantier ${c.numero}` : 'Chantier retiré');
// Un sous-traitant se planifie comme une équipe, mais son prix n'est jamais de la main-d'œuvre
export const equipesMaison = () => S.equipes.filter((q) => q.actif !== false && !q.sous_traitant);
export const sousTraitants = () => S.equipes.filter((q) => q.actif !== false && q.sous_traitant);
export const membresDe = (equipe) => S.employes.filter((x) => x.equipe_id === equipe && x.actif !== false);
const aMonEquipe = (id) => { const x = moi(); return Boolean(x) && (S.affectations.some((a) => a.chantier_id === id && a.equipe_id === x.equipe_id) || S.heures.some((h) => h.chantier_id === id && (h.employe_id === x.id || x.chef))); };
export const moi = () => S.employes.find((x) => x.courriel && x.courriel === S.profil?.courriel);
// Un employé pointe pour lui-même ; un chef d’équipe, pour toute son équipe ; le bureau, pour tout le monde
export const mesEmployes = () => S.employes.filter((x) => x.actif !== false && (!estEquipe() || x.id === moi()?.id || (moi()?.chef && x.equipe_id && x.equipe_id === moi().equipe_id)));
export const enCours = () => S.heures.filter((h) => !h.fin);
export const presents = (chantier) => dans('heures', 'chantier_id', chantier).filter((h) => !h.fin);
export const prevues = (jour) => S.affectations.filter((a) => travaille(a, jour) && !['annule', 'termine'].includes(chantierDe(a.chantier_id)?.statut));

export const bilan = (c, budget = dans('budgets', 'chantier_id', c.id)[0]) => rentabilite({ chantier: c, budget, extras: dans('extras', 'chantier_id', c.id), depenses: dans('depenses', 'chantier_id', c.id),
  heures: dans('heures', 'chantier_id', c.id), taux: S.taux, rabais: rabaisAccordes(dans('factures', 'chantier_id', c.id)), frais: partFrais(S.reglages), cible: nombre(S.reglages.marge_cible) });
// La main-d'œuvre prévue suit les équipes choisies : heures × leur vrai salaire. Un montant inscrit à la main reste intact.
export function mainPrevue(b, affectations) {
  const parts = affectations.filter((a) => a.equipe_id && !equipeDe(a.equipe_id)?.sous_traitant).map((a) => ({ equipe_id: a.equipe_id, jours: Math.max(1, joursDe(a).length), parJour: heuresJour(a), debut: a.debut }));
  // Rien à l'horaire : l'équipe et les jours choisis dans le budget donnent le calcul
  if (!affectations.length && b.equipe_id) parts.push({ equipe_id: b.equipe_id, jours: nombre(b.jours) || 1, parJour: HEURES_JOUR, debut: ymd() });
  const t = tauxEquipes(parts, S.employes, S.taux);
  // Pas encore à l'horaire : l'estimation de la soumission tient jusqu'au choix de l'équipe
  // Une équipe encore sans membre ne travaille pas gratuitement : l'estimation tient aussi
  const heures = b.heures_auto === false || !parts.length ? nombre(b.heures) : t.heures || nombre(b.heures);
  return { ...t, heures, main_oeuvre: b.main_oeuvre_auto === false ? nombre(b.main_oeuvre) : cent(heures * t.taux) };
}
// Une fois le chantier commencé, les heures prévues ne bougent plus : sinon un retard ne se verrait jamais
export const budgetPour = (c, b) => (['en_cours', 'en_pause'].includes(c.statut) && nombre(b.heures) ? { ...b, heures_auto: false } : b);
export async function suivreEquipes(...chantiers) {
  for (const c of chantiers) {
    const b = c && !['termine', 'annule'].includes(c.statut) && dans('budgets', 'chantier_id', c.id)[0];
    if (!b) continue;
    const p = mainPrevue(budgetPour(c, b), dans('affectations', 'chantier_id', c.id));
    if (p.heures !== nombre(b.heures) || p.main_oeuvre !== nombre(b.main_oeuvre)) await garder('budgets', { id: b.id, heures: p.heures, main_oeuvre: p.main_oeuvre });
    for (const x of dans('extras', 'chantier_id', c.id)) if (!x.signature && nombre(x.heures) && p.taux && cent(x.heures * p.taux) !== nombre(x.main_oeuvre)) await garder('extras', { id: x.id, main_oeuvre: cent(x.heures * p.taux) });
  }
}
// Un salaire ou une équipe a changé : seuls les chantiers pas encore commencés sont recalculés
export const suivreSalaires = () => suivreEquipes(...S.chantiers.filter((c) => ['a_planifier', 'planifie'].includes(c.statut)));
// La facture finale préparée dès le dépôt, pendant que les travaux continuent : elle ne compte pas encore comme facturée
export const provisoire = (f, c = chantierDe(f.chantier_id)) => f.type === 'finale' && f.statut === 'brouillon' && Boolean(c) && (c.statut !== 'termine' || f.le < (c.fin_reelle || ''));
export const argentDe = (c, b = bilan(c)) => facturation(b.revenu, dans('factures', 'chantier_id', c.id).filter((f) => !provisoire(f, c)), S.paiements);
export const heuresTotales = (c) => dans('heures', 'chantier_id', c.id).reduce((t, h) => t + heuresDe(h), 0);

// ---------- Étapes de la production ----------
export const ETAPES_CHANTIER = [['a_planifier', 'À planifier'], ['planifie', 'Planifié'], ['en_cours', 'En cours'], ['en_pause', 'En pause'], ['termine', 'Terminé']];
export const nomStatut = (s) => ETAPES_CHANTIER.find(([c]) => c === s)?.[1] || 'Annulé';
// L'entreprise demande-t-elle un dépôt à la signature ? 0 % veut dire non
export const demandeDepot = (r = S.reglages) => Number(r.depot ?? 15) > 0;
