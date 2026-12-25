// Réglages, partie « services branchés » : paiement en ligne, textos, leads Meta, autre outil, abonnement.
import { e, dire, essayer, formulaire, confirmer, fenetre, enTete } from './outils.js';
import { S, garderReglages, avecProduction, demandeDepot } from './donnees.js';
import { dateCourte } from './calcul.js';
import { TEXTOS } from './doc/messages.js';
import { GESTES_QB, blocReglages } from './quickbooks.js';
import { FORFAITS, forfaitDe, forfaitPour } from './forfaits.js';

let outils = {}, etat = null;
const appeler = (corps) => outils.base.appelClient({ compagnie: S.compagnie.id, ...corps });
const patron = () => S.profil.role === 'proprietaire';
const b = (geste, texte, plein, tous) => `<button type="button" class="ui-btn ${plein ? 'ui-btn-primary' : 'ui-btn-outline'}" data-geste="${geste}"${tous || patron() ? '' : ' disabled'}>${texte}</button>`;
const bloc = (titre, mot, corps) => `<div class="branchement"><h3>${titre}<small>${mot}</small></h3>${corps}</div>`;
const BIENTOT = '<p class="aide">Pas encore offert. Il apparaîtra ici dès que ce sera prêt.</p>';
const ABONNEMENTS = { offert: 'Inclus', essai: 'Essai gratuit', actif: 'Actif', retard: 'Paiement en retard', fini: 'Terminé' };

