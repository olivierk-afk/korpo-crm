// Réglages : l’abonnement au CRM, et les options facultatives (Interac, carte, textos, QuickBooks, Facebook, autre outil).
import { e, dire, essayer, formulaire, confirmer, fenetre, enTete } from './outils.js';
import { S, estVendeur, garderConsignes, garderReglages, avecProduction, demandeDepot } from './donnees.js';
import { dateCourte, ymd } from './calcul.js';
import { GESTES_QB, blocReglages } from './quickbooks.js';
import { FORFAITS, forfaitDe, forfaitPour, prixDe } from './forfaits.js';

let outils = {}, etat = null;
const appeler = (corps) => outils.base.appelClient({ compagnie: S.compagnie.id, ...corps });
const patron = () => S.profil.role === 'proprietaire';
const b = (geste, texte, plein, tous) => `<button type="button" class="ui-btn ${plein ? 'ui-btn-primary' : 'ui-btn-outline'}" data-geste="${geste}"${tous || patron() ? '' : ' disabled'}>${texte}</button>`;
const bloc = (titre, mot, corps) => `<div class="branchement"><h3>${titre}<small>${mot}</small></h3>${corps}</div>`;
// Une option se présente par ce qu'elle fait ; les détails s'ouvrent au toucher et restent ouverts
const ouvertes = new Set();
const option = (cle, titre, but, mot, corps, attention) => `<details class="option" data-option="${cle}"${ouvertes.has(cle) || attention ? ' open' : ''}><summary><span><b>${titre}</b><small>${but}</small></span><i${mot ? ` class="${attention ? 'a-faire' : 'oui'}"` : ''}>${mot || 'Facultatif'}</i></summary><div class="option-corps">${corps}</div></details>`;
// Les cartes sont rangées en groupes fermés ; le titre dit quand une carte reste à terminer
const groupe = (cle, titre, cartes) => {
  const corps = cartes.filter(Boolean).join(''), actifs = (corps.match(/<i class="oui"/g) || []).length;
  const reste = corps.includes('<i class="a-faire"');
  return corps && `<details class="option groupe" data-option="g-${cle}"${ouvertes.has(`g-${cle}`) ? ' open' : ''}><summary><span><b>${titre}</b></span><i${reste ? ' class="a-faire"' : actifs ? ' class="oui"' : ''}>${reste ? 'À terminer' : actifs ? `${actifs} en marche` : ''}</i></summary><div class="option-corps">${corps}</div></details>`;
};
// Les messages des réseaux : on dit où c'en est, même quand le branchement n'est pas encore possible
const carteMessages = (cle, titre, meta, b) => {
  const pret = cle !== 'whatsapp' && meta.offert && meta.messages, mot = cle === 'whatsapp' ? 'À venir' : !pret ? 'En attente de Meta' : meta.page ? e(meta.page) : 'Facultatif';
  const corps = cle === 'whatsapp' ? '<p class="aide">La connexion WhatsApp Business n’est pas encore construite. L’onglet WhatsApp de la boîte reste vide d’ici là.</p>' : !pret ? '<p class="aide">La connexion est construite, mais Meta doit d’abord approuver le CRM. Vous n’avez rien à faire : le bouton de branchement apparaîtra ici.</p>' : `<p class="aide">Les messages arrivent dans « Messages » et vous y répondez.</p><div class="kx-pipe-avenir">${b('meta', meta.page ? 'Rebrancher ma page' : 'Brancher ma page Facebook')}</div>`;
  return option(`msg-${cle}`, titre, 'Dans la boîte « Messages » du CRM.', mot, corps);
};
const ABONNEMENTS = { offert: 'Inclus', essai: 'Essai gratuit', actif: 'Actif', retard: 'Paiement en retard', fini: 'Terminé' };

const attendre = '<p class="aide">Lecture…</p>';
export const servicesHtml = () => `<section class="ui-card champs" id="branchements"><h2 class="ui-title">Options</h2><p class="aide">Rien n’est obligatoire ici : le CRM fonctionne déjà. Touchez une option quand vous en avez besoin.</p><div>${etat ? contenu() : attendre}</div></section>`;
const SOURCES_WEB = [['', 'Site web'], ['meta', 'Publicité Meta'], ['google', 'Publicité Google'], ['reference', 'Référence'], ['porte', 'Porte-à-porte']];
const adresseWeb = (plus) => `${new URL('demande.html', location.href).href.split(/[?#]/)[0]}?c=${S.compagnie.id}${plus}`;
export const formulaireWeb = () => `<section class="ui-card champs" id="formulaire-web"><h2 class="ui-title">Formulaire de demande</h2><p class="aide">Chaque demande arrive dans la page « Clients », avec une alerte. Utilisez un lien par source : vos statistiques diront ce qui rapporte.</p>
    <label>D’où vient le client<select>${SOURCES_WEB.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label><label>Lien à partager<input readonly value="${e(adresseWeb(''))}"></label>
    <div class="kx-pipe-avenir"><button type="button" class="ui-btn ui-btn-primary" data-copier="lien">Copier le lien</button><button type="button" class="ui-btn ui-btn-outline" data-copier="code">Copier le code pour mon site</button><a class="ui-btn ui-btn-ghost" href="${e(adresseWeb(''))}" target="_blank" rel="noopener">Voir le formulaire</a></div></section>`;

