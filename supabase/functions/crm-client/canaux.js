// Les services extérieurs : Stripe (paiements, abonnement), Meta et autres outils (leads). Les textos et les appels manqués sont dans lignes.js.
// Rien ici ne fonctionne sans les clés du serveur : sans clé, chaque service se dit simplement « pas encore offert ».
// Aucune dépendance : essayé dans tests/essai.html avec de faux services et de vraies signatures.
import { nombre, cent, argentCents, etatFacture } from '../../../calcul.js';
import { echapper as e } from '../../../doc/texte.js';
import { METIERS, departMetier } from '../../../metiers.js';
import { ACTIONS_ABONNEMENT, avisAbonnement, etatAbonnement } from './abonnement.js';
import { ESSAI_JOURS, abonne, cacher, devoiler, garderBranchement, membreDe, pareil, patron, signer, stripePour } from './commun.js';
import { ACTIONS_GMAIL, etatGmail } from './gmail.js';
import { ACTIONS_OUTLOOK } from './outlook.js';
import { ACTIONS_COURRIELS, adresseReponses } from './courriels.js';
import { ACTIONS_MESSAGES, recevoirMessages } from './messages.js';
import { ACTIONS_TELEPHONE, etatTelephone } from './telephone.js';
import { ACTIONS_VERIFICATION, verifie, plafond } from './verification.js';
import { ACTIONS_LIGNE, envoyerTexto, etatLigne, ligneRecue, textoAuto } from './lignes.js';
import { ACTIONS_VENTES } from './ventes.js';
import { ACTIONS_MARQUE } from './marque.js';
import { ACTIONS_QB, etatQuickBooks, synchroniser } from './quickbooks.js';
import { ACTIONS_VIREMENTS, chantierPaye, courrielRecu, etatVirements, preparerFinale } from './virements.js';
import { ACTIONS_CONNEXION } from './connexion.js';
export { abonne, signer, textoAuto };

const INVITATION_JOURS = 7;
// ---------- Actions du bureau, avec un compte ----------
const pageMeta = async (x, b, p) => {
  const jeton = await devoiler(x, p.jeton);
  x.exiger(!(await x.db.tous('branchements', { genre: 'meta', cle: p.id })).some((y) => y.id !== b.id), 'Cette page est déjà reliée à une autre entreprise.', 409);
  await x.deps.meta('POST', `${p.id}/subscribed_apps`, { subscribed_fields: x.deps.config.meta_messages ? 'leadgen,messages,message_echoes' : 'leadgen', access_token: jeton });
  let ig = '';
  if (x.deps.config.meta_messages) try { ig = String((await x.deps.meta('GET', p.id, { fields: 'instagram_business_account', access_token: jeton })).instagram_business_account?.id || ''); } catch { /* page sans compte Instagram */ }
  await x.db.maj('branchements', b.id, { cle: p.id, actif: true, donnees: { page: p.nom, jeton: p.jeton, ig } });
  return x.bien({ page: p.nom });
};