export const servicesHtml = () => `<section class="ui-card champs" id="branchements"><h2 class="ui-title">Services branchés</h2><div>${etat ? contenu() : '<p class="aide">Lecture…</p>'}</div></section>`;
function contenu() {
  const { stripe, textos, meta, lead, quickbooks, interac, abonnement: a } = etat, t = S.reglages.textos || {};
  const message = (cle, titre) => `<label class="case"><input type="checkbox" name="${cle}"${t[cle] ? ' checked' : ''}> ${titre}</label><label>Texte envoyé<textarea name="${cle}_texte" rows="3" maxlength="480">${e(t[`${cle}_texte`] || TEXTOS[cle])}</textarea></label>`;
  return [
    abonnementHtml(a),
    avecProduction() && bloc('QuickBooks', quickbooks.entreprise ? e(quickbooks.entreprise) : '', !quickbooks.offert ? BIENTOT : blocReglages(b)),
    avecProduction() && bloc('Paiement des factures par carte', stripe.etat === 'actif' ? 'Activé' : stripe.etat === 'incomplet' ? 'À terminer' : '', !stripe.offert ? BIENTOT : stripe.etat === 'actif' ? '<p class="aide">Vos clients voient « Payer par carte » sur leur facture. L’argent va directement dans votre compte Stripe, et le paiement s’inscrit tout seul dans le CRM. Un remboursement fait dans Stripe se corrige à la main dans la facture.</p>' : `<p class="aide">L’argent va directement dans votre propre compte Stripe. Stripe retient ses frais sur chaque paiement : consultez-les avant d’activer.</p><div class="kx-pipe-avenir">${b('stripe', stripe.etat === 'incomplet' ? 'Continuer avec Stripe' : 'Activer avec Stripe', true)}</div>`),
    avecProduction() && (demandeDepot() || interac?.actif) && interacHtml(interac),
    ligneHtml(textos, message),
    bloc('Clients de vos publicités Facebook et Instagram', meta.page ? e(meta.page) : '', !meta.offert ? BIENTOT : meta.page ? `<p class="aide">Chaque formulaire rempli sur Facebook ou Instagram arrive dans vos clients.</p><div class="kx-pipe-avenir">${b('meta', 'Changer de page')}${b('meta-retirer', 'Débrancher')}</div>` : `<p class="aide">Branchez votre page : les formulaires remplis arrivent dans vos clients en quelques secondes.</p><div class="kx-pipe-avenir">${b('meta', 'Brancher ma page Facebook', true)}</div>`),
    bloc('Clients d’un autre outil', lead.existe ? 'Activé' : '', `<p class="aide">Une adresse secrète que Zapier, Make ou votre site peuvent appeler pour ajouter un client. ${lead.existe ? 'Une nouvelle adresse remplace l’ancienne, qui cesse de fonctionner.' : ''}</p><div class="kx-pipe-avenir">${b('lead', lead.existe ? 'Créer une nouvelle adresse' : 'Créer mon adresse')}</div>`)
  ].filter(Boolean).join('');
}
// ---------- L'abonnement au CRM ----------
const equipe = (n) => `${n} employé${n > 1 ? 's' : ''}`, joursAvant = (jour) => Math.round((new Date(`${jour}T12:00:00`) - new Date().setHours(12, 0, 0, 0)) / 864e5);
const GRANDE = `<p class="aide">Pour plus de ${FORFAITS.at(-1).max} employés, le prix se fait sur demande. <a href="decouvrir.html#contact">Écrivez-nous</a>.</p>`;
function abonnementHtml(a) {
  const f = forfaitDe(a.forfait), juste = forfaitPour(a.taille), attente = a.etat === 'essai' && a.fin && joursAvant(a.fin) >= 2, essai = a.essai ? '<p class="aide">Mode essai de Stripe : aucune vraie carte n’est facturée.</p>' : '';
  const mot = `${ABONNEMENTS[a.etat]}${a.etat === 'essai' && a.fin ? ` jusqu’au ${dateCourte(a.fin)}` : ['actif', 'retard'].includes(a.etat) && f ? ` · ${f.nom}` : ''}`;
  if (a.etat === 'offert') return bloc('Votre abonnement au CRM', mot, '<p class="aide">Votre accès est inclus.</p>');
  if (!a.offert) return bloc('Votre abonnement au CRM', mot, ['essai', 'fini'].includes(a.etat) ? '<p class="aide">L’abonnement en ligne ouvrira bientôt. Vos données restent à vous.</p>' : '');
  if (['essai', 'fini'].includes(a.etat)) return bloc('Votre abonnement au CRM', mot, !juste ? GRANDE : `<p class="aide">Toutes les fonctions sont dans chaque forfait. Votre équipe compte ${equipe(a.taille)}.</p>
    <fieldset class="forfaits"><legend class="cache">Forfait</legend>${FORFAITS.map((y) => `<label><input type="radio" name="forfait" value="${y.cle}"${y === juste ? ' checked' : ''}${a.taille > y.max ? ' disabled' : ''}><span><b>${y.nom}</b><strong>${y.prix} $</strong><small>par mois, plus taxes</small></span></label>`).join('')}</fieldset>
    <p class="aide">${attente ? 'Votre essai continue : la carte n’est pas facturée avant la fin.' : 'Le premier mois est facturé à l’inscription.'} Sans engagement : vous arrêtez quand vous voulez, et vos données restent à vous.</p>${essai}<div class="kx-pipe-avenir">${b('abonner', 'M’abonner', true)}</div>`);
  const trop = a.etat === 'actif' && f && a.taille > f.max;
  return bloc('Votre abonnement au CRM', mot, `${trop ? `<p class="aide mal">Votre équipe compte ${equipe(a.taille)}, plus que votre forfait. Rien n’est bloqué ni facturé de plus sans votre accord.</p>${juste ? '' : GRANDE}` : ''}${a.etat === 'retard' ? '<p class="aide mal">Le dernier paiement n’a pas passé. Mettez votre carte à jour pour garder votre accès.</p>' : ''}${essai}${a.gerable ? `<div class="kx-pipe-avenir">${a.etat === 'actif' && juste ? b('forfait', 'Changer de forfait', trop) : ''}${b('gerer', 'Gérer ma carte et mes factures', a.etat === 'retard')}</div>` : ''}`);
}
function changerForfait() {
  const a = etat.abonnement, juste = forfaitPour(a.taille), possibles = FORFAITS.filter((f) => a.taille <= f.max);
  formulaire({ titre: 'Changer de forfait', bouton: 'Confirmer ce forfait', aide: 'Le nouveau prix commence aujourd’hui. La différence pour le reste du mois s’ajoute à votre prochaine facture, ou s’en déduit.', champs: [{ type: 'liste', nom: 'forfait', titre: 'Forfait', valeur: a.taille > (forfaitDe(a.forfait)?.max || 0) ? juste.cle : a.forfait, options: possibles.map((f) => [f.cle, `${f.nom} : ${f.prix} $ par mois, plus taxes`]) }], envoyer: async (v) => {
    if (v.forfait === a.forfait) { dire('C’est déjà votre forfait.'); return true; }
    const r = await appeler({ action: 'forfait_changer', forfait: v.forfait });
    if (!r.ok) { dire(r.erreur, 'error'); return false; }
    dire(`Votre forfait est maintenant : ${forfaitDe(r.forfait).nom}.`); await lireServices(outils.zone);
  } });
}
// ---------- Dépôts par Interac ----------
function interacHtml(i) {
  const adresse = `<form data-interac class="champs"><label>Courriel où vous recevez vos virements<input type="email" name="interac_courriel" maxlength="160" placeholder="paiements@votre-entreprise.ca" value="${e(S.reglages.interac_courriel || '')}"></label><button type="submit" class="ui-btn ui-btn-outline">Enregistrer</button></form>`;
  const texte = '<p class="aide">Dès que le client signe, « Demander le dépôt » prépare le message : montant, courriel Interac et numéro de soumission. Vous l’envoyez de votre téléphone.</p>';
  if (i?.actif) return bloc('Dépôts par Interac', 'Automatique', `<p class="aide">Le client reçoit la demande de fonds et la paie. Le dépôt s’inscrit tout seul dans son dossier, déduit de la facture finale.</p>${adresse}<div class="kx-pipe-avenir">${b('interac-retirer', 'Débrancher Zum Rails')}</div>`);
  return bloc('Dépôts par Interac', '', `${texte}${adresse}${i?.offert ? `<p class="aide">Pour que la demande parte et s’inscrive toute seule, il faut un compte chez Zum Rails, un service relié à Interac. Votre banque ne le permet pas à un autre logiciel. Demandez-leur leurs frais avant de vous engager.</p><div class="kx-pipe-avenir">${b('interac', 'Brancher Zum Rails')}</div>` : ''}`);
}
function brancherInterac() {
  formulaire({ titre: 'Brancher Zum Rails', bouton: 'Brancher', aide: 'Dans votre compte Zum Rails, ouvrez « Settings », puis « Webhook & API Settings ». Copiez les deux clés ici : elles sont gardées chiffrées.', champs: [{ nom: 'utilisateur', titre: 'API Username', requis: true }, { nom: 'mdp', titre: 'API Password', type: 'password', requis: true }], envoyer: async (v) => {
    const r = await appeler({ action: 'interac_relier', ...v });
    if (!r.ok) { dire(r.erreur, 'error'); return false; }
    dire('Zum Rails est branché.'); await lireServices(outils.zone); montrerAdresse('interac', r.url);
  } });
}
// ---------- Ma ligne téléphonique : celle que l'entreprise a déjà ----------
function ligneHtml(t, message) {
  const branchee = Boolean(t.par), envois = `<form data-textos class="champs">${message('manque', 'Texto automatique après un appel manqué')}${message('demande', 'Texto de confirmation après une demande web')}<p class="aide">{compagnie} et {prenom} se remplissent tout seuls. Gardez « ARRET » dans chaque texte : vos clients doivent pouvoir se désabonner.</p><button type="submit" class="ui-btn ui-btn-primary">Enregistrer</button></form>`;
  if (!branchee) return bloc('Ma ligne téléphonique', 'Votre téléphone', `<p class="aide">Vous n’avez rien à brancher pour écrire à un client : le CRM ouvre le texto déjà rédigé sur votre téléphone, avec votre numéro.</p>${t.offert ? `<p class="aide">Vous avez une ligne d’affaires (JustCall, Twilio, On/Off ou autre) ? Branchez-la : les textos reçus et les appels manqués arriveront tout seuls dans la fiche du client.</p><div class="kx-pipe-avenir">${b('ligne', 'Brancher ma ligne')}</div>` : ''}`);
  return bloc('Ma ligne téléphonique', `${e(t.chez)}${t.numero ? ` · ${e(t.numero)}` : ''}`, `<p class="aide">Les textos reçus${t.appels ? ' et les appels manqués' : ''} arrivent dans la fiche du client.${t.vers ? ` Les appels sonnent au ${e(t.vers)}.` : ''}${t.appels ? '' : ' Vos appels fonctionnent comme avant : le CRM ne voit pas ceux que vous manquez.'}${t.envoie ? '' : ' Pour écrire, le CRM ouvre le texto sur votre téléphone.'}</p>${t.envoie ? envois : ''}<div class="kx-pipe-avenir">${b('ligne', 'Changer de ligne')}${b('ligne-retirer', 'Débrancher')}</div>`);
}
const GUIDES = {
  twilio: ['Twilio', 'Ouvrez console.twilio.com. Vos deux clés sont sur la première page, sous « Account Info ».', [{ nom: 'sid', titre: 'Account SID', requis: true, exemple: 'AC…' }, { nom: 'jeton', titre: 'Auth Token', type: 'password', requis: true }]],
  justcall: ['JustCall', 'Dans JustCall, cliquez sur votre photo, puis « APIs and Webhooks ». Il faut leur forfait Team ou plus élevé.', [{ nom: 'cle', titre: 'API Key', requis: true }, { nom: 'jeton', titre: 'API Secret', type: 'password', requis: true }]],
  onoff: ['On/Off Business', 'Il faut leur forfait Advanced ou Max, et un accès propriétaire ou administrateur.', [{ nom: 'numero', titre: 'Votre numéro On/Off', type: 'tel', requis: true }]],
  autre: ['Autre application', 'RingCentral, Dialpad, Nextiva et bien d’autres passent par Zapier ou Make, un service qui relie deux applications.', [{ nom: 'numero', titre: 'Votre numéro (facultatif)', type: 'tel' }, { nom: 'envoi', titre: 'Adresse Zapier ou Make qui envoie vos textos (facultatif)', type: 'url', exemple: 'https://hooks.zapier.com/…' }]]
};
const apresLigne = async (r) => { dire(r.numero ? `Votre ligne ${r.numero} est branchée.` : 'Votre ligne est branchée.'); await lireServices(outils.zone); };
function brancherLigne() {
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete('Quelle application utilisez-vous ?')}<p>Votre numéro reste le même et reste à vous.</p>${Object.entries(GUIDES).map(([k, [nom]]) => `<button type="button" class="doc-lien rangee" data-chez="${k}"><span><b>${nom}</b></span></button>`).join('')}<p>Un cellulaire ordinaire (Bell, Vidéotron, Telus…) ne se branche pas, et c’est correct : écrivez à vos clients de votre téléphone, comme d’habitude.</p></div>`);
  f.addEventListener('click', (ev) => { const x = ev.target.closest('[data-chez]'); if (x) { f.close(); demanderCles(x.dataset.chez); } });
}
function demanderCles(par) {
  const [nom, aide, champs] = GUIDES[par], direct = ['twilio', 'justcall'].includes(par);
  formulaire({ titre: nom, aide, bouton: direct ? 'Trouver mes numéros' : 'Continuer', champs, envoyer: async (v) => {
    const r = await appeler({ action: direct ? 'ligne_numeros' : 'ligne_relier', par, ...v });
    if (!r.ok) { dire(r.erreur, 'error'); return false; }
    if (direct) setTimeout(() => choisirNumero(par, v, r.numeros)); else { await apresLigne(r); montrerAdresse(par, r.url); }
  } });
}
function choisirNumero(par, cles, numeros) {
  formulaire({ titre: 'Quel numéro brancher ?', bouton: 'Brancher ce numéro', champs: [{ type: 'liste', nom: 'id', titre: 'Numéro', options: numeros.map((n) => [n.id, `${n.numero}${n.nom ? ` · ${n.nom}` : ''}`]) },
    par === 'twilio' && numeros.some((n) => n.appels) && { nom: 'vers', titre: 'Téléphone qui sonne quand un client appelle ce numéro (facultatif)', type: 'tel', exemple: 'Votre cellulaire' }],
  envoyer: async (v) => {
    const n = numeros.find((y) => y.id === v.id);
    if (n.occupe && !(await confirmer('Ce numéro sert déjà à un autre outil', 'Les textos reçus iront dans le CRM à la place. Si vous débranchez la ligne plus tard, tout redevient comme avant.', 'Continuer'))) return false;
    const r = await appeler({ action: 'ligne_relier', par, ...cles, ...v });
    if (!r.ok) { dire(r.erreur, 'error'); return false; }
    await apresLigne(r);
    if (v.vers && !r.appels) setTimeout(() => dire('Ce numéro a déjà ses propres réglages d’appel : on n’y a pas touché.'), 4200);
  } });
}
function montrerAdresse(par, url) {
  const etapes = par === 'interac' ? ['Dans Zum Rails, retournez dans « Settings », puis « Webhook & API Settings ».', 'Collez l’adresse dans « Webhook URL » et choisissez les avis de transactions (Transaction).', 'Enregistrez. Sans cette étape, le dépôt s’inscrit quand même, mais quelques minutes plus tard, pendant que le CRM est ouvert.'] : par === 'onoff' ? ['Dans la console On/Off Business, ouvrez « Integrations & API ».', 'Ouvrez « Onoff Call Webhook » et collez l’adresse.', 'Faites la même chose dans « Onoff SMS Webhook ».'] : ['Dans Zapier ou Make, choisissez votre application, puis l’événement « appel manqué » ou « texto reçu ».', 'Ajoutez l’action « Webhooks » (méthode POST) et collez l’adresse.', 'Envoyez ces champs : telephone, nom, texte. Sans « texte », le CRM comprend que c’est un appel manqué.'];
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete('Dernière étape')}<p>Copiez l’adresse maintenant : elle ne sera plus affichée. Gardez-la secrète.</p><label>Votre adresse<input readonly value="${e(url)}"></label><button type="button" class="ui-btn ui-btn-primary" data-copie>Copier</button><ol class="etapes-simples">${etapes.map((x) => `<li>${x}</li>`).join('')}</ol></div>`);
  f.querySelector('[data-copie]').onclick = () => navigator.clipboard.writeText(url).then(() => dire('Adresse copiée.'), () => dire('La copie est bloquée. Sélectionnez l’adresse et copiez-la.', 'error'));
}
export async function lireServices(zone) {
  try { const r = await appeler({ action: 'branchements' }); if (!r.ok) throw new Error(r.erreur); etat = S.branchements = r; } catch (x) { console.warn(x); if (!etat) { const p = zone.querySelector('#branchements .aide'); if (p) p.textContent = 'L’état de ces services ne peut pas être lu en ce moment.'; } return; }
  redessiner(zone);
}
const redessiner = (zone) => { const x = zone.querySelector('#branchements > div'); if (x && !x.contains(document.activeElement)) x.innerHTML = contenu(); };
const partir = (u) => (window.ouvrirPaiement || ((x) => location.assign(x)))(u);