export const abonnementCarte = () => `<section class="ui-card champs" id="abonnement-crm"><div>${etat ? abonnementHtml(etat.abonnement) + detailsHtml(etat.abonnement) : attendre}</div></section>`;
// Ce qu'on paie et ce qu'on reçoit : seulement ce qui est vrai pour ce compte
const INCLUS = [['Clients', 'Vos demandes et vos suivis au même endroit.'], ['Soumissions', 'Le client lit et signe en ligne.'], ['Chantiers', 'Calendrier, carte et heures des équipes.'], ['Argent', 'Factures, paiements reçus et rentabilité.'], ['Le chantier gratuit', 'Accès illimités pour les employés sur le terrain.']];
function detailsHtml(a) {
  const f = forfaitDe(a.forfait);
  return `<h3>Ce qui est inclus</h3><ul class="inclus">${INCLUS.map(([n, x]) => `<li><b>${n}</b><span>${x}</span></li>`).join('')}</ul>
    <h3>Les forfaits</h3><p class="aide">Toutes les fonctions sont dans chaque forfait. Seuls les accès bureau et vendeur comptent : vous en avez ${equipe(a.taille)}. Les employés de chantier sont gratuits et illimités.</p>
    <div class="table-tour"><table class="ui-table"><thead><tr><th>Forfait</th><th>Par mois</th><th>Par année</th></tr></thead><tbody>${FORFAITS.map((y) => `<tr><td><b>${y.nom}</b>${y === f && ['actif', 'retard'].includes(a.etat) ? ' <small class="sous">Le vôtre</small>' : ''}</td><td>${argentRond(prixDe(y, 'mois', a.partenaire))}</td><td>${argentRond(prixDe(y, 'an', a.partenaire))}</td></tr>`).join('')}</tbody></table></div>
    <p class="aide">Prix avant taxes. Par année, vous payez 11 mois sur 12. Si les prix changent, vous gardez celui que vous avez accepté.</p>
    ${a.gerable ? '<p class="aide">Pour voir vos reçus, changer de carte ou annuler, ouvrez la gestion de l’abonnement avec le bouton ci-dessus. Vos données restent à vous.</p>' : ''}`;
}
function contenu() {
  const { stripe, textos, meta, lead, quickbooks, virements, gmail, courriels } = etat, prod = avecProduction(), bientot = [];
  const siOffert = (offert, nom, html) => { if (offert) return html(); bientot.push(nom); return ''; };
  const courrier = [
    siOffert(gmail?.offert, 'l’envoi avec votre Gmail', () => gmailHtml(gmail?.fournisseur === 'outlook' ? { offert: true, adresse: '', actif: false } : gmail)),
    gmail?.outlook && outlookHtml(gmail),
    courriels && transfertHtml(courriels, etat.transfert_tout),
  ], argent = [
    prod && (demandeDepot() || virements?.offert) && interacHtml(virements),
    prod && siOffert(stripe.offert, 'le paiement des factures par carte', () => option('carte', 'Être payé par carte', 'Un bouton « Payer par carte » apparaît sur vos factures.', stripe.etat === 'actif' ? 'Activé' : stripe.etat === 'incomplet' ? 'À terminer' : '', stripe.etat === 'actif' ? '<p class="aide">L’argent va directement dans votre compte Stripe, et le paiement s’inscrit tout seul dans le CRM. Un remboursement fait dans Stripe se corrige à la main dans la facture.</p>' : `<p class="aide">Le paiement passe par Stripe, une entreprise spécialisée. L’argent va dans votre propre compte. Stripe retient ses frais sur chaque paiement : consultez-les avant d’activer.</p><div class="kx-pipe-avenir">${b('stripe', stripe.etat === 'incomplet' ? 'Continuer avec Stripe' : 'Activer avec Stripe', true)}</div>`, stripe.etat === 'incomplet')),
    prod && !quickbooks.offert && siOffert(false, 'l’envoi à QuickBooks (en attendant, téléchargez vos factures pour votre comptable)'),
    prod && quickbooks.offert && (() => option('quickbooks', 'Envoyer mes factures à QuickBooks', 'Pour ne pas les taper deux fois.', quickbooks.probleme ? 'À vérifier' : e(quickbooks.entreprise || ''), blocReglages(b), Boolean(quickbooks.probleme)))(),
  ], clients = [
    ligneHtml(textos),
    siOffert(meta.offert, 'les demandes de vos publicités Facebook et Instagram', () => option('facebook', 'Recevoir mes clients de Facebook et Instagram', 'Pour ceux qui font de la publicité avec un formulaire.', e(meta.page || ''), meta.page ? `<p class="aide">Chaque formulaire rempli arrive dans vos clients.</p><div class="kx-pipe-avenir">${b('meta', 'Changer de page')}${b('meta-retirer', 'Débrancher')}</div>` : `<p class="aide">Choisissez votre page Facebook : les formulaires remplis arrivent dans vos clients en quelques secondes.</p><div class="kx-pipe-avenir">${b('meta', 'Choisir ma page Facebook', true)}</div>`)),
    ...(prod ? [['messenger', 'Répondre à mes messages Facebook (Messenger)'], ['instagram', 'Répondre à mes messages Instagram'], ['whatsapp', 'Répondre à mes messages WhatsApp']].map(([cle, titre]) => carteMessages(cle, titre, meta, b)) : []),
    option('autre', 'Recevoir des clients d’un autre outil', 'Pour la personne qui s’occupe de votre site web ou de votre publicité.', lead.existe ? 'Activé' : '', `<p class="aide">Donnez-lui cette adresse secrète : elle ajoute un client dans le CRM à partir de Zapier, de Make ou de votre site. ${lead.existe ? 'Une nouvelle adresse remplace l’ancienne, qui cesse de fonctionner.' : 'Si ces noms ne vous disent rien, vous n’en avez pas besoin.'}</p><div class="kx-pipe-avenir">${b('lead', lead.existe ? 'Créer une nouvelle adresse' : 'Créer mon adresse')}</div>`)
  ];
  const liste = groupe('courriels', 'Mes courriels', courrier) + groupe('clients', 'Mes clients et mes messages', clients) + groupe('argent', 'Paiements et comptabilité', argent);
  return `${liste}${bientot.length ? `<p class="aide bientot"><b>Bientôt :</b> ${bientot.join(', ').replace(/, ([^,]*)$/, ' et $1')}.</p>` : ''}`;
}
// ---------- L'abonnement au CRM ----------
const equipe = (n) => `${n} utilisateur${n > 1 ? 's' : ''}`, joursAvant = (jour) => Math.round((new Date(`${jour}T12:00:00`) - new Date().setHours(12, 0, 0, 0)) / 864e5);
const GRANDE = `<p class="aide">Pour plus de ${FORFAITS.at(-1).max} utilisateurs, le prix se fait sur demande. <a href="decouvrir.html#contact">Écrivez-nous</a>.</p>`;
const argentRond = (n) => `${n.toLocaleString('fr-CA')} $`;
function abonnementHtml(a) {
  const f = forfaitDe(a.forfait), juste = forfaitPour(a.taille), attente = a.etat === 'essai' && a.fin && joursAvant(a.fin) >= 2, essai = a.essai ? '<p class="aide">Mode essai de Stripe : aucune vraie carte n’est facturée.</p>' : '';
  const mot = `${ABONNEMENTS[a.etat]}${a.etat === 'essai' && a.fin ? ` jusqu’au ${dateCourte(a.fin)}` : ['actif', 'retard'].includes(a.etat) && f ? ` · ${f.nom}` : ''}`;
  if (a.etat === 'offert') return bloc('Votre abonnement au CRM', mot, '<p class="aide">Votre accès est inclus.</p>');
  if (!a.offert) return bloc('Votre abonnement au CRM', mot, ['essai', 'fini'].includes(a.etat) ? '<p class="aide">L’abonnement en ligne ouvrira bientôt. Vos données restent à vous.</p>' : '');
  if (['essai', 'fini'].includes(a.etat)) return bloc('Votre abonnement au CRM', mot, !juste ? GRANDE : `<p class="aide">Toutes les fonctions sont dans chaque forfait. Vous avez ${equipe(a.taille)} au bureau et aux ventes ; le chantier est gratuit.</p>${a.partenaire ? '<p class="aide"><b>Tarif partenaire :</b> 99 $ par mois pour 1 à 3 utilisateurs, tant que l’entente est en cours.</p>' : ''}
    <div class="choix-forfait"><fieldset class="forfaits rythme"><legend class="cache">Paiement</legend><label><input type="radio" name="rythme" value="mois" checked><span><b>Par mois</b><small>Sans engagement</small></span></label><label><input type="radio" name="rythme" value="an"><span><b>Par année</b><small>11 mois payés pour 12, en un seul paiement</small></span></label></fieldset>
    <fieldset class="forfaits"><legend class="cache">Forfait</legend>${FORFAITS.map((y) => `<label><input type="radio" name="forfait" value="${y.cle}"${y === juste ? ' checked' : ''}${a.taille > y.max ? ' disabled' : ''}><span><b>${y.nom}</b><span class="au-mois"><strong>${argentRond(prixDe(y, 'mois', a.partenaire))}</strong><small>par mois, plus taxes</small></span><span class="a-lan"><strong>${argentRond(prixDe(y, 'an', a.partenaire))}</strong><small>par année, plus taxes</small></span></span></label>`).join('')}</fieldset>
    <p class="aide au-mois">${attente ? 'Votre essai continue : la carte n’est pas facturée avant la fin.' : 'Le premier mois est facturé à l’inscription.'} Sans engagement : vous arrêtez quand vous voulez, et vos données restent à vous.</p><p class="aide a-lan">${attente ? 'Votre essai continue : la carte n’est pas facturée avant la fin.' : 'L’année est facturée à l’inscription.'} Le paiement se renouvelle chaque année. Si vous arrêtez avant la fin, vous gardez votre accès jusqu’au bout de l’année payée, sans remboursement.</p></div>${essai}<div class="kx-pipe-avenir">${b('abonner', 'M’abonner', true)}</div>`);
  const trop = a.etat === 'actif' && f && a.taille > f.max;
  return bloc('Votre abonnement au CRM', mot, `${trop ? `<p class="aide mal">Vous avez ${equipe(a.taille)}, plus que votre forfait. Tout continue de fonctionner, mais vous ne pouvez plus ajouter d’accès bureau ou vendeur sans changer de forfait.</p>${juste ? '' : GRANDE}` : ''}${a.etat === 'retard' ? '<p class="aide mal">Le dernier paiement n’a pas passé. Mettez votre carte à jour pour garder votre accès.</p>' : ''}${essai}${a.gerable ? `<div class="kx-pipe-avenir">${a.etat === 'actif' && juste ? b('forfait', 'Changer de forfait', trop) : ''}${b('gerer', 'Gérer ma carte et mes factures', a.etat === 'retard')}</div>` : ''}`);
}
// La confirmation montre côte à côte ce qu'on paie et ce qu'on paiera, la carte et le moment de la facture
function changerForfait({ rythme, prix, carte, prochaine }) {
  const a = etat.abonnement, juste = forfaitPour(a.taille), possibles = FORFAITS.filter((f) => a.taille <= f.max), actuel = forfaitDe(a.forfait), par = rythme === 'an' ? 'année' : 'mois';
  const paye = prix ?? (actuel ? prixDe(actuel, rythme, a.partenaire) : null), le = prochaine ? new Date(`${prochaine}T12:00:00`).toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const moment = rythme === 'an' ? 'La différence pour le reste de l’année est facturée tout de suite, ou gardée en crédit.' : `La différence pour le reste du mois s’ajoute à votre prochaine facture${le ? ` du ${le}` : ''}, ou s’en déduit.`;
  const colonne = (titre, f, montant, classe) => `<div class="${classe}"><small>${titre}</small><b>${f ? e(f.nom) : '—'}</b><strong>${montant === null ? '—' : argentRond(montant)}</strong><small>par ${par}, plus taxes</small></div>`;
  const comparer = (cle) => { const f = forfaitDe(cle); return colonne('Maintenant', actuel, paye, '') + (f && f.cle !== a.forfait ? colonne('Nouveau', f, prixDe(f, rythme, a.partenaire), 'nouveau') : '<div class="nouveau"><small>Choisissez un autre forfait ci-dessous.</small></div>'); };
  const depart = a.taille > (actuel?.max || 0) ? juste.cle : a.forfait;
  formulaire({ titre: 'Changer de forfait', bouton: 'Confirmer ce forfait', champs: [{ html: `<div class="compare-forfait">${comparer(depart)}</div>` }, { type: 'liste', nom: 'forfait', titre: 'Nouveau forfait', valeur: depart, options: possibles.map((f) => [f.cle, `${f.nom} : ${argentRond(prixDe(f, rythme, a.partenaire))} par ${par}, plus taxes`]) }, { html: `<p class="aide">${carte ? `Carte utilisée : <b>${e(carte.marque.toUpperCase())} •••• ${e(carte.fin)}</b>. ` : 'La carte déjà enregistrée sera utilisée. '}Rien à retaper. Pour en changer : « Gérer ma carte et mes factures ».</p><p class="aide">Le nouveau prix commence aujourd’hui. ${moment}</p>` }],
    pret: (f) => f.addEventListener('change', () => { f.querySelector('.compare-forfait').innerHTML = comparer(f.elements.forfait.value); }),
    envoyer: async (v) => {
      if (v.forfait === a.forfait) { dire('C’est déjà votre forfait.'); return true; }
      const r = await appeler({ action: 'forfait_changer', forfait: v.forfait });
      if (!r.ok) { dire(r.erreur, 'error'); return false; }
      dire(`Votre forfait est maintenant : ${forfaitDe(r.forfait).nom}.`); await lireServices(outils.zone);
    } });
}
// ---------- Les courriels des clients, transférés de leur boîte ----------
const etapes = (nom, l) => `<h4>${nom}</h4><ol class="etapes-simples">${l.map((t) => `<li>${t}</li>`).join('')}</ol>`;
function transfertHtml(adresse, tout) {
  return option('transfert', 'Recevoir les courriels de mes clients', 'Même quand ils vous écrivent directement.', '', `<p class="aide">À faire une seule fois, idéalement sur un ordinateur. Le CRM garde les courriels des personnes qui ont une fiche client.</p>${caseTout('transfert', tout)}<label>Votre adresse de transfert<input readonly value="${e(adresse)}" data-transfert></label>
    ${etapes('Hotmail ou Outlook', ['Ouvrez Outlook sur le web, la roue dentée, « Courrier », puis « Transfert ».', 'Activez le transfert et collez l’adresse ci-dessus.', 'Cochez « Conserver une copie des messages transférés », puis enregistrez.'])}
    ${etapes('Gmail', ['La roue dentée, « Voir tous les paramètres », puis « Transfert et POP/IMAP ».', '« Ajouter une adresse de transfert » : collez l’adresse ci-dessus.', 'Google envoie un courriel de confirmation : ouvrez-le dans « Courriels » du CRM et suivez-le.', 'Revenez dans Gmail, choisissez « Transférer une copie » et gardez l’original, puis enregistrez.'])}`);
}