export const ACTIONS = {
  ...ACTIONS_VERIFICATION,
  ...ACTIONS_QB,
  ...ACTIONS_LIGNE,
  ...ACTIONS_GMAIL,
  ...ACTIONS_OUTLOOK,
  ...ACTIONS_COURRIELS,
  ...ACTIONS_MESSAGES,
  ...ACTIONS_TELEPHONE,
  ...ACTIONS_MARQUE,
  ...ACTIONS_VENTES,
  ...ACTIONS_VIREMENTS,
  ...ACTIONS_ABONNEMENT,
  ...ACTIONS_CONNEXION,
  branchements: async (x, corps) => {
    const { c, m } = await membreDe(x, corps.compagnie, true), l = await x.db.tous('branchements', { compagnie_id: c.id }), g = (genre) => l.find((y) => y.genre === genre), { deps } = x;
    if (m.role === 'vendeur') return x.bien({ textos: etatLigne(x, g('textos')), gmail: await etatGmail(x, c), telephone: etatTelephone(x) });
    return x.bien({
      stripe: { offert: Boolean(stripePour(x, c.id)), etat: !g('stripe') ? 'absent' : g('stripe').actif ? 'actif' : 'incomplet' }, textos: etatLigne(x, g('textos')),
      meta: { offert: Boolean(deps.meta), messages: Boolean(deps.config?.meta_messages), page: g('meta')?.actif ? g('meta').donnees.page : '' }, lead: { existe: Boolean(g('lead')) }, quickbooks: etatQuickBooks(x, g('quickbooks')), virements: etatVirements(x, g('virements')), gmail: await etatGmail(x, c), telephone: etatTelephone(x),
      abonnement: await etatAbonnement(x, c),
      courriels: await adresseReponses(x, c),
      transfert_tout: (await x.db.un('branchements', { compagnie_id: c.id, genre: 'courriels' }))?.donnees?.tout === true,
      verification: { requise: !verifie(x, c), limite: Boolean(x.deps.config?.verification) && plafond(x, c) < 200 }
    });
  },

  // --- Paiement en ligne : l'argent va directement au compte Stripe de l'entreprise ---
  stripe_relier: async (x, corps) => {
    const { c, m } = await patron(x, corps.compagnie), stripe = stripePour(x, c.id);
    x.exiger(stripe, 'Le paiement en ligne n’est pas encore offert.');
    let b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'stripe' });
    if (!b) { const compte = await stripe('POST', 'accounts', { type: 'standard', country: 'CA', email: m.courriel, business_profile: { name: c.nom }, metadata: { compagnie: c.id } }, { cle: `compte-${c.id}` }); b = await garderBranchement(x, c.id, 'stripe', { cle: compte.id }); }
    const retour = `${x.site}/?retour=stripe`, lien = await stripe('POST', 'account_links', { account: b.cle, refresh_url: retour, return_url: retour, type: 'account_onboarding' });
    return x.bien({ url: lien.url });
  },
  // Au retour de Stripe : le compte peut-il encaisser ?
  stripe_verifier: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie), b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'stripe' }), stripe = stripePour(x, c.id);
    if (!b || !stripe) return x.bien({ actif: false });
    const compte = await stripe('GET', `accounts/${b.cle}`);
    await x.db.maj('branchements', b.id, { actif: compte.charges_enabled === true });
    return x.bien({ actif: compte.charges_enabled === true });
  },

  // --- Textos ---
  texto: async (x, corps) => {
    const l = await x.db.un('leads', { id: String(corps.lead || '') }), { c, m } = await membreDe(x, l?.compagnie_id, true), t = x.texte(corps.texte, 640);
    x.exiger(t.length > 1, 'Écrivez votre message.');
    x.exiger(!l.ne_pas_appeler, 'Cette personne a demandé de ne plus être contactée.');
    await envoyerTexto(x, c, l.telephone, t);
    await x.modifier('leads', l.id, (y) => ({ historique: [...(y.historique || []), { le: x.le, par: m.nom || m.courriel, type: 'texto', texte: t }] }));
    return x.bien();
  },

  // --- Leads d'un autre outil (Zapier, Make, un site) : une adresse secrète par entreprise ---
  lead_cle: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), jeton = x.hasard(24);
    await garderBranchement(x, c.id, 'lead', { cle: await x.sha256(jeton), actif: true });
    return x.bien({ url: `${x.deps.adresse}?canal=lead&cle=${jeton}` });
  },

  // --- Page Facebook de l'entreprise ---
  meta_relier: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), { deps } = x;
    x.exiger(deps.meta, 'La connexion à Meta n’est pas encore offerte.');
    const etat = x.hasard(24), deja = await x.db.un('branchements', { compagnie_id: c.id, genre: 'meta' });
    await garderBranchement(x, c.id, 'meta', { ...(deja ? {} : { cle: `attente:${c.id}` }), donnees: { ...(deja?.donnees || {}), etat, etat_le: x.le } });
    return x.bien({ url: `https://www.facebook.com/${deps.config.meta_version}/dialog/oauth?${new URLSearchParams({ client_id: deps.config.meta_app, redirect_uri: `${x.site}/`, state: etat, response_type: 'code', scope: 'business_management,leads_retrieval,pages_show_list,pages_read_engagement,pages_manage_metadata,pages_manage_ads' + (deps.config.meta_messages ? ',pages_messaging' : '') })}` });
  },
  meta_finir: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), { deps } = x, b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'meta' });
    x.exiger(deps.meta && b && pareil(corps.etat, b.donnees.etat) && x.maintenant - new Date(b.donnees.etat_le) < 36e5, 'Cette connexion est expirée. Recommencez.', 409);
    const app = { client_id: deps.config.meta_app, client_secret: deps.secrets.meta }, court = await deps.meta('GET', 'oauth/access_token', { ...app, redirect_uri: `${x.site}/`, code: String(corps.code || '') });
    const long = await deps.meta('GET', 'oauth/access_token', { ...app, grant_type: 'fb_exchange_token', fb_exchange_token: court.access_token });
    const pages = await Promise.all(((await deps.meta('GET', 'me/accounts', { fields: 'id,name,access_token', limit: 100, access_token: long.access_token })).data || []).map(async (p) => ({ id: String(p.id), nom: p.name, jeton: await cacher(x, p.access_token) })));
    x.exiger(pages.length, 'Aucune page Facebook trouvée sur ce compte.');
    if (pages.length === 1) return pageMeta(x, b, pages[0]);
    const { etat: _e, etat_le: _l, ...garde } = b.donnees;
    await x.db.maj('branchements', b.id, { donnees: { ...garde, pages } });
    return x.bien({ pages: pages.map(({ id, nom }) => ({ id, nom })) });
  },
  meta_page: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'meta' }), p = b?.donnees.pages?.find((y) => y.id === corps.page);
    x.exiger(p && x.deps.meta, 'Cette connexion est expirée. Recommencez.', 409);
    return pageMeta(x, b, p);
  },
  meta_retirer: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'meta' });
    if (!b) return x.bien();
    if (b.actif && x.deps.meta) await x.essayer(async () => x.deps.meta('DELETE', `${b.cle}/subscribed_apps`, { access_token: await devoiler(x, b.donnees.jeton) }));
    await x.db.maj('branchements', b.id, { cle: `attente:${c.id}`, actif: false, donnees: {} });
    return x.bien();
  },

  // --- Création de compte, sans intervention de Korpo ---
  inscription: async (x) => x.bien({ ouvert: ouvertes(x), conditions: x.deps.config?.conditions || '', jours: ESSAI_JOURS }),
  inscrire: async (x, corps) => {
    x.exiger(ouvertes(x), 'Les inscriptions ne sont pas encore ouvertes.', 403);
    if (corps.site_web) return x.bien(); // champ caché : seul un robot le remplit
    x.exiger(nombre(corps.duree) >= 3000, 'Un instant : réessayez dans quelques secondes.', 429);
    const entreprise = x.ligne(corps.entreprise, 120), nom = x.ligne(corps.nom, 120), courriel = x.ligne(corps.courriel, 160).toLowerCase(), telephone = x.enTelephone(corps.telephone), metier = Object.hasOwn(METIERS, corps.metier) ? corps.metier : 'autre';
    x.exiger(entreprise.length >= 2, 'Inscrivez le nom de votre entreprise.');
    x.exiger(nom.length >= 2, 'Inscrivez votre nom.');
    x.exiger(!/https?:|www\./i.test(`${entreprise} ${nom}`), 'Un nom ne contient pas d’adresse Web.');
    x.exiger(x.courrielValide(courriel), 'Vérifiez votre courriel.');
    x.exiger(telephone || !x.ligne(corps.telephone), 'Vérifiez votre numéro de téléphone : il faut 10 chiffres.');
    x.exiger(corps.consentement === true, 'Acceptez les conditions d’utilisation pour continuer.');
    await x.limiter(`inscription:${(await x.sha256(x.deps.ip || '')).slice(0, 32)}`, 5, 1, 'Trop d’essais. Réessayez dans une heure.');
    await x.limiter(`inscription:${(await x.sha256(courriel)).slice(0, 32)}`, 3, 24, 'Un code vous a déjà été envoyé. Regardez dans vos courriels indésirables.');
    await x.limiter('inscriptions', 300, 1, 'Trop de demandes en ce moment. Réessayez dans une heure.');
    // Un code à 6 chiffres part par courriel. Le navigateur garde la « demande » : il faut les deux pour ouvrir le compte
    const demande = x.hasard(32), code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0'), jeton = await x.sha256(`${demande}:${code}`);
    await x.db.inserer('inscriptions', { jeton_hache: await x.sha256(jeton), donnees: { entreprise, nom, courriel, telephone, metier, conditions: x.deps.config.conditions, accepte_le: x.le }, cree_le: x.le });
    const v = { nom: 'Korpo CRM', couleur: '#242426', accent: '#ffd65a' };
    x.exiger(await x.essayer(() => x.poster({ de: 'Korpo CRM', to: courriel, subject: `${code} : votre code Korpo CRM`, html: x.courrielHtml(v, `Bonjour ${nom},\n\nVotre code pour ouvrir le compte de ${entreprise} :\n\n${code}\n\nCliquez sur « Confirmer », puis entrez ce code. Il fonctionne pendant 24 heures. Si vous n’avez rien demandé, ignorez ce courriel : aucun compte n’est créé.`, `${x.site}/inscription.html#code-${demande}`, 'Confirmer') })), 'Le courriel n’a pas pu partir. Vérifiez l’adresse et réessayez.', 502);
    return x.bien({ demande });
  },
  // Un propriétaire donne un accès : l'employé reçoit un lien et choisit lui-même son mot de passe
  inviter: async (x, corps) => {
    const { c, m } = await patron(x, corps.compagnie), courriel = x.ligne(corps.courriel, 160).toLowerCase(), a = await x.db.un('membres', { compagnie_id: c.id, courriel });
    x.exiger(a, 'Donnez d’abord un accès à ce courriel.', 404);
    x.exiger(x.courrielValide(courriel), 'Vérifiez ce courriel.');
    x.exiger(x.deps.creerCompte, 'Les invitations ne sont pas encore offertes.');
    x.exiger(abonne(c, x.auj), 'Votre essai est terminé. Abonnez-vous pour inviter votre équipe.', 402);
    await x.limiter(`inviter:${c.id}`, 40, 24, 'Limite de 40 invitations par jour atteinte. Réessayez demain.');
    await x.limiter(`inviter:${(await x.sha256(courriel)).slice(0, 32)}`, 4, 24, 'Plusieurs invitations sont déjà parties vers ce courriel aujourd’hui. Vérifiez les courriels indésirables.');
    const jeton = x.hasard(32);
    await x.db.inserer('inscriptions', { jeton_hache: await x.sha256(jeton), donnees: { invitation: true, compagnie_id: c.id, entreprise: c.nom, nom: a.nom || '', courriel }, cree_le: x.le });
    x.exiger(await x.essayer(() => x.posterPour(c, { de: c.nom, to: courriel, subject: `${c.nom} : votre accès au CRM`, html: x.courrielHtml(c, `Bonjour ${a.nom || ''},\n\n${m.nom || c.nom} vous donne accès à l’outil de ${c.nom}${a.role === 'equipe' ? ' : votre horaire, vos chantiers et vos heures, sur votre téléphone' : a.role === 'vendeur' ? ' : vos clients, vos soumissions et l’horaire des équipes' : ''}.\n\nCliquez sur le bouton et choisissez votre mot de passe. Le lien fonctionne pendant ${INVITATION_JOURS} jours.`, `${x.site}/inscription.html#${jeton}`, 'Choisir mon mot de passe') })), 'L’invitation n’a pas pu partir. Vérifiez l’adresse et réessayez.', 502);
    return x.bien();
  },
  confirmer: async (x, corps) => {
    let jeton = String(corps.jeton || '');
    const PERIME = 'Ce lien n’est plus valide.', mdp = String(corps.mdp || ''), demande = String(corps.demande || '');
    if (demande) {
      const code = String(corps.code || '').replace(/\D/g, ''), FAUX = 'Ce code n’est pas le bon.';
      x.exiger(/^[0-9a-f]{64}$/.test(demande) && code.length === 6, FAUX, 404);
      await x.limiter(`code:${demande.slice(0, 32)}`, 6, 24, 'Trop d’essais. Recommencez l’inscription.');
      jeton = await x.sha256(`${demande}:${code}`);
      x.exiger(await x.db.un('inscriptions', { jeton_hache: await x.sha256(jeton), utilise_le: null }), FAUX, 404);
    }
    x.exiger(/^[0-9a-f]{64}$/.test(jeton), PERIME, 404);
    const i = await x.db.un('inscriptions', { jeton_hache: await x.sha256(jeton), utilise_le: null }), d = i?.donnees;
    x.exiger(i && x.maintenant - new Date(i.cree_le) < 864e5 * (d.invitation ? INVITATION_JOURS : 1), PERIME, 404);
    // Une invitation reste bonne même si les inscriptions publiques sont fermées ; un accès retiré l'annule
    if (d.invitation) x.exiger(await x.db.un('membres', { compagnie_id: d.compagnie_id, courriel: d.courriel }), 'Cette invitation a été retirée. Demandez-en une autre à votre patron.', 404);
    else x.exiger(ouvertes(x), 'Les inscriptions ne sont pas encore ouvertes.', 403);
    // Une inscription publique passe toujours par le code, et ses essais limités : le navigateur peut calculer ce premier jeton.
    // Code reconnu, il est remplacé par un jeton tiré au hasard, seul accepté sans le code
    if (!d.invitation && !d.verifie && !demande) x.exiger(false, PERIME, 404);
    if (demande && !d.verifie) {
      jeton = x.hasard(32);
      x.exiger(await x.db.maj('inscriptions', i.id, { jeton_hache: await x.sha256(jeton), donnees: { ...d, verifie: true } }, { utilise_le: null }), PERIME, 409);
    }
    if (!mdp) return x.bien({ entreprise: d.entreprise, courriel: d.courriel, invitation: Boolean(d.invitation), ...(demande ? { jeton } : {}) });
    x.exiger(mdp.length >= 10 && mdp.length <= 72, 'Choisissez un mot de passe d’au moins 10 caractères.');
    // Le lien est pris avant de créer quoi que ce soit : deux clics ne font pas deux entreprises
    x.exiger(await x.db.maj('inscriptions', i.id, { utilise_le: x.le }, { utilise_le: null }), PERIME, 409);
    let compte;
    try { compte = await x.deps.creerCompte(d.courriel, mdp); } catch (err) { console.error(err); await x.db.maj('inscriptions', i.id, { utilise_le: null }); x.exiger(false, err?.code === 'weak_password' ? 'Ce mot de passe a déjà fuité sur Internet ou est trop facile à deviner. Choisissez-en un autre.' : 'Le service ne répond pas. Réessayez dans un moment.', err?.code === 'weak_password' ? 400 : 502); }
    if (d.invitation) return x.bien({ courriel: d.courriel, existant: compte === 'existe' });
    let c;
    try {
      c = await x.db.inserer('compagnies', { nom: d.entreprise, telephone: d.telephone, courriel: d.courriel, abonnement: 'essai', essai_fin: x.jourIci(new Date(+x.maintenant + ESSAI_JOURS * 864e5)) });
      await x.db.inserer('membres', { compagnie_id: c.id, courriel: d.courriel, nom: d.nom, role: 'proprietaire' });
      await x.db.inserer('reglages', { compagnie_id: c.id, ...departMetier(d.metier) });
    } catch (err) { // rien à moitié : le même lien pourra resservir
      if (c) await x.essayer(() => x.db.retirer('compagnies', { id: c.id }));
      await x.db.maj('inscriptions', i.id, { utilise_le: null });
      throw err;
    }
    // Le guide de départ, à la création de l'entreprise ; un courriel en panne ne bloque pas l'inscription
    await x.essayer(() => x.poster({ de: 'Korpo CRM', to: d.courriel, subject: 'Bienvenue : votre guide de départ', html: x.courrielHtml({ nom: 'Korpo CRM', couleur: '#242426', accent: '#ffd65a' },
      `Bonjour ${d.nom || ''},\n\nVotre compte pour « ${d.entreprise} » est créé. Ce guide vous montre, étape par étape, comment préparer votre entreprise et accueillir votre équipe. Transmettez-le à vos employés.`,
      'https://crm.korposolutions.com/guide-depart.pdf', 'Ouvrir le guide') }));
    return x.bien({ courriel: d.courriel, existant: compte === 'existe' });
  }
};
const ouvertes = (x) => Boolean(x.deps.creerCompte && x.deps.config?.inscriptions && x.deps.config?.conditions);