export async function finirMeta(code, jeton) {
  const r = await appeler({ action: 'meta_finir', code, etat: jeton });
  if (!r.ok) return dire(r.erreur, 'error');
  if (r.page) return dire(`Page « ${r.page} » branchée.`);
  formulaire({ titre: 'Quelle page brancher ?', bouton: 'Brancher', champs: [{ type: 'liste', nom: 'page', titre: 'Page Facebook', options: r.pages.map((p) => [p.id, p.nom]) }], envoyer: async (v) => { const x = await appeler({ action: 'meta_page', page: v.page }); if (!x.ok) { dire(x.erreur, 'error'); return false; } dire(`Page « ${x.page} » branchée.`); } });
}
const GESTES = {
  ligne: async () => { brancherLigne(); return null; },
  'ligne-retirer': async () => ((await confirmer('Débrancher votre ligne ?', 'Votre numéro continue de fonctionner. Les textos reçus et les appels manqués n’arriveront plus dans le CRM.', 'Débrancher')) ? appeler({ action: 'ligne_retirer' }) : null),
  ...GESTES_QB,
  interac: async () => { brancherInterac(); return null; },
  'interac-retirer': async () => ((await confirmer('Débrancher Zum Rails ?', 'Les prochaines demandes de dépôt se feront par un message envoyé de votre téléphone.', 'Débrancher')) ? appeler({ action: 'interac_retirer' }) : null),
  stripe: async () => { const r = await appeler({ action: 'stripe_relier' }); if (r.ok) partir(r.url); return r; }, meta: async () => { const r = await appeler({ action: 'meta_relier' }); if (r.ok) partir(r.url); return r; },
  'meta-retirer': async () => ((await confirmer('Débrancher votre page ?', 'Les prochains formulaires Facebook n’arriveront plus dans le CRM.', 'Débrancher')) ? appeler({ action: 'meta_retirer' }) : null),
  forfait: async () => { changerForfait(); return null; },
  abonner: async (zone) => { const r = await appeler({ action: 'abonner', forfait: zone.querySelector('[name=forfait]:checked')?.value }); if (r.ok) partir(r.url); return r; }, gerer: async () => { const r = await appeler({ action: 'abonnement' }); if (r.ok) partir(r.url); return r; },
  lead: async () => {
    if (etat.lead.existe && !(await confirmer('Remplacer votre adresse ?', 'L’adresse actuelle cessera de fonctionner tout de suite.', 'Remplacer'))) return null;
    const r = await appeler({ action: 'lead_cle' });
    if (r.ok) { const f = fenetre(`<div class="kx-pipe-fiche">${enTete('Votre adresse pour recevoir des clients')}<p>Copiez-la maintenant : elle ne sera plus affichée. Gardez-la secrète.</p><label>Adresse (méthode POST)<input readonly value="${e(r.url)}"></label><p>Champs reconnus : nom, telephone, courriel, adresse, details, source.</p><button type="button" class="ui-btn ui-btn-primary" data-copie>Copier</button></div>`); f.querySelector('[data-copie]').onclick = () => navigator.clipboard.writeText(r.url).then(() => dire('Adresse copiée.'), () => dire('La copie est bloquée. Sélectionnez l’adresse et copiez-la.', 'error')); }
    return r;
  }
};
export function demarrerServices(fournis, zone) {
  outils = { ...fournis, zone };
  zone.addEventListener('click', async (ev) => {
    const g = ev.target.closest('[data-geste]'), refus = ev.target.closest('[data-facture-refus]');
    if (refus) return outils.ouvrir('facture', refus.dataset.factureRefus);
    if (!g || !GESTES[g.dataset.geste]) return;
    g.disabled = true;
    await essayer(async () => { const r = await GESTES[g.dataset.geste](zone); if (r && !r.ok) dire(r.erreur, 'error'); }, 'Ce service ne répond pas. Réessayez dans un instant.');
    g.disabled = false;
    await lireServices(zone);
  });
  // En phase de capture : ce formulaire n'est pas un de ceux de la page
  zone.addEventListener('submit', async (ev) => {
    if (!('textos' in ev.target.dataset) && !('interac' in ev.target.dataset)) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if ('interac' in ev.target.dataset) { const adresse = ev.target.elements.interac_courriel.value.trim(); if (await essayer(() => garderReglages({ interac_courriel: adresse }))) dire('Réglages enregistrés.'); return; }
    const d = new FormData(ev.target), t = {};
    for (const k of ['manque', 'demande']) { t[k] = d.has(k); t[`${k}_texte`] = d.get(`${k}_texte`).trim(); }
    if (['manque', 'demande'].some((k) => t[k] && !/ARR[EÊ]T/i.test(t[`${k}_texte`]))) return dire('Gardez « ARRET » dans chaque texte envoyé.', 'error');
    if (await essayer(() => garderReglages({ textos: t }))) dire('Réglages enregistrés.');
  }, true);
}
