// QuickBooks en ligne : clients, factures envoyées et paiements, du CRM vers QuickBooks seulement. Rien n'y est lu pour changer le CRM.
// Règles d'Intuit : un jeton ne se renouvelle qu'une fois (d'où le verrou), « requestid » empêche les doublons, et une réponse 200 peut contenir un refus.
// https://developer.intuit.com/app/developer/qbo/docs/api/accounting/all-entities/invoice
import { cent, argentCents, totauxFacture, lignesNettes, TYPES_FACTURE } from '../../../calcul.js';
import { abonne, garderBranchement, membreDe, pareil, patron } from './commun.js';

// ---------- Les jetons sont chiffrés dans la base : la clé reste au serveur ----------
export function coffre(phrase) {
  const cle = crypto.subtle.digest('SHA-256', new TextEncoder().encode(`crm:${phrase}`)).then((b) => crypto.subtle.importKey('raw', b, 'AES-GCM', false, ['encrypt', 'decrypt']));
  const en64 = (b) => btoa(Array.from(new Uint8Array(b), (x) => String.fromCharCode(x)).join('')), de64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  return {
    fermer: async (t) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return `${en64(iv)}.${en64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cle, new TextEncoder().encode(t)))}`; },
    ouvrir: async (t) => { const [iv, corps] = String(t).split('.'); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: de64(iv) }, await cle, de64(corps))); }
  };
}

// ---------- Ce qui bloque, en mots simples ----------
export const PROBLEMES = {
  reconnecter: 'QuickBooks demande de vous reconnecter. Rien n’est perdu : vos factures partiront après.',
  taxe: 'QuickBooks n’a pas encore vos taxes. Dans QuickBooks, ouvrez « Taxes » et ajoutez la TPS et la TVQ. Revenez ensuite ici.',
  compte: 'QuickBooks n’a aucun compte de revenus. Demandez à votre comptable d’en ajouter un.',
  abonnement: 'Votre abonnement QuickBooks est terminé ou son paiement n’a pas passé.',
  panne: 'QuickBooks ne répond pas en ce moment. Vos factures partiront toutes seules plus tard.'
};
class Probleme extends Error { constructor(genre) { super(PROBLEMES[genre]); this.genre = genre; } }
const REFUS = {
  610: 'Introuvable dans QuickBooks : quelqu’un l’y a supprimé.', 5020: 'Votre utilisateur QuickBooks n’a pas le droit d’ajouter des factures.', 5010: 'Quelqu’un modifiait la même fiche dans QuickBooks.',
  6140: 'Ce numéro existe déjà dans QuickBooks.', 6200: 'Cette période est fermée dans QuickBooks. Demandez à votre comptable de l’ouvrir.', 6210: 'Cette période est fermée dans QuickBooks. Demandez à votre comptable de l’ouvrir.',
  6240: 'Ce nom de client est déjà pris dans QuickBooks par un fournisseur ou un employé.', 6450: 'Déjà réglé dans QuickBooks : corrigez-le directement là-bas.', 6540: 'Ce paiement fait partie d’un dépôt déjà inscrit dans QuickBooks. Corrigez-le directement là-bas.'
};
// Seule une réponse d'Intuit compte comme un refus : après une coupure, on ne sait pas si la facture est passée
const refuse = (err) => err.statut >= 200 && err.statut < 500 && err.statut !== 429;
const enMots = (err) => (!refuse(err) ? 'QuickBooks n’a pas répondu. On réessaiera tout seul.' : REFUS[err.code] || `QuickBooks a refusé : ${String(err.message).slice(0, 200)}`);