// ---------- Payer une facture : depuis la page du client ----------
export const paiementOffert = async (x, c) => Boolean(verifie(x, c) && stripePour(x, c.id) && (await x.db.un('branchements', { compagnie_id: c.id, genre: 'stripe', actif: true })));
export async function payer(x, { d, c, titre, client }) {
  const stripe = stripePour(x, c.id), b = stripe && (await x.db.un('branchements', { compagnie_id: c.id, genre: 'stripe', actif: true })), { solde } = etatFacture(d, await x.db.tous('paiements', { compagnie_id: c.id, facture_id: d.id }), x.auj);
  x.exiger(b, 'Le paiement en ligne n’est pas offert par cette entreprise.');
  x.exiger(solde >= 0.5, 'Cette facture est déjà payée.', 409);
  await x.limiter(`payer:${d.id}`, 20, 1, 'Trop d’essais. Appelez-nous plutôt.');
  const s = await stripe('POST', 'checkout/sessions', { mode: 'payment', locale: 'fr-CA', line_items: [{ quantity: 1, price_data: { currency: 'cad', unit_amount: Math.round(solde * 100), product_data: { name: titre, description: c.nom } } }], ...(x.courrielValide(client.courriel || '') ? { customer_email: client.courriel } : {}), metadata: { facture: d.id }, payment_intent_data: { description: `${titre} · ${c.nom}`, metadata: { facture: d.id } },
    expires_at: Math.floor(+x.maintenant / 1000) + 1860, success_url: `${x.site}/client.html?paye=1`, cancel_url: `${x.site}/client.html?paye=0` }, { compte: b.cle });
  return x.bien({ url: s.url });
}