// ---------- Mon Gmail : chacun relie le sien ----------
function gmailHtml(g) {
  const perdu = g.adresse && !g.actif;
  return option('gmail', 'Envoyer avec mon Gmail', 'Vos clients reçoivent vos courriels de votre vraie adresse.', g.actif ? e(g.adresse) : perdu ? 'À reconnecter' : '', g.actif ? `<p class="aide">Vos soumissions, vos factures et vos courriels partent de <b>${e(g.adresse)}</b>. Vous les retrouvez dans les messages envoyés de votre Gmail, et les réponses arrivent dans votre boîte.</p><div class="kx-pipe-avenir">${b('gmail', 'Changer d’adresse', false, true)}${b('gmail-retirer', 'Déconnecter', false, true)}</div>`
    : `<p class="aide">${perdu ? `Google a coupé la connexion avec <b>${e(g.adresse)}</b>, par exemple après un changement de mot de passe. En attendant, vos courriels partent de l’adresse du CRM.` : 'Choisissez votre compte Google, puis acceptez. Le CRM peut <b>envoyer</b> des courriels pour vous ; il ne peut pas lire votre boîte. Chaque personne du bureau connecte la sienne.'}</p><div class="kx-pipe-avenir">${b('gmail', perdu ? 'Reconnecter mon Gmail' : 'Connecter mon Gmail', true, true)}${perdu ? b('gmail-retirer', 'Ne plus utiliser Gmail', false, true) : ''}</div>`, Boolean(perdu));
}
export async function finirGmail(code, jeton) {
  const r = await appeler({ action: 'gmail_finir', code: code || '', etat: jeton });
  if (!r.ok) return dire(r.erreur, 'error');
  S.branchements = { ...S.branchements, gmail: { offert: true, adresse: r.adresse, actif: true } };
  if (etat) await lireServices(outils.zone);
  dire(`Vos courriels partent maintenant de ${r.adresse}.`);
}
export async function finirOutlook(code, jeton) {
  const r = await appeler({ action: 'outlook_finir', code: code || '', etat: jeton });
  if (!r.ok) return dire(r.erreur, 'error');
  S.branchements = { ...S.branchements, gmail: { ...S.branchements?.gmail, outlook: true, fournisseur: 'outlook', adresse: r.adresse, actif: true } };
  if (etat) await lireServices(outils.zone);
  dire(`Outlook est branché : ${r.adresse}.`);
}
// ---------- Virements Interac ----------
function interacHtml(v) {
  const courriel = S.reglages.interac_courriel || '';
  const adresse = patron() ? `<form data-interac class="champs"><label>Courriel où vous recevez vos virements<input type="email" name="interac_courriel" maxlength="160" placeholder="paiements@votre-entreprise.ca" value="${e(courriel)}"><small>Vous seul pouvez le changer. Un courriel vous avertit à chaque changement.</small></label><button type="submit" class="ui-btn ui-btn-outline">Enregistrer</button></form>` : `<p class="aide">${courriel ? `Vos clients envoient leurs virements à <b>${e(courriel)}</b>.` : 'Le courriel qui reçoit vos virements n’est pas encore inscrit.'} Seul le propriétaire peut le changer.</p>`;
  const auto = !v?.offert ? '' : v.actif ? `<p class="aide">${v.dernier ? `Ça fonctionne. Dernier avis reçu : ${dateCourte(ymd(new Date(v.dernier)))}` : 'Presque prêt : le CRM attend votre premier avis de virement.'}</p>${v.code ? `<div class="code-gmail"><p>Gmail demande un code de confirmation${v.code_pour ? ` pour <b>${e(v.code_pour)}</b>` : ''}. Le voici :</p><strong>${e(v.code)}</strong><p class="aide">Entrez-le dans Gmail seulement si c’est vous qui faites ce réglage.</p></div>` : ''}<div class="kx-pipe-avenir">${b('virements-guide', 'Voir les étapes', !v.dernier)}${b('virements-retirer', 'Désactiver')}</div>`
    : `<p class="aide">Le CRM peut <b>repérer vos virements</b> : votre client paie quand il veut, le CRM propose le bon dossier et vous confirmez. Le CRM lit seulement l’avis qu’Interac vous envoie. Il ne voit pas votre compte bancaire.</p><div class="kx-pipe-avenir">${b('virements', 'Inscrire mes virements tout seuls', true)}</div>`;
  const manque = demandeDepot() && !courriel;
  return option('interac', 'Être payé par virement Interac', 'Le courriel où vos clients envoient leur argent.', v?.actif ? (v.dernier ? 'Automatique' : 'À terminer') : manque ? 'À remplir' : courriel ? 'Prêt' : '', `${adresse}${auto}`, manque || Boolean(v?.actif && !v.dernier));
}
const COURRIELS = {
  gmail: ['Gmail', ['Sur un ordinateur, ouvrez Gmail, la roue dentée, puis « Voir tous les paramètres ».', 'Ouvrez « Transfert et POP/IMAP », puis « Ajouter une adresse de transfert ». Collez l’adresse du CRM.', 'Gmail envoie un code au CRM. Attendez une minute, revenez dans ces réglages : le code s’affiche. Entrez-le dans Gmail.', 'Laissez « Désactiver le transfert » coché : on ne transfère pas tous vos courriels.', 'Ouvrez « Filtres et adresses bloquées », puis « Créer un filtre ». Dans « De », écrivez notify@payments.interac.ca.', 'Cliquez sur « Créer un filtre », cochez « Transférer à », choisissez l’adresse du CRM et enregistrez.']],
  outlook: ['Outlook ou Microsoft 365', ['Sur un ordinateur, ouvrez Outlook sur le web, la roue dentée, « Courrier », puis « Règles ».', 'Ajoutez une règle. Condition : « De », avec notify@payments.interac.ca.', 'Action : choisissez « Rediriger vers », et non « Transférer à ». Collez l’adresse du CRM.', 'Enregistrez la règle. Si Microsoft la bloque, demandez à la personne qui gère vos courriels de permettre la redirection.']],
  autre: ['Autre courriel', ['Dans les réglages de votre boîte courriel, cherchez « Règles » ou « Filtres ».', 'Pour les courriels de notify@payments.interac.ca, choisissez « Rediriger » vers l’adresse du CRM.', 'Si vous ne trouvez pas, envoyez ces étapes à la personne qui gère vos courriels.']]
};
function guideVirements(adresse) {
  const liste = (k) => COURRIELS[k][1].map((x) => `<li>${x}</li>`).join('');
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete('Repérer vos virements')}<p>À faire une seule fois, idéalement sur un ordinateur.</p><h4>1. Dans votre banque</h4><p>Activez le <b>dépôt automatique</b> des virements Interac pour ${e(S.reglages.interac_courriel)}.</p><h4>2. Dans votre courriel</h4><p>Seuls les avis d’Interac sont envoyés à cette adresse du CRM :</p><label>Adresse du CRM<input readonly value="${e(adresse)}"></label><button type="button" class="ui-btn ui-btn-primary" data-copie>Copier l’adresse</button>
    <div class="choix-courriel">${Object.entries(COURRIELS).map(([k, [nom]], i) => `<button type="button" data-courriel="${k}" aria-pressed="${!i}">${nom}</button>`).join('')}</div><ol class="etapes-simples">${liste('gmail')}</ol><h4>3. Vérifiez</h4><p>Au prochain virement, le paiement apparaît dans « Factures ». S’il manque une information, le CRM vous demande de confirmer.</p></div>`);
  f.addEventListener('click', (ev) => {
    const c = ev.target.closest('[data-courriel]');
    if (c) { f.querySelectorAll('[data-courriel]').forEach((y) => y.setAttribute('aria-pressed', y === c)); f.querySelector('ol').innerHTML = liste(c.dataset.courriel); }
    if (ev.target.closest('[data-copie]')) navigator.clipboard.writeText(adresse).then(() => dire('Adresse copiée.'), () => dire('La copie est bloquée. Sélectionnez l’adresse et copiez-la.', 'error'));
  });
}
// ---------- Ma ligne téléphonique : celle que l'entreprise a déjà ----------
function ligneHtml(t) {
  const branchee = Boolean(t.par);
  if (!branchee) return option('ligne', 'Écrire et recevoir mes textos dans le CRM', 'Pour ceux qui ont une ligne d’affaires.', '', `<p class="aide">Vous n’avez rien à brancher pour écrire à un client : le CRM ouvre le texto déjà rédigé sur votre téléphone, avec votre numéro.</p>${t.offert ? `<p class="aide">Vous avez une ligne d’affaires (JustCall, Twilio, On/Off ou autre) ? Branchez-la : les textos reçus et les appels manqués arriveront tout seuls dans la fiche du client.</p><div class="kx-pipe-avenir">${b('ligne', 'Brancher ma ligne')}</div>` : ''}`);
  return option('ligne', 'Écrire et recevoir mes textos dans le CRM', 'Votre ligne d’affaires est reliée.', `${e(t.chez)}${t.numero ? ` · ${e(t.numero)}` : ''}`, `<p class="aide">Les textos reçus${t.appels ? ' et les appels manqués' : ''} arrivent dans la fiche du client.${t.vers ? ` Les appels sonnent au ${e(t.vers)}.` : ''}${t.appels ? '' : ' Vos appels fonctionnent comme avant : le CRM ne voit pas ceux que vous manquez.'}${t.envoie ? '' : ' Pour écrire, le CRM ouvre le texto sur votre téléphone.'}</p>${t.envoie ? '<p class="aide">Les textos automatiques se cochent dans « Envois ».</p>' : ''}<div class="kx-pipe-avenir">${b('ligne', 'Changer de ligne')}${b('ligne-retirer', 'Débrancher')}</div>`);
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
  const etapes = par === 'onoff' ? ['Dans la console On/Off Business, ouvrez « Integrations & API ».', 'Ouvrez « Onoff Call Webhook » et collez l’adresse.', 'Faites la même chose dans « Onoff SMS Webhook ».'] : ['Dans Zapier ou Make, choisissez votre application, puis l’événement « appel manqué » ou « texto reçu ».', 'Ajoutez l’action « Webhooks » (méthode POST) et collez l’adresse.', 'Envoyez ces champs : telephone, nom, texte. Sans « texte », le CRM comprend que c’est un appel manqué.'];
  const f = fenetre(`<div class="kx-pipe-fiche">${enTete('Dernière étape')}<p>Copiez l’adresse maintenant : elle ne sera plus affichée. Gardez-la secrète.</p><label>Votre adresse<input readonly value="${e(url)}"></label><button type="button" class="ui-btn ui-btn-primary" data-copie>Copier</button><ol class="etapes-simples">${etapes.map((x) => `<li>${x}</li>`).join('')}</ol></div>`);
  f.querySelector('[data-copie]').onclick = () => navigator.clipboard.writeText(url).then(() => dire('Adresse copiée.'), () => dire('La copie est bloquée. Sélectionnez l’adresse et copiez-la.', 'error'));
}
export async function lireServices(zone) {
  try { const r = await appeler({ action: 'branchements' }); if (!r.ok) throw new Error(r.erreur); etat = S.branchements = r; } catch (x) { console.warn(x); if (!etat) { for (const p of zone.querySelectorAll('#branchements > div > .aide, #abonnement-crm .aide')) p.textContent = 'Ces réglages ne peuvent pas être lus en ce moment. Réessayez dans un instant.'; } return; }
  redessiner();
}
// « Pas encore actif » : seulement sur un envoi coché dont le compte n’est pas branché
export const marquer = () => etat && document.querySelectorAll('[data-besoin]').forEach((x) => { x.hidden = !x.closest('.ui-card').querySelector('[type=checkbox]').checked || Boolean(x.dataset.besoin === 'gmail' ? etat.gmail?.actif : etat.textos?.par); });
const redessiner = () => { marquer(); for (const [id, html] of [['#branchements', contenu], ['#abonnement-crm', () => abonnementHtml(etat.abonnement) + detailsHtml(etat.abonnement)]]) { const x = document.querySelector(`${id} > div`); if (x && (!x.contains(document.activeElement) || document.activeElement.matches('summary'))) x.innerHTML = html(); } };
const partir = (u) => (window.ouvrirPaiement || ((x) => location.assign(x)))(u);

export async function finirMeta(code, jeton) {
  const r = await appeler({ action: 'meta_finir', code, etat: jeton });
  if (!r.ok) return dire(r.erreur, 'error');
  if (r.page) return dire(`Page « ${r.page} » branchée.`);
  formulaire({ titre: 'Quelle page brancher ?', bouton: 'Brancher', champs: [{ type: 'liste', nom: 'page', titre: 'Page Facebook', options: r.pages.map((p) => [p.id, p.nom]) }], envoyer: async (v) => { const x = await appeler({ action: 'meta_page', page: v.page }); if (!x.ok) { dire(x.erreur, 'error'); return false; } dire(`Page « ${x.page} » branchée.`); } });
}
// ---------- Outlook et Hotmail : envoyer, et recevoir les courriels des clients ----------
// Les vendeurs ne voient que leurs clients : la case est pour le bureau
const caseTout = (voie, coche) => (estVendeur() ? '' : `<label class="case"><input type="checkbox" data-tout="${voie}"${coche ? ' checked' : ''}> Garder aussi les courriels des personnes sans fiche (boîte de l’entreprise, comme info@)</label>`);
function outlookHtml(g) {
  const mien = g.fournisseur === 'outlook' && g.adresse, actif = mien && g.actif, perdu = mien && !g.actif;
  return option('outlook', 'Mon Outlook ou Hotmail', 'Envoyez de votre adresse et recevez ici les courriels de vos clients.', actif ? e(g.adresse) : perdu ? 'À reconnecter' : '', actif
    ? `<p class="aide">Vos courriels partent de <b>${e(g.adresse)}</b>. Les nouveaux messages apparaissent dans « Courriels » en quelques minutes.</p>${caseTout('outlook', g.tout)}<div class="kx-pipe-avenir">${b('outlook', 'Changer d’adresse', false, true)}${b('gmail-retirer', 'Déconnecter', false, true)}</div>`
    : `<p class="aide">${perdu ? `Microsoft a coupé la connexion avec <b>${e(g.adresse)}</b>. ` : ''}Choisissez votre compte Microsoft, puis acceptez. Le CRM envoie pour vous et lit votre boîte de réception pour garder <b>seulement les courriels de vos clients</b>. Rien n’est modifié dans votre boîte.</p><div class="kx-pipe-avenir">${b('outlook', perdu ? 'Reconnecter' : 'Brancher', true, true)}${perdu ? b('gmail-retirer', 'Ne plus utiliser Outlook', false, true) : ''}</div>`, Boolean(perdu));
}
const GESTES = {
  ligne: async () => { brancherLigne(); return null; },
  'ligne-retirer': async () => ((await confirmer('Débrancher votre ligne ?', 'Votre numéro continue de fonctionner. Les textos reçus et les appels manqués n’arriveront plus dans le CRM.', 'Débrancher')) ? appeler({ action: 'ligne_retirer' }) : null),
  ...GESTES_QB,
  gmail: async () => { const r = await appeler({ action: 'gmail_relier' }); if (r.ok) partir(r.url); return r; },
  outlook: async () => { const r = await appeler({ action: 'outlook_relier' }); if (r.ok) partir(r.url); return r; },
  'gmail-retirer': async () => ((await confirmer('Déconnecter votre courriel ?', 'Vos courriels partiront de l’adresse du CRM, et les réponses arriveront encore dans votre boîte.', 'Déconnecter')) ? appeler({ action: 'gmail_retirer' }) : null),
  virements: async (zone) => {
    const champ = zone.querySelector('[data-interac] input');
    if (!S.reglages.interac_courriel) { dire('Inscrivez d’abord le courriel où vous recevez vos virements, puis enregistrez.', 'error'); champ?.focus(); return null; }
    const r = await appeler({ action: 'virements_activer' });
    if (r.ok) guideVirements(r.adresse);
    return r;
  },
  'virements-guide': async () => { guideVirements(etat.virements.adresse); return null; },
  'virements-retirer': async () => ((await confirmer('Désactiver l’inscription automatique ?', 'Vous inscrirez les virements à la main. Retirez aussi la règle dans votre courriel : l’adresse du CRM cesse de fonctionner.', 'Désactiver')) ? appeler({ action: 'virements_retirer' }) : null),
  stripe: async () => { const r = await appeler({ action: 'stripe_relier' }); if (r.ok) partir(r.url); return r; }, meta: async () => { const r = await appeler({ action: 'meta_relier' }); if (r.ok) partir(r.url); return r; },
  'meta-retirer': async () => ((await confirmer('Débrancher votre page ?', 'Les prochains formulaires Facebook n’arriveront plus dans le CRM.', 'Débrancher')) ? appeler({ action: 'meta_retirer' }) : null),
  forfait: async () => { const r = await appeler({ action: 'forfait_voir' }); if (!r.ok) return r; changerForfait(r); return null; },
  abonner: async (zone) => { const r = await appeler({ action: 'abonner', forfait: zone.querySelector('[name=forfait]:checked')?.value, rythme: zone.querySelector('[name=rythme]:checked')?.value }); if (r.ok) partir(r.url); return r; }, gerer: async () => { const r = await appeler({ action: 'abonnement' }); if (r.ok) partir(r.url); return r; },
  lead: async () => {
    if (etat.lead.existe && !(await confirmer('Remplacer votre adresse ?', 'L’adresse actuelle cessera de fonctionner tout de suite.', 'Remplacer'))) return null;
    const r = await appeler({ action: 'lead_cle' });
    if (r.ok) { const f = fenetre(`<div class="kx-pipe-fiche">${enTete('Votre adresse pour recevoir des clients')}<p>Copiez-la maintenant : elle ne sera plus affichée. Gardez-la secrète.</p><label>Adresse (méthode POST)<input readonly value="${e(r.url)}"></label><p>Champs reconnus : nom, telephone, courriel, adresse, details, source.</p><button type="button" class="ui-btn ui-btn-primary" data-copie>Copier</button></div>`); f.querySelector('[data-copie]').onclick = () => navigator.clipboard.writeText(r.url).then(() => dire('Adresse copiée.'), () => dire('La copie est bloquée. Sélectionnez l’adresse et copiez-la.', 'error')); }
    return r;
  }
};
export function demarrerServices(fournis, zone) {
  outils = { ...fournis, zone };
  zone.addEventListener('toggle', (ev) => { const o = ev.target.dataset?.option; if (o) ouvertes[ev.target.open ? 'add' : 'delete'](o); }, true);
  zone.addEventListener('change', (ev) => {
    const voie = ev.target.dataset?.tout;
    if (!voie) return;
    essayer(async () => {
      const tout = ev.target.checked, r = await appeler({ action: `${voie}_tout`, tout });
      if (!r.ok) { ev.target.checked = !tout; return dire(r.erreur, 'error'); }
      etat = S.branchements = { ...etat, ...(voie === 'outlook' ? { gmail: { ...etat.gmail, tout } } : { transfert_tout: tout }) };
      dire(tout ? 'Tous les courriels entreront dans le CRM.' : 'Seuls les courriels de vos clients entreront dans le CRM.');
    });
  });
  zone.addEventListener('change', (ev) => { const web = ev.target.closest('#formulaire-web'); if (web) { const l = adresseWeb(ev.target.value ? `&source=${ev.target.value}` : ''); web.querySelector('input').value = l; web.querySelector('a').href = l; } });
  zone.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-copier]');
    if (!b) return;
    const lien = b.closest('#formulaire-web').querySelector('input').value, texte = b.dataset.copier === 'lien' ? lien : `<iframe src="${lien}&integre" title="Demande de soumission" style="width:100%;height:820px;border:0"></iframe>`;
    navigator.clipboard.writeText(texte).then(() => dire(b.dataset.copier === 'lien' ? 'Lien copié.' : 'Code copié : collez-le dans une page de votre site.'), () => dire('La copie est bloquée. Sélectionnez le lien et copiez-le.', 'error'));
  });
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
    if (!('interac' in ev.target.dataset)) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    const adresse = ev.target.elements.interac_courriel.value.trim(); if (await essayer(() => garderConsignes({ courriel: adresse }))) dire('Courriel enregistré.');
  }, true);
}
