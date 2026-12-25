// L'abonnement au CRM, payé à Korpo : le forfait selon la taille de l'équipe, la carte et les taxes chez Stripe.
// Les prix viennent de forfaits.js ; le serveur les crée dans Stripe à la première vente.
import { FORFAITS, forfaitDe, forfaitPour } from '../../../forfaits.js';
import { patron, stripePour } from './commun.js';

const VIVANTS = ['active', 'trialing', 'past_due', 'unpaid'], EN_ORDRE = ['active', 'trialing'];
// Les employés actifs, ou les accès au CRM s'il y en a plus. Le propriétaire et les sous-traitants ne comptent pas.
const taille = async (x, c) => Math.max(1, (await x.db.tous('employes', { compagnie_id: c.id })).filter((y) => y.actif !== false).length, (await x.db.tous('membres', { compagnie_id: c.id })).filter((y) => y.role !== 'proprietaire').length);

export async function etatAbonnement(x, c) {
  const stripe = stripePour(x, c.id);
  return { etat: c.abonnement || 'offert', fin: c.essai_fin || null, forfait: c.forfait || null, taille: await taille(x, c), offert: Boolean(stripe), essai: Boolean(stripe && x.deps.config?.stripe_essai), gerable: Boolean(stripe && c.stripe_abonnement) };
}

async function prixStripe(stripe, f) {
  const cents = Math.round(f.prix * 100), cle = `crm_${f.cle}_${cents}`, deja = (await stripe('GET', `prices?${new URLSearchParams({ 'lookup_keys[]': cle, active: 'true', limit: '1' })}`)).data?.[0];
  if (deja) return deja.id;
  // « exclusive » : les taxes s'ajoutent au prix affiché. Le code de taxe est celui d'un logiciel en ligne pour entreprise
  return (await stripe('POST', 'prices', { currency: 'cad', unit_amount: cents, recurring: { interval: 'month' }, tax_behavior: 'exclusive', lookup_key: cle, metadata: { forfait: f.cle }, product_data: { name: `Korpo CRM, ${f.nom}`, tax_code: 'txcd_10103001' } }, { cle: `prix-${cle}` })).id;
}
// Sans inscription à la TPS et à la TVQ dans Stripe, les factures partiraient sans taxes : mieux vaut ne rien vendre
async function taxesPretes(stripe) {
  const [reglages, inscriptions] = await Promise.all([stripe('GET', 'tax/settings'), stripe('GET', 'tax/registrations?status=active&limit=100')]);
  const ca = (inscriptions.data || []).filter((y) => y.country === 'CA').map((y) => y.country_options?.ca || {});
  return reglages.status === 'active' && ca.some((y) => y.type === 'standard') && ca.some((y) => y.type === 'province_standard' && y.province_standard?.province === 'QC');
}
// L'état vient toujours de Stripe, jamais de l'avis reçu : les avis peuvent arriver dans le désordre
const noter = (x, c, s) => x.db.maj('compagnies', c.id, { stripe_client: String(s.customer), stripe_abonnement: s.id, forfait: forfaitDe(s.items?.data?.[0]?.price?.metadata?.forfait)?.cle || c.forfait || null, abonnement: EN_ORDRE.includes(s.status) ? 'actif' : s.status === 'past_due' ? 'retard' : 'fini' });
const portail = async (x, stripe, client) => x.bien({ url: (await stripe('POST', 'billing_portal/sessions', { customer: client, return_url: `${x.site}/#/reglages` })).url });
// Le forfait choisi doit contenir toute l'équipe
async function choisir(x, c, cle) {
  const n = await taille(x, c), f = cle ? forfaitDe(String(cle)) : forfaitPour(n);
  x.exiger(n <= FORFAITS.at(-1).max, `Pour plus de ${FORFAITS.at(-1).max} employés, écrivez-nous : le prix se fait sur demande.`);
  x.exiger(f, 'Choisissez un forfait.');
  x.exiger(n <= f.max, `Votre équipe compte ${n} personnes : choisissez un forfait plus grand.`);
  return f;
}

