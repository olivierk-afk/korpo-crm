// La page que le client ouvre depuis son courriel : lire, choisir ses options, questionner, refuser, signer.
// Le jeton après « # » est la seule clé. Les montants affichés ici sont refaits par le serveur à la signature.
import { echapper as e } from './doc/texte.js';
import { soumissionHtml, extraHtml, factureHtml, styleDocument, dateEcrite, decidee, lignesVues } from './doc/documents.js';
import { argentCents, cent, encre, taxes, totauxSoumission } from './calcul.js';
import { $, appel, appeler, ecrire, habiller, fermer } from './public.js';

// Au retour du paiement, la même fenêtre retrouve sa clé : elle n'est jamais confiée à Stripe
const retour = new URLSearchParams(location.search).get('paye'), RANGE = 'cl_jeton';
if (retour !== null && !location.hash) { const garde = sessionStorage.getItem(RANGE); if (garde) history.replaceState(null, '', `${location.pathname}?paye=${retour}#${garde}`); }
// Signature sur place : le représentant prête son appareil, puis revient dans le CRM
const place = /^[\w-]{1,64}$/.exec(new URLSearchParams(location.search).get('place') || '')?.[0], retourCrm = () => location.assign(`./#/soumissions/${place}`);
const jeton = location.hash.slice(1), apercu = new URLSearchParams(location.search).has('apercu'), arrivee = Date.now();
let D, cochees = [], surveille = false;

const NOMS = { soumission: (d) => `Soumission n° ${d.numero}`, extra: (d) => d.titre, facture: (d) => `Facture n° ${d.numero}` };
const nom = () => NOMS[D.genre](D.document);
const accepte = () => decidee(D.document) || D.document.statut === 'accepte';
const montants = () => (D.genre === 'soumission' ? totauxSoumission(D.document, lignesVues(D.document, cochees)) : D.genre === 'extra' ? { net: cent(D.document.montant), depot: 0, ...taxes(cent(D.document.montant), D.document.sans_taxes) } : { total: D.etat.solde });
function documentHtml() {
  const { genre, document: d, compagnie: c, reglages, etat } = D;
  return genre === 'soumission' ? soumissionHtml(d, c, { cochees, interac: reglages?.interac_courriel }) : genre === 'extra' ? extraHtml(d, c, d) : factureHtml(d, etat, c, { reglages, chantier: d.chantier });
}