// ---------- Appels ----------
const plusTard = (s) => new Date(Date.now() + Number(s) * 1000).toISOString();
const jetons = async (x, r) => ({ acces: await x.deps.coffre.fermer(r.access_token), acces_fin: plusTard(r.expires_in || 3600), jeton: await x.deps.coffre.fermer(r.refresh_token), jeton_fin: plusTard(r.x_refresh_token_expires_in || 8640000) });
function appels(x, b) {
  const { intuit, coffre: c } = x.deps;
  const acces = async (neuf) => {
    const d = b.donnees, garde = !neuf && d.acces && new Date(d.acces_fin) - Date.now() > 12e4 && (await c.ouvrir(d.acces).catch(() => ''));
    if (garde) return garde;
    const actuel = await c.ouvrir(d.jeton).catch(() => { throw new Probleme('reconnecter'); });
    const r = await intuit('POST', 'oauth/jeton', { grant_type: 'refresh_token', refresh_token: actuel }).catch((err) => { throw err.code === 'invalid_grant' ? new Probleme('reconnecter') : err; });
    b.donnees = { ...b.donnees, ...(await jetons(x, r)) };
    await x.db.maj('branchements', b.id, { donnees: b.donnees });
    return r.access_token;
  };
  const api = async (methode, chemin, corps, requestid) => {
    const envoyer = async (neuf) => intuit(methode, `company/${b.cle}/${chemin}`, corps, { acces: await acces(neuf), requestid });
    try { return await envoyer(false); } catch (err) {
      if (err.statut !== 401) throw err;
      return envoyer(true).catch((e2) => { throw e2.statut === 401 ? new Probleme('reconnecter') : e2; });
    }
  };
  const lire = async (type, ou) => (await api('GET', `query?query=${encodeURIComponent(`select * from ${type}${ou ? ` where ${ou}` : ''} maxresults 1000`)}`)).QueryResponse?.[type] || [];
  return { api, lire, renouveler: () => acces(true) };
}
const cite = (t) => `'${String(t).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

// Un seul envoi à la fois par entreprise. Un verrou oublié (panne du serveur) se libère après trois minutes.
async function verrouiller(x, b, quoi) {
  if (b.verrou && Date.now() - new Date(b.verrou) < 18e4) return { occupe: true };
  const pris = await x.db.maj('branchements', b.id, { verrou: new Date().toISOString() }, { verrou: b.verrou ?? null });
  if (!pris) return { occupe: true };
  try { return await quoi(pris); } finally { await x.db.maj('branchements', b.id, { verrou: null }, { verrou: pris.verrou }); }
}

// ---------- Ce que QuickBooks doit déjà avoir ----------
// Au Québec, le bon code de taxe est celui qui applique 5 % et 9,975 %, quel que soit son nom
async function lireReglages(b, lire) {
  const [prefs] = await lire('Preferences'), [codes, taux] = [await lire('TaxCode'), await lire('TaxRate')], pct = new Map(taux.map((t) => [String(t.Id), Number(t.RateValue)]));
  const bon = codes.filter((c) => c.Active !== false && !c.Hidden).find((c) => (c.SalesTaxRateList?.TaxRateDetail || []).map((d) => pct.get(String(d.TaxRateRef?.value))).sort((p, q) => p - q).join() === '5,9.975');
  b.donnees = { ...b.donnees, taxe: bon?.Id || '', numeros: prefs?.SalesFormsPrefs?.CustomTxnNumbers === true, devises: prefs?.CurrencyPrefs?.MultiCurrencyEnabled === true, monnaie: prefs?.CurrencyPrefs?.HomeCurrency?.value || 'CAD' };
}
const propre = (t, max) => String(t || '').replace(/[:\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// ---------- Envoyer ----------
// facture : une seule, tout de suite après un geste ; sinon tout ce qui n'est pas parti. auto : l'horloge du serveur
export async function synchroniser(x, c, facture = null, auto = false) {
  const b0 = x.deps.intuit && (await x.db.un('branchements', { compagnie_id: c.id, genre: 'quickbooks', actif: true }));
  if (!b0 || !abonne(c, x.auj) || b0.donnees.probleme === 'reconnecter') return null;
  return verrouiller(x, b0, async (b) => {
    const { db } = x, { api, lire, renouveler } = appels(x, b), fin = Date.now() + 5e4, fait = { factures: 0, paiements: 0, refus: 0, reste: false };
    let pannes = 0, probleme = '';
    const seule = facture ? { id: facture } : {};
    const [factures, paiements, liens] = await Promise.all([db.tous('factures', { compagnie_id: c.id, statut: ['envoyee', 'annulee'], ...seule }), db.tous('paiements', { compagnie_id: c.id, ...(facture ? { facture_id: facture } : {}) }), db.tous('quickbooks', { compagnie_id: c.id, realm: b.cle })]);
    const lien = (genre, cible) => liens.find((l) => l.genre === genre && l.cible === cible);
    const noter = async (genre, cible, champs) => {
      const l = lien(genre, cible);
      if (l) return Object.assign(l, await db.maj('quickbooks', l.id, { ...champs, le: x.le }));
      const neuf = await db.inserer('quickbooks', { compagnie_id: c.id, realm: b.cle, genre, cible, facture_id: null, essai: 0, erreur: '', ...champs, le: x.le });
      liens.push(neuf);
      return neuf;
    };
    // Le numéro de demande ne change qu'après un vrai refus : après une coupure, QuickBooks reconnaît la même demande et ne crée rien en double
    const creer = async (type, corps, cle, l, client, marque) => {
      try { return (await api('POST', type.toLowerCase(), corps, `${cle}-${l?.essai || 0}`))[type]; } catch (err) {
        if (err.code !== '600') throw err;
        const deja = (await lire(type, `CustomerRef = ${cite(client)}`)).find((y) => String(y.PrivateNote || '').includes(marque));
        if (!deja) throw err;
        return deja;
      }
    };
    const oublier = async (genre, cible) => { const l = lien(genre, cible); if (l) { await db.retirer('quickbooks', { id: l.id }); liens.splice(liens.indexOf(l), 1); } };
    const tenter = async (genre, cible, facture_id, quoi, encore = true) => {
      const l = lien(genre, cible);
      try { await noter(genre, cible, { etat: 'envoye', erreur: '', facture_id, ...(await quoi(l)) }); fait[`${genre}s`] += 1; return true; } catch (err) {
        if (err instanceof Probleme) throw err;
        if (err.code === '6190') throw new Probleme('abonnement');
        await noter(genre, cible, { etat: 'erreur', erreur: enMots(err), facture_id, essai: (l?.essai || 0) + (refuse(err) ? 1 : 0) });
        if (genre === 'facture' && refuse(err)) {
          // Un client, un article ou une taxe a pu être retiré là-bas : on les relit, puis on réessaie une fois
          b.donnees = { ...b.donnees, articles: {}, taxe: '' };
          await oublier('client', cleClient(factures.find((f) => f.id === cible)));
          if (encore && ['610', '2500', '6100', '6160', '6250'].includes(err.code)) return tenter(genre, cible, facture_id, quoi, false);
        }
        console.error('QuickBooks', genre, cible, err.statut, err.code, err.message);
        fait.refus += 1;
        if (!refuse(err) && (pannes += 1) > 1) throw new Probleme('panne');
        return false;
      }
    };

    // Deux « Jean Tremblay » : même nom, mais ni le même courriel ni le même téléphone
    const fiche = (f) => ({ nom: propre(f.client?.nom, 90) || 'Client sans nom', courriel: x.ligne(f.client?.courriel, 100).toLowerCase(), tel: x.enTelephone(f.client?.telephone), adresse: propre(f.client?.adresse, 200) });
    const cleClient = (f) => { const { nom, courriel, tel } = fiche(f); return `${nom.toLowerCase()}|${courriel || tel}`; };
    const trouverClient = async (f) => {
      const { nom, courriel, tel, adresse } = fiche(f), cle = cleClient(f), deja = lien('client', cle);
      if (deja) return deja.qb_id;
      const autre = (y) => { const mails = [courriel, String(y.PrimaryEmailAddr?.Address || '').toLowerCase()], tels = [tel, x.enTelephone(y.PrimaryPhone?.FreeFormNumber)], paires = [mails, tels].filter(([p, q]) => p && q); return paires.length > 0 && !paires.some(([p, q]) => p === q); };
      for (const essai of [nom, `${nom} (${tel || courriel || 'client'})`, `${nom} (facture ${f.numero})`]) {
        const [trouve] = await lire('Customer', `DisplayName = ${cite(essai)}`);
        if (trouve && autre(trouve)) continue;
        let id = trouve?.Id;
        if (!id) try { id = (await api('POST', 'customer', { DisplayName: essai, ...(x.courrielValide(courriel) ? { PrimaryEmailAddr: { Address: courriel } } : {}), ...(tel ? { PrimaryPhone: { FreeFormNumber: tel } } : {}), ...(adresse ? { BillAddr: { Line1: adresse } } : {}) })).Customer.Id; } catch (err) { if (err.code !== '6240') throw err; continue; } // pris par un fournisseur ou un employé
        await noter('client', cle, { etat: 'envoye', qb_id: id });
        return id;
      }
      throw Object.assign(new Error('nom pris'), { statut: 400, code: '6240' });
    };
    // Un article par genre de facture : le comptable peut changer son compte dans QuickBooks, les prochaines factures suivent
    const trouverArticle = async (type) => {
      const nom = TYPES_FACTURE[type] || 'Travaux', connus = b.donnees.articles || {};
      if (connus[nom]) return connus[nom];
      const lus = await lire('Item', `Name = ${cite(nom)}`);
      let id = lus.find((y) => y.Type !== 'Category' && y.Active !== false)?.Id;
      if (!id) {
        const comptes = (await lire('Account', "AccountType = 'Income'")).filter((y) => y.Active !== false), compte = ['ServiceFeeIncome', 'SalesOfProductIncome'].map((s) => comptes.find((y) => y.AccountSubType === s)).find(Boolean) || comptes[0];
        if (!compte) throw new Probleme('compte');
        id = (await api('POST', 'item', { Name: lus.length ? `${nom} (CRM)` : nom, Type: 'Service', IncomeAccountRef: { value: compte.Id } })).Item.Id;
      }
      b.donnees = { ...b.donnees, articles: { ...connus, [nom]: id } };
      return id;
    };
    const devise = () => (b.donnees.devises ? { CurrencyRef: { value: 'CAD' } } : {});

    const envoyerFacture = (f) => async (l) => {
      if (!b.donnees.taxe) { await lireReglages(b, lire); if (!b.donnees.taxe) throw new Probleme('taxe'); }
      const t = totauxFacture(f), taxe = b.donnees.taxe, marque = `CRM ${f.id.slice(0, 8)}`, rendu = (i, erreur = '') => ({ qb_id: i.Id, montant: t.total, jour: f.le, erreur });
      let numero;
      if (b.donnees.numeros) {
        const memes = await lire('Invoice', `DocNumber = ${cite(f.numero)}`), deja = memes.find((i) => Math.abs(Number(i.TotalAmt) - t.total) < 0.03);
        if (deja) return rendu(deja); // déjà inscrite à la main : on la relie au lieu d'en créer une deuxième
        numero = memes.length ? `${f.numero}-CRM` : String(f.numero);
      }
      const client = await trouverClient(f), article = await trouverArticle(f.type);
      let i = await creer('Invoice', { CustomerRef: { value: client }, TxnDate: f.le, DueDate: f.echeance || f.le, ...(numero ? { DocNumber: numero } : {}), ...devise(), GlobalTaxCalculation: 'TaxExcluded', PrivateNote: `Facture n° ${f.numero} · ${marque}`,
        Line: lignesNettes(f).map((y) => ({ DetailType: 'SalesItemLineDetail', Amount: cent(Number(y.montant)), Description: `${numero ? '' : `Facture n° ${f.numero} · `}${x.ligne(y.nom, 1000)}`, SalesItemLineDetail: { ItemRef: { value: article }, Qty: 1, UnitPrice: cent(Number(y.montant)), TaxCodeRef: { value: taxe } } })) }, `f-${f.id}`, l, client, marque);
      // QuickBooks arrondit parfois les taxes autrement : on lui donne celles de la facture que le client a reçue
      const ecart = () => cent(Number(i.TotalAmt) - t.total), lignes = i.TxnTaxDetail?.TaxLine || [];
      if (ecart() && Math.abs(ecart()) < 0.05 && lignes.length === 2) await x.essayer(async () => {
        const juste = (y) => (Number(y.TaxLineDetail?.TaxPercent) === 5 ? t.tps : t.tvq);
        i = (await api('POST', 'invoice', { Id: i.Id, SyncToken: i.SyncToken, sparse: true, TxnTaxDetail: { TotalTax: cent(t.tps + t.tvq), TaxLine: lignes.map((y) => ({ ...y, Amount: juste(y) })) } })).Invoice;
      });
      return rendu(i, ecart() ? `QuickBooks affiche ${argentCents(Number(i.TotalAmt))} au lieu de ${argentCents(t.total)}. Vérifiez cette facture dans QuickBooks.` : '');
    };
    const annuler = (type, chemin, plus = {}) => async (l) => {
      let o;
      try { o = (await api('GET', `${type.toLowerCase()}/${l.qb_id}`))[type]; } catch (err) { if (err.code !== '610') throw err; } // déjà supprimé là-bas
      if (o) await api('POST', chemin, { Id: o.Id, SyncToken: o.SyncToken, ...plus });
      return { etat: 'annule' };
    };
    const envoyerPaiement = (p, lf) => async (l) => {
      const i = (await api('GET', `invoice/${lf.qb_id}`)).Invoice, montant = cent(Number(p.montant)), champs = { montant, jour: p.le }, marque = `CRM ${p.id.slice(0, 8)}`;
      const base = { CustomerRef: { value: i.CustomerRef.value }, TotalAmt: montant, TxnDate: p.le, ...devise(), PrivateNote: `${[p.moyen, x.ligne(p.note, 200)].filter(Boolean).join(' · ')} · ${marque}` }, sur = (max) => [{ Amount: Math.min(montant, max), LinkedTxn: [{ TxnId: i.Id, TxnType: 'Invoice' }] }];
      if (l?.qb_id) {
        const o = (await api('GET', `payment/${l.qb_id}`)).Payment;
        await api('POST', 'payment', { ...base, Id: o.Id, SyncToken: o.SyncToken, sparse: true, Line: sur(cent(Number(i.Balance) + Number(l.montant))) });
        return champs;
      }
      // Souvent inscrit par le comptable, à partir de la banque : on ne le compte pas deux fois
      if (Number(i.Balance) <= 0) return { ...champs, qb_id: null, erreur: 'Cette facture était déjà payée dans QuickBooks : ce paiement n’y a pas été ajouté une deuxième fois.' };
      return { ...champs, qb_id: (await creer('Payment', { ...base, Line: sur(cent(Number(i.Balance))) }, `p-${p.id}`, l, i.CustomerRef.value, marque)).Id };
    };

    const patiente = (l) => auto && l?.etat === 'erreur' && x.maintenant - new Date(l.le) < 12 * 36e5; // l'horloge ne s'acharne pas
    const vivant = (l) => l?.qb_id && !['annule', 'regle'].includes(l.etat);
    const suivre = async (f) => {
      let l = lien('facture', f.id);
      if (l?.etat === 'regle' || patiente(l)) return;
      if (f.statut === 'annulee') { if (vivant(l)) await tenter('facture', f.id, f.id, annuler('Invoice', 'invoice?operation=void')); return; }
      if (!l && x.jourIci(new Date(f.envoyee_le || `${f.le}T12:00:00`)) < b.donnees.depuis) return;
      if (!l?.qb_id && !(await tenter('facture', f.id, f.id, envoyerFacture(f)))) return;
      l = lien('facture', f.id);
      const siens = paiements.filter((p) => p.facture_id === f.id);
      for (const p of siens) {
        const lp = lien('paiement', p.id), change = lp && (Number(lp.montant) !== Number(p.montant) || lp.jour !== p.le);
        if (!lp || (!patiente(lp) && (lp.etat === 'erreur' || (vivant(lp) && change)))) await tenter('paiement', p.id, f.id, envoyerPaiement(p, l));
      }
      for (const lp of liens.filter((y) => y.genre === 'paiement' && y.facture_id === f.id && !siens.some((p) => p.id === y.cible))) {
        if (vivant(lp) && !patiente(lp)) await tenter('paiement', lp.cible, f.id, annuler('Payment', 'payment?operation=update&include=void', { sparse: true }));
        else if (!lp.qb_id) await oublier('paiement', lp.cible);
      }
    };
    try {
      if (b.donnees.probleme === 'taxe' || (!facture && !auto)) { await lireReglages(b, lire); if (!b.donnees.taxe) throw new Probleme('taxe'); }
      for (const f of factures.sort((p, q) => p.numero - q.numero)) { if (Date.now() > fin) { fait.reste = true; break; } await suivre(f); }
      // Sans facture pendant tout l'hiver, la connexion mourrait après 100 jours
      if (auto && new Date(b.donnees.jeton_fin) - Date.now() < 60 * 864e5) await renouveler();
    } catch (err) {
      if (!(err instanceof Probleme)) console.error(err);
      probleme = err instanceof Probleme ? err.genre : 'panne';
    }
    b.donnees = { ...b.donnees, dernier: x.le, probleme: probleme === 'panne' ? '' : probleme };
    await db.maj('branchements', b.id, { donnees: b.donnees });
    return { ...fait, ...(probleme ? { probleme, message: PROBLEMES[probleme] } : {}) };
  });
}
// Une fois l'heure : ce qui n'est pas parti, les plus anciens d'abord
export async function suivreQuickBooks(x) {
  if (!x.deps.intuit) return 0;
  const l = (await x.db.tous('branchements', { genre: 'quickbooks', actif: true })).filter((b) => b.donnees.probleme !== 'reconnecter').sort((p, q) => String(p.donnees.dernier || '').localeCompare(String(q.donnees.dernier || ''))), fin = Date.now() + 8e4;
  let n = 0;
  for (const b of l) {
    if (Date.now() > fin) break;
    const c = await x.db.un('compagnies', { id: b.compagnie_id });
    if (c && c.actif !== false && (await x.essayer(() => synchroniser(x, c, null, true)))) n += 1;
  }
  return n;
}
export const etatQuickBooks = (x, b) => ({ offert: Boolean(x.deps.intuit), ...(b?.actif ? { entreprise: b.donnees.entreprise, depuis: b.donnees.depuis, dernier: b.donnees.dernier || null, numeros: b.donnees.numeros === true, probleme: b.donnees.probleme || '', message: PROBLEMES[b.donnees.probleme] || '' } : { entreprise: '' }) });

// ---------- Les gestes de la personne ----------
export const ACTIONS_QB = {
  qb_relier: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), { deps } = x;
    x.exiger(deps.intuit, 'La connexion à QuickBooks n’est pas encore offerte.');
    const etat = `qb-${x.hasard(24)}`, deja = await x.db.un('branchements', { compagnie_id: c.id, genre: 'quickbooks' });
    await garderBranchement(x, c.id, 'quickbooks', { ...(deja ? {} : { cle: `attente:${c.id}` }), donnees: { ...(deja?.donnees || {}), etat, etat_le: x.le } });
    return x.bien({ url: `https://appcenter.intuit.com/connect/oauth2?${new URLSearchParams({ client_id: deps.config.intuit_app, response_type: 'code', scope: 'com.intuit.quickbooks.accounting', redirect_uri: `${x.site}/`, state: etat })}` });
  },
  qb_finir: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), { deps, db } = x, realm = String(corps.realm || ''), b0 = await db.un('branchements', { compagnie_id: c.id, genre: 'quickbooks' });
    x.exiger(deps.intuit && b0 && /^\d{5,25}$/.test(realm) && pareil(corps.etat, b0.donnees.etat) && x.maintenant - new Date(b0.donnees.etat_le) < 36e5, 'Cette connexion est expirée. Recommencez.', 409);
    x.exiger(!(await db.tous('branchements', { genre: 'quickbooks', cle: realm })).some((y) => y.id !== b0.id), 'Cette entreprise QuickBooks est déjà reliée à un autre compte du CRM.', 409);
    const r = await verrouiller(x, b0, async (b) => {
      const { etat: _e, etat_le: _l, ...garde } = b.donnees, meme = b.actif && b.cle === realm;
      const recus = await deps.intuit('POST', 'oauth/jeton', { grant_type: 'authorization_code', code: String(corps.code || ''), redirect_uri: `${x.site}/` });
      b.cle = realm;
      b.donnees = { ...(meme ? garde : {}), ...(await jetons(x, recus)), depuis: (meme && garde.depuis) || x.auj, probleme: '', articles: {} };
      const { lire } = appels(x, b), [info] = await lire('CompanyInfo');
      await lireReglages(b, lire);
      x.exiger(b.donnees.monnaie === 'CAD', 'Cette entreprise QuickBooks n’est pas en dollars canadiens. Choisissez-en une autre.');
      b.donnees.entreprise = x.ligne(info?.CompanyName, 120) || 'QuickBooks';
      if (!b.donnees.taxe) b.donnees.probleme = 'taxe';
      await db.maj('branchements', b.id, { cle: realm, actif: true, donnees: b.donnees });
      return b;
    });
    x.exiger(!r.occupe, 'Un envoi est en cours. Réessayez dans une minute.', 409);
    return x.bien(etatQuickBooks(x, { ...r, actif: true }));
  },
  // Après chaque facture ou paiement (facture : son numéro interne), ou quand la personne le demande
  qb_envoyer: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie);
    await x.limiter(`qb:${c.id}`, 600, 1, 'Trop d’envois vers QuickBooks. Réessayez plus tard.');
    return x.bien((await synchroniser(x, c, corps.facture ? String(corps.facture) : null)) || {});
  },
  qb_depuis: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'quickbooks', actif: true });
    x.exiger(b && /^\d{4}-\d\d-\d\d$/.test(corps.depuis || '') && corps.depuis <= x.auj, 'Choisissez une date passée.');
    const r = await verrouiller(x, b, (y) => x.db.maj('branchements', y.id, { donnees: { ...y.donnees, depuis: corps.depuis } }));
    x.exiger(!r.occupe, 'Un envoi est en cours. Réessayez dans une minute.', 409);
    return x.bien();
  },
  // « C'est réglé » : corrigé à la main dans QuickBooks, le CRM n'y touche plus
  qb_regler: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie), l = await x.db.un('quickbooks', { id: String(corps.lien || ''), compagnie_id: c.id });
    x.exiger(l, 'Introuvable.', 404);
    await x.db.maj('quickbooks', l.id, { etat: 'regle', erreur: '', le: x.le });
    return x.bien();
  },
  qb_retirer: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'quickbooks' });
    if (!b) return x.bien();
    if (b.donnees.jeton && x.deps.intuit) await x.essayer(async () => x.deps.intuit('POST', 'oauth/retirer', { token: await x.deps.coffre.ouvrir(b.donnees.jeton) }));
    await x.db.maj('branchements', b.id, { cle: `attente:${c.id}`, actif: false, donnees: {} });
    return x.bien();
  }
};