// ---------- Ce que les services nous envoient ----------
const rep = (statut, texte = '') => ({ statut, type: 'text/plain; charset=utf-8', texte });

async function evenementStripe(x, ev) {
  const o = ev.data?.object || {}, { db, deps } = x;
  // Un avis d'essai ne compte jamais avec une vraie clé, et l'inverse non plus
  if (ev.livemode !== !deps.config?.stripe_essai) return;
  if (ev.account) {
    const b = await db.un('branchements', { genre: 'stripe', cle: ev.account });
    if (!b || !stripePour(x, b.compagnie_id)) return;
    if (ev.type === 'account.updated') { await db.maj('branchements', b.id, { actif: o.charges_enabled === true }); return; }
    if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(ev.type) || o.payment_status !== 'paid' || o.currency !== 'cad') return;
    const f = o.metadata?.facture && (await db.un('factures', { id: String(o.metadata.facture) })), reference = `stripe:${o.payment_intent || o.id}`, montant = cent(Number(o.amount_total) / 100);
    if (!f || f.compagnie_id !== b.compagnie_id || !(montant > 0) || (await db.un('paiements', { reference }))) return;
    // Stripe peut envoyer deux fois le même avis : la référence unique refuse le deuxième
    try { await db.inserer('paiements', { compagnie_id: f.compagnie_id, facture_id: f.id, montant, le: x.auj, moyen: 'Carte', note: 'Payé en ligne', reference }); } catch (err) { if (err?.code === '23505') return; throw err; }
    const c = await db.un('compagnies', { id: f.compagnie_id });
    await x.essayer(() => db.inserer('suivis', { compagnie_id: c.id, genre: 'facture', cible: f.id, type: 'paiement', texte: argentCents(montant), par: f.client?.nom || 'Client', le: x.le }));
    if (f.type === 'depot') await x.essayer(() => preparerFinale(x, c, f.chantier_id));
    await x.plusTard(() => synchroniser(x, c, f.id));
    const fini = await chantierPaye(x, f);
    await x.prevenir(c, fini ? 'chantier' : 'facture', fini ? `Chantier payé au complet : ${f.client?.nom || fini.nom}` : `Paiement reçu : ${argentCents(montant)}`, `${f.client?.nom || 'Votre client'} vient de payer ${argentCents(montant)} en ligne pour la facture n° ${f.numero}.${fini ? ' Tout le chantier est maintenant payé.' : ''}`, `/#/factures/${f.id}`);
    return;
  }
  await avisAbonnement(x, ev);
}