// ---------- Ce qui change selon l'état ----------
const carte = (titre, corps, classe = '') => `<section class="cl-carte ${classe}"><h2>${titre}</h2>${corps}</section>`;
const CHANTIER = {
  a_planifier: () => 'Nous choisissons la date de début. Vous serez prévenu dès qu’elle est fixée.', planifie: (x) => (x.debut ? `Début prévu : ${dateEcrite(x.debut)}.` : 'La date de début sera fixée sous peu.'),
  en_cours: (x) => `Les travaux sont en cours.${x.fin ? ` Fin prévue : ${dateEcrite(x.fin)}.` : ''}`, en_pause: () => 'Les travaux sont en pause.', termine: () => 'Les travaux sont terminés. Merci de votre confiance.'
};
function annonce() {
  const { genre, document: d, compagnie: c, echue, ouvert, chantier, etat, reglages: r } = D, payer = r.paiement_texte ? `<p class="cl-lignes">${e(r.paiement_texte)}</p>` : '<p>Appelez-nous pour convenir du paiement.</p>';
  if (genre === 'facture') return etat.solde > 0 ? carte('Montant à payer', `<p class="cl-gros">${argentCents(etat.solde)}</p>${d.echeance ? `<p>Payable au plus tard le ${dateEcrite(d.echeance)}.</p>` : ''}${retour === '1' ? '<p role="status"><b>Merci. Votre paiement est en cours de confirmation.</b> Cette page se met à jour toute seule.</p>' : etat.enLigne ? `${retour === '0' ? '<p>Le paiement a été annulé. Rien n’a été débité.</p>' : ''}<p class="no-print"><button type="button" class="cl-btn" data-action="payer"${apercu ? ' disabled' : ''}>Payer par carte</button></p><p class="cl-erreur no-print" role="alert" id="cl-payer"></p><details class="no-print"><summary>Payer autrement</summary>${payer}</details>` : payer}`, 'cl-fort') : carte('Facture payée', '<p>Merci. Cette facture est entièrement réglée.</p>');
  if (accepte() && place) return carte('Merci, c’est signé.', '<p>Remettez l’appareil à votre représentant.</p><p class="no-print"><button type="button" class="cl-btn" data-action="crm">Continuer</button></p>', 'cl-fort');
  if (accepte()) {
    const depot = genre === 'soumission' ? montants().depot : 0;
    return carte(d.signature ? `Merci, c’est signé.` : 'Cette soumission est acceptée.', `${depot && !(chantier?.statut === 'termine') ? `<p>Dépôt à la signature</p><p class="cl-gros">${argentCents(depot)}</p>${payer}` : ''}<p>${chantier ? CHANTIER[chantier.statut]?.(chantier) || '' : genre === 'extra' ? 'Le changement est ajouté à votre contrat.' : 'Nous vous contactons pour fixer la date des travaux.'}</p>`, 'cl-fort');
  }
  if (!ouvert) return carte('Vous avez refusé ce document.', '<p>Vous avez changé d’idée, ou un détail bloque ? Écrivez-nous plus bas.</p>');
  if (echue) return carte('Cette soumission est échue.', `<p>Elle était valide jusqu’au ${dateEcrite(d.valide_jusqua)}. Demandez une mise à jour plus bas, ou appelez-nous.</p>`);
  return '';
}
const quand = (d) => new Date(d).toLocaleString('fr-CA', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
const fil = () => D.echanges.map((x) => `<div class="${x.type === 'question' ? 'moi' : ''}"><p>${e(x.texte)}</p><small>${x.type === 'question' ? 'Vous' : e(x.par)} · ${quand(x.le)}</small></div>`).join('');
const questions = () => carte(D.echanges.length ? 'Vos messages' : 'Une question ?', `<div class="cl-fil" id="cl-fil">${fil()}</div><form id="cl-question"><label>${D.echanges.length ? 'Votre message' : 'On vous répond par courriel et sur cette page.'}<textarea name="texte" rows="3" maxlength="2000" required placeholder="Ex. : peut-on commencer plus tôt ?"></textarea></label>
  <p class="cl-erreur" role="alert"></p><p class="cl-rang" style="margin-top:12px"><button class="cl-btn fonce">Envoyer</button>${appeler(D.compagnie)}${ecrire(D.compagnie)}</p></form>`, 'no-print');

function dessiner() {
  const { compagnie: c, ouvert, echue, genre } = D, signable = !D.essai && ouvert && !echue && genre !== 'facture';
  habiller(c);
  document.title = `${nom()} · ${c.nom}`;
  document.querySelector('[data-action="imprimer"]').hidden = Boolean(place); document.querySelector('[data-action="crm"]').hidden = !place;
  $('cl-page').innerHTML = `<style>${styleDocument(c.couleur, c.accent, (/^#[0-9a-f]{6}$/i.test(c.ecriture || '') ? c.ecriture : encre(c.couleur)), encre(c.accent))}</style>${apercu ? '<p class="cl-apercu no-print">Aperçu : c’est ce que voit votre client. Votre visite n’est pas comptée et les boutons sont désactivés.</p>' : ''}
    ${D.essai ? '<p class="cl-apercu no-print" role="status">Essai, non valide : cette entreprise n’est pas encore vérifiée. Ne payez rien et ne signez rien.</p>' : ''}${D.essai ? '<p class="cl-essai">ESSAI — NON VALIDE</p>' : ''}${annonce()}${documentHtml()}<i id="cl-fin"></i>${questions()}${signable ? '<p class="cl-rang no-print" style="justify-content:center;margin-top:18px"><button type="button" class="cl-lien" data-action="refuser">Refuser ce document</button></p>' : ''}`;
  if (apercu) for (const x of $('cl-page').querySelectorAll('form button, form textarea, [data-action="refuser"]')) x.disabled = true;
  $('cl-barre').hidden = !signable;
  if (signable) dessinerTotal();
  if (!surveille) surveiller();
}
function dessinerTotal() {
  const t = montants();
  $('cl-barre').innerHTML = `<div><p><small>${t.net > 0 ? 'Total, taxes comprises' : 'Cochez au moins une option'}</small><b>${argentCents(t.total)}</b></p><button type="button" class="cl-btn" data-action="signer"${apercu || !(t.net > 0) ? ' disabled' : ''}>Accepter et signer</button></div>`;
}
// Une option cochée ne change que les travaux et les totaux : la page ne saute pas
function choisir(k, prise) {
  if (D.document.style === 'choix') cochees = k >= 0 ? [k] : [];
  else cochees = prise ? [...cochees, k].sort((a, b) => a - b) : cochees.filter((x) => x !== k);
  const neuf = document.createElement('template');
  neuf.innerHTML = documentHtml();
  for (const quoi of ['.d-prix', '.d-totaux']) $('cl-page').querySelector(quoi).replaceWith(neuf.content.querySelector(quoi));
  dessinerTotal();
}
// « Lue » : la fin du document a été à l'écran, pas seulement le haut
function surveiller() {
  surveille = true;
  if (apercu || D.genre !== 'soumission' || !D.ouvert) return;
  new IntersectionObserver((vus, o) => { if (vus.some((x) => x.isIntersecting)) { o.disconnect(); setTimeout(() => appel({ action: 'lu', jeton }), Math.max(0, 3000 - (Date.now() - arrivee))); } }).observe($('cl-fin'));
}

// ---------- Signature ----------
const toile = $('cl-toile'), trait = toile.getContext('2d');
let points = 0, dessine = false;
const point = (ev) => { const r = toile.getBoundingClientRect(); return [(ev.clientX - r.left) * (toile.width / r.width), (ev.clientY - r.top) * (toile.height / r.height)]; };
function effacer() { trait.clearRect(0, 0, toile.width, toile.height); points = 0; toile.parentElement.classList.remove('signe'); }
toile.addEventListener('pointerdown', (ev) => { ev.preventDefault(); toile.setPointerCapture(ev.pointerId); dessine = true; Object.assign(trait, { lineWidth: 3.5, lineCap: 'round', lineJoin: 'round', strokeStyle: '#111' }); trait.beginPath(); trait.moveTo(...point(ev)); toile.parentElement.classList.add('signe'); });
toile.addEventListener('pointermove', (ev) => { if (!dessine) return; trait.lineTo(...point(ev)); trait.stroke(); points += 1; });
for (const fin of ['pointerup', 'pointercancel']) toile.addEventListener(fin, () => { dessine = false; });
function ecrireNom() {
  const n = $('cl-signer').querySelector('[name="nom"]');
  if (!n.reportValidity()) return;
  effacer();
  Object.assign(trait, { fillStyle: '#111', textBaseline: 'middle', font: '64px "Segoe Script", "Snell Roundhand", "Brush Script MT", cursive' });
  trait.fillText(n.value.trim(), 30, 125, 660);
  points = 99;
  toile.parentElement.classList.add('signe');
}
function ouvrirSignature() {
  const t = montants(), prises = cochees.map((k) => D.document.lignes[k].nom);
  $('cl-resume').innerHTML = `<div><span>${e(nom())}</span></div>${prises.length ? `<div><span class="cl-doux">Options : ${e(prises.join(', '))}</span></div>` : ''}<div><span>Total, taxes comprises</span><b>${argentCents(t.total)}</b></div>${t.depot ? `<div><span>Dépôt à la signature</span><b>${argentCents(t.depot)}</b></div>` : ''}`;
  $('cl-accord').textContent = D.genre === 'extra' ? 'J’ai lu ce changement et j’accepte son prix. J’accepte de signer électroniquement.' : 'J’ai lu la soumission et j’accepte les travaux, le prix et les conditions. J’accepte de signer électroniquement.';
  const champ = $('cl-signer').querySelector('[name="nom"]');
  if (!champ.value) champ.value = D.document.client?.nom || '';
  effacer();
  erreur($('cl-signer'), '');
  $('cl-signer').showModal();
}

// ---------- Envois ----------
const erreur = (ou, texte) => { ou.querySelector('.cl-erreur').textContent = texte; };
let minuterie;
function dire(texte) { $('cl-avis').textContent = texte; $('cl-avis').hidden = false; clearTimeout(minuterie); minuterie = setTimeout(() => { $('cl-avis').hidden = true; }, 7000); }
async function relire() {
  const r = await appel({ action: 'ouvrir', jeton, apercu });
  if (!r.ok) { for (const d of document.querySelectorAll('dialog[open]')) d.close(); $('cl-barre').hidden = true; fermer(r); return false; }
  D = r;
  cochees = cochees.filter((k) => D.document.lignes?.[k]?.optionnel);
  dessiner();
  return true;
}
async function envoyer(form, corps, reussi) {
  const bouton = form.querySelector('button:not([type="button"])');
  if (bouton.disabled) return;
  bouton.disabled = true;
  erreur(form, '');
  const r = await appel({ jeton, ...corps });
  bouton.disabled = false;
  if (r.ok) return reussi(r);
  // Le document a changé pendant la lecture : on ferme, on montre la nouvelle version, rien n'est signé
  const avant = D.version, etait = D.document.statut, dialogue = form.closest('dialog');
  if (dialogue && !r.reessayer && (await relire()) && (D.version !== avant || D.document.statut !== etait || D.echue)) { dialogue.close(); dire(r.erreur); scrollTo({ top: 0 }); } else if (form.isConnected) erreur(form, r.erreur);
}
const ENVOIS = {
  'cl-question': (form) => { const texte = form.elements.texte.value.trim(); return envoyer(form, { action: 'question', texte }, () => { D.echanges.push({ type: 'question', texte, le: new Date() }); $('cl-fil').innerHTML = fil(); form.reset(); dire('Message envoyé. On vous répond par courriel et sur cette page.'); }); },
  'cl-refuser': (form) => envoyer(form, { action: 'refuser', texte: form.elements.raison.value }, async () => { $('cl-refuser').close(); await relire(); scrollTo({ top: 0 }); dire('Votre réponse est envoyée.'); }),
  'cl-signer': (form) => {
    if (points < 9) return erreur(form, 'Signez dans le cadre, ou utilisez « Écrire mon nom à la place ».');
    return envoyer(form, { action: 'signer', nom: form.elements.nom.value, signature: toile.toDataURL('image/png'), consentement: form.elements.accord.checked, version: D.version, options: cochees }, async (r) => { $('cl-signer').close(); await relire(); scrollTo({ top: 0, behavior: 'smooth' }); dire(r.courriel ? 'Signé. Votre copie est partie par courriel.' : 'Signé. Imprimez ou enregistrez cette page pour garder votre copie.'); });
  }
};
document.addEventListener('submit', (ev) => { ev.preventDefault(); if (!apercu) ENVOIS[ev.target.id || ev.target.closest('dialog').id](ev.target); });
document.addEventListener('change', (ev) => { if (ev.target.matches('.d-option input')) choisir(Number(ev.target.value), ev.target.checked); });
async function payer(bouton) {
  bouton.disabled = true;
  $('cl-payer').textContent = '';
  const r = await appel({ action: 'payer', jeton });
  if (r.ok) { sessionStorage.setItem(RANGE, jeton); (window.ouvrirPaiement || ((u) => location.assign(u)))(r.url); return; }
  $('cl-payer').textContent = r.erreur;
  bouton.disabled = false;
}
const ACTIONS = { payer, crm: retourCrm, imprimer: () => print(), signer: ouvrirSignature, refuser: () => { erreur($('cl-refuser'), ''); $('cl-refuser').showModal(); }, effacer, 'ecrire-nom': ecrireNom, fermer: (b) => b.closest('dialog').close() };
document.addEventListener('click', (ev) => { const b = ev.target.closest('[data-action]'); if (b) ACTIONS[b.dataset.action](b); });
addEventListener('hashchange', () => location.reload());
await relire();
// La confirmation de Stripe arrive en quelques secondes
for (let i = 0; retour === '1' && i < 10 && D?.genre === 'facture' && D.etat.solde > 0; i += 1) { await new Promise((ok) => setTimeout(ok, 4000)); await relire(); }