export const ACTIONS_ABONNEMENT = {
  abonner: async (x, corps) => {
    const { c, m } = await patron(x, corps.compagnie), stripe = stripePour(x, c.id);
    x.exiger(stripe, 'L’abonnement en ligne n’est pas encore offert.');
    x.exiger(['essai', 'fini'].includes(c.abonnement), 'Votre abonnement est déjà actif.');
    const f = await choisir(x, c, corps.forfait);
    if (!(await taxesPretes(stripe))) { console.error('Stripe : inscriptions à la TPS et à la TVQ manquantes'); x.exiger(false, 'L’abonnement en ligne n’est pas encore prêt. Écrivez-nous et nous vous aiderons.', 503); }
    let client = c.stripe_client;
    if (client) {
      // Deux onglets ou un avis en retard ne font pas deux abonnements
      const s = ((await stripe('GET', `subscriptions?${new URLSearchParams({ customer: client, status: 'all', limit: '20' })}`)).data || []).find((y) => VIVANTS.includes(y.status));
      if (s) { await noter(x, c, s); return portail(x, stripe, client); }
      for (const y of (await stripe('GET', `checkout/sessions?${new URLSearchParams({ customer: client, status: 'open', limit: '20' })}`)).data || []) await stripe('POST', `checkout/sessions/${y.id}/expire`);
    } else {
      client = (await stripe('POST', 'customers', { email: m.courriel, name: c.nom, preferred_locales: ['fr-CA'], metadata: { compagnie: c.id } }, { cle: `client-${c.id}` })).id;
      await x.db.maj('compagnies', c.id, { stripe_client: client });
    }
    // Un essai entamé se termine : la carte n'est facturée qu'à la fin (Stripe exige au moins deux jours)
    const reste = c.abonnement === 'essai' && c.essai_fin ? Math.ceil((new Date(`${c.essai_fin}T23:59:59Z`) - x.maintenant) / 864e5) : 0;
    const s = await stripe('POST', 'checkout/sessions', {
      mode: 'subscription', line_items: [{ price: await prixStripe(stripe, f), quantity: 1 }], customer: client, client_reference_id: c.id, metadata: { compagnie: c.id },
      automatic_tax: { enabled: true }, billing_address_collection: 'required', customer_update: { address: 'auto', name: 'auto' },
      subscription_data: { metadata: { compagnie: c.id }, ...(reste >= 2 ? { trial_period_days: reste } : {}) }, locale: 'fr-CA', success_url: `${x.site}/?retour=abonnement`, cancel_url: `${x.site}/#/reglages`
    });
    return x.bien({ url: s.url });
  },
  // Changer de forfait : le propriétaire a confirmé le nouveau prix à l'écran
  forfait_changer: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), stripe = stripePour(x, c.id);
    x.exiger(stripe && c.stripe_abonnement && c.abonnement === 'actif', 'Aucun abonnement en ligne à changer.');
    x.exiger(corps.forfait, 'Choisissez un forfait.');
    const f = await choisir(x, c, corps.forfait), s = await stripe('GET', `subscriptions/${c.stripe_abonnement}`), ligne = s.items?.data?.[0];
    x.exiger(ligne && EN_ORDRE.includes(s.status), 'Votre abonnement a besoin d’une carte valide avant de changer de forfait.', 409);
    if (ligne.price?.metadata?.forfait !== f.cle) await noter(x, c, await stripe('POST', `subscriptions/${s.id}`, { items: [{ id: ligne.id, price: await prixStripe(stripe, f) }], proration_behavior: 'create_prorations' }));
    else await noter(x, c, s);
    return x.bien({ forfait: f.cle });
  },
  abonnement: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), stripe = stripePour(x, c.id);
    x.exiger(stripe && c.stripe_client, 'Aucun abonnement en ligne pour ce compte.');
    return portail(x, stripe, c.stripe_client);
  }
};

export async function avisAbonnement(x, ev) {
  const o = ev.data?.object || {}, id = ev.type === 'checkout.session.completed' && o.mode === 'subscription' ? o.subscription : /^customer\.subscription\./.test(ev.type) ? o.id : null;
  const annonce = id && String(o.metadata?.compagnie || ''), stripe = id && stripePour(x, annonce);
  if (!stripe) return;
  const s = await stripe('GET', `subscriptions/${id}`), c = await x.db.un('compagnies', { id: String(s.metadata?.compagnie || '') });
  if (!c || c.id !== annonce || (c.stripe_abonnement && c.stripe_abonnement !== s.id && !EN_ORDRE.includes(s.status))) return;
  await noter(x, c, s);
}