async function leadMeta(x, v) {
  const { db, deps } = x, id = String(v.leadgen_id || ''), b = await db.un('branchements', { genre: 'meta', cle: String(v.page_id || ''), actif: true }), c = b && (await db.un('compagnies', { id: b.compagnie_id }));
  if (!c || !/^\d+$/.test(id) || !(await x.place(`meta:${id}`, 1, 24 * 30))) return;
  try {
    const l = await deps.meta('GET', id, { access_token: await devoiler(x, b.donnees.jeton) }), champs = Object.fromEntries((l.field_data || []).map((f) => [f.name, (f.values || []).join(', ')])), { full_name, first_name, last_name, phone_number, email, street_address, city, ...reste } = champs;
    await recevoirLead(x, c, { nom: full_name || [first_name, last_name].filter(Boolean).join(' '), telephone: phone_number, courriel: email, adresse: [street_address, city].filter(Boolean).join(', '), details: Object.entries(reste).map(([k, val]) => `${k.replace(/_/g, ' ')} : ${val}`).join('\n') }, 'meta', 'Publicité Meta');
  } catch (err) { await db.retirer('essais', { cle: `meta:${id}` }); throw err; } // Meta réessaiera
}
async function recevoirLead(x, c, v, source, par) {
  const tel = x.enTelephone(v.telephone), courriel = x.ligne(v.courriel, 160).toLowerCase(), nom = x.ligne(v.nom, 120) || tel || courriel;
  x.exiger(tel || x.courrielValide(courriel), 'Il faut un téléphone ou un courriel.');
  return x.creerLead(c, { nom, tel, courriel: x.courrielValide(courriel) ? courriel : '', adresse: x.ligne(v.adresse, 200), source, par, creation: `Client ajouté par ${par}`, ajout: { type: 'note', texte: x.texte(v.details, 2000) || 'Demande reçue sans détail.' }, objet: 'Nouvelle demande : {nom}', intro: `{nom} vous a laissé ses coordonnées (${par}).` });
}

// req : { canal, methode, query, entetes(nom), brut } ; rend { statut, type, texte }
export async function recevoir(x, req) {
  const { secrets = {} } = x.deps, q = req.query;
  if (req.canal === 'stripe') {
    const parts = String(req.entetes('stripe-signature') || '').split(',').map((y) => y.trim().split('=')), t = parts.find(([k]) => k === 't')?.[1], v1 = parts.filter(([k]) => k === 'v1').map(([, v]) => v), attendues = await Promise.all((secrets.stripe || []).map((s) => signer(s, `${t}.${req.brut}`)));
    if (!t || Math.abs(+x.maintenant / 1000 - Number(t)) > 300 || !attendues.some((a) => v1.some((v) => pareil(v, a)))) return rep(400, 'signature');
    await evenementStripe(x, JSON.parse(req.brut));
    return rep(200, 'ok');
  }
  if (req.canal === 'ligne') return ligneRecue(x, req);
  if (req.canal === 'courriel') return courrielRecu(x, req);
  if (req.canal === 'meta') {
    if (req.methode === 'GET') return secrets.meta_verif && q.get('hub.mode') === 'subscribe' && pareil(q.get('hub.verify_token'), secrets.meta_verif) ? rep(200, String(q.get('hub.challenge') || '').replace(/[^\w-]/g, '')) : rep(403);
    if (!secrets.meta || !pareil(String(req.entetes('x-hub-signature-256') || '').replace(/^sha256=/, ''), await signer(secrets.meta, req.brut))) return rep(403, 'signature');
    const avis = JSON.parse(req.brut);
    for (const entree of avis.entry || []) for (const ch of entree.changes || []) if (ch.field === 'leadgen') await leadMeta(x, ch.value || {});
    if (x.deps.config.meta_messages) await recevoirMessages(x, avis);
    return rep(200, 'ok');
  }
  if (req.canal === 'lead' && req.methode === 'POST') {
    const cle = String(q.get('cle') || ''), b = /^[0-9a-f]{48}$/.test(cle) && (await x.db.un('branchements', { genre: 'lead', cle: await x.sha256(cle), actif: true })), c = b && (await x.db.un('compagnies', { id: b.compagnie_id }));
    if (!c || c.actif === false) return rep(404, 'Adresse inconnue.');
    let v;
    try { v = /^\s*\{/.test(req.brut) ? JSON.parse(req.brut) : Object.fromEntries(new URLSearchParams(req.brut)); } catch { return rep(400, 'Contenu illisible.'); }
    await x.limiter(`leads:${c.id}`, 120, 1, 'Trop de demandes.');
    // Les noms de champs les plus courants, en français et en anglais
    const plats = Object.fromEntries(Object.entries(v).filter(([, y]) => ['string', 'number'].includes(typeof y)).map(([k, y]) => [k.toLowerCase().replace(/[^a-z]/g, ''), String(y)])), prendre = (...n) => { for (const k of n) if (plats[k]) return plats[k]; return ''; };
    await recevoirLead(x, c, { nom: prendre('nom', 'name', 'fullname', 'nomcomplet') || [prendre('prenom', 'firstname'), prendre('nomdefamille', 'lastname')].filter(Boolean).join(' '), telephone: prendre('telephone', 'phone', 'phonenumber', 'tel'), courriel: prendre('courriel', 'email'), adresse: prendre('adresse', 'address', 'streetaddress'), details: prendre('details', 'message', 'description', 'notes', 'note') }, prendre('source').toLowerCase() || 'autre', 'un autre outil');
    return rep(200, 'ok');
  }
  return rep(404);
}
