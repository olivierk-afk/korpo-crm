// Les documents remis au client : soumission, extra, facture. Du texte pur, sans page ni base :
// le CRM, la page du client et le serveur (copie signée) produisent exactement le même document.
import { echapper as e, enHtml, STYLE_DOC } from './texte.js';
import { cent, nombre, argentCents, taxes, totauxSoumission, midi, TYPES_FACTURE, contraste } from '../calcul.js';

export const image = (u) => (/^(https:\/\/|blob:|data:image\/(png|jpeg|webp);base64,)/.test(u || '') ? u : '');
export const marque = (c) => (image(c.logo) ? `<img src="${e(c.logo)}" alt="${e(c.nom)}">` : `<b>${e(c.nom)}</b>`);
export const dateEcrite = (d) => (d ? midi(d).toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ') : 'à convenir');
const instantEcrit = (d) => new Date(d).toLocaleString('fr-CA', { timeZone: 'America/Toronto', dateStyle: 'long', timeStyle: 'short' });
const section = (fond, html) => `<section class="d-${fond}">${html}</section>`;
const titre = (debut, fin) => `<h2 class="d-grand"><span>${e(debut)}</span><em>${e(fin)}</em></h2><i class="d-trait"></i>`;
const compte = (n) => Number(n).toLocaleString('fr-CA', { maximumFractionDigits: 2 });

const couverture = (c, { debut, fin, pastille, pour, avant = 'Préparé pour' }) => section('soleil', `<div class="d-couv"><div><div class="d-marque">${marque(c)}</div>
  <h1 class="d-grand"><span>${e(debut)}</span><em>${e(fin)}</em></h1><p class="d-pastille">${e(pastille)}</p>${pour ? `<p class="d-pour">${avant} : ${e(pour)}</p>` : ''}</div>
  <div>${image(c.photo) ? `<div class="d-image"><img src="${e(c.photo)}" alt=""></div>` : ''}<i class="d-trait"></i><div class="d-contact">${[c.adresse, [c.telephone, c.site].filter(Boolean).join(' · '), c.courriel, c.rbq && `RBQ ${c.rbq}`].filter(Boolean).map((x) => `<div>${e(x)}</div>`).join('')}</div></div></div>`);

const travaux = (lignes) => `<div class="d-prix">${lignes.map((l) => `<div><b>${e(l.nom)}</b>${l.description ? `<p>${e(l.description)}</p>` : ''}<span>${l.inclus && !cent(l.quantite * l.prix) ? 'Inclus' : argentCents(cent(l.quantite * l.prix))}</span>${Number(l.quantite) === 1 ? '' : `<small>${compte(l.quantite)} × ${argentCents(l.prix)}</small>`}</div>`).join('')}</div>`;
const rang = (nom, valeur, classe = '') => `<div class="${classe}"><span>${nom}</span><span>${valeur}</span></div>`;
const totaux = (t) => `<div class="d-totaux">${rang('Sous-total', argentCents(t.sous ?? t.net))}${t.rabais ? rang('Rabais', `− ${argentCents(t.rabais)}`) : ''}${t.tps || t.tvq ? `${rang('TPS (5 %)', argentCents(t.tps))}${rang('TVQ (9,975 %)', argentCents(t.tvq))}` : ''}${rang('Total', argentCents(t.total), 'd-total')}${t.depot ? rang('Dépôt à la signature', argentCents(t.depot), 'd-depot') : ''}</div>`;

// preuve : adresse IP, appareil et empreinte, pour l'entreprise seulement ; jamais dans la copie du client
function signee(g, verbe, preuve) {
  if (!g) return '';
  return section('creme', `${titre('Accepté', 'et signé.')}<p><b>${e(g.nom)}</b> a accepté ${verbe} le ${instantEcrit(g.date)}.</p>${image(g.image) ? `<img class="d-signature" src="${e(g.image)}" alt="Signature de ${e(g.nom)}">` : ''}
    ${preuve && g.empreinte ? `<p class="d-preuve">Preuve, visible par vous seulement : adresse IP ${e(g.ip)} · ${e(g.agent)}<br>Empreinte SHA-256 : ${e(g.empreinte)}</p>` : ''}`);
}

export const decidee = (s) => ['acceptee', 'vendue'].includes(s?.statut);
// Tant que rien n'est décidé, le client coche ses options ; ensuite, seules celles qu'il a prises restent
export const lignesVues = (s, cochees = []) => { const prises = decidee(s) ? s.options_choisies || [] : cochees; return (s.lignes || []).filter((l, k) => !l.optionnel || prises.includes(k)); };
// Quatre styles : le même contenu et les mêmes montants, présentés autrement
export const STYLES = [['simple', 'Simple', 'Une page, le total bien en vue. Pour les petits travaux.'], ['detaillee', 'Détaillée', 'Chaque ligne avec sa description et son prix.'], ['photos', 'Avec photos', 'Vos photos avant les travaux, puis le détail.'], ['choix', 'Bon, mieux, meilleur', 'Le client compare et choisit un niveau.']];
export const NIVEAUX = ['Bon', 'Mieux', 'Meilleur'];
// Les instructions de virement, en haut du document : le numéro écrit dans le message permet au CRM de reconnaître le paiement
const virement = (courriel, titreDu, montant, quoi) => (courriel && montant > 0 ? section('clair', `<div class="d-regles"><div><h3>${titreDu}</h3><p>${argentCents(montant)}, taxes comprises</p></div><div><h3>Virement Interac à</h3><p>${e(courriel)}</p></div><div><h3>Message à écrire dans le virement</h3><p>${e(quoi)}</p></div></div>`) : '');
export function soumissionHtml(s, c, { cochees = [], preuve = false, interac = '' } = {}) {
  const retenues = lignesVues(s, cochees), t = totauxSoumission(s, retenues), options = decidee(s) ? [] : (s.lignes || []).map((l, k) => [k, l]).filter(([, l]) => l.optionnel);
  const regles = [['Validité', `Jusqu’au ${dateEcrite(s.valide_jusqua)}.`], ['Paiement', nombre(s.depot_pct) ? `Dépôt de ${compte(s.depot_pct)} % à la signature, solde à la fin des travaux.` : 'À la fin des travaux.'], ['Début des travaux', `${s.debut_prevu ? dateEcrite(s.debut_prevu) : 'À convenir'}${s.client?.adresse ? `, au ${s.client.adresse}` : ''}.`]];
  if (!s.valide_jusqua) regles.shift();
  const style = STYLES.some(([k]) => k === s.style) ? s.style : 'detaillee', pastille = `Soumission n° ${s.numero || 'à venir'}`;
  const tete = style === 'simple' ? section('creme', `<div class="d-court"><div class="d-marque">${marque(c)}</div><p>${[c.telephone, c.courriel, c.rbq && `RBQ ${c.rbq}`].filter(Boolean).map(e).join(' · ')}</p><p class="d-pastille">${pastille}</p>${s.client?.nom ? `<p class="d-pour">Préparé pour : ${e(s.client.nom)}</p>` : ''}<strong>${argentCents(t.total)}</strong><small>Total, taxes comprises</small></div>`) : couverture(c, { debut: 'Votre projet,', fin: 'clair et chiffré.', pastille, pour: s.client?.nom });
  const photos = style === 'photos' ? (s.photos || []).filter(image) : [];
  // Bon = les travaux de base ; chaque option ajoute un niveau, un seul à la fois
  const niveau = ([k, l], rang) => { const prix = totauxSoumission(s, [...retenues.filter((x) => !x.optionnel), l]).total; return `<label class="d-option"><input type="radio" name="niveau" value="${k}"${cochees.includes(k) ? ' checked' : ''}><span><b>${NIVEAUX[rang + 1] || `Option ${rang + 1}`} : ${e(l.nom)}</b>${l.description ? `<small>${e(l.description)}</small>` : ''}</span><em>${argentCents(prix)}</em></label>`; };
  const choisir = style === 'choix'
    ? `${titre('Choisissez', 'votre niveau.')}<div class="d-choix" role="radiogroup" aria-label="Niveaux"><p class="d-aide">Prix total, taxes comprises.</p><label class="d-option"><input type="radio" name="niveau" value="-1"${cochees.length ? '' : ' checked'}><span><b>Bon : les travaux de base</b></span><em>${argentCents(totauxSoumission(s, retenues.filter((x) => !x.optionnel)).total)}</em></label>${options.map(niveau).join('')}</div>`
    : `${titre('Ajoutez', 'des options.')}<div class="d-choix" role="group" aria-label="Options"><p class="d-aide">Cochez ce que vous voulez ajouter. Prix taxes comprises.</p>${options.map(([k, l]) => `<label class="d-option"><input type="checkbox" value="${k}"${cochees.includes(k) ? ' checked' : ''}><span><b>${e(l.nom)}</b>${l.description ? `<small>${e(l.description)}</small>` : ''}</span><em>+ ${argentCents(taxes(cent(l.quantite * l.prix)).total)}</em></label>`).join('')}</div>`;
  const liste = style === 'simple' ? `<ul class="d-noms">${retenues.map((l) => `<li>${e(l.nom)}</li>`).join('')}</ul>` : travaux(retenues);
  return `<article class="doc doc-${style}">${tete}
    ${virement(interac, 'Dépôt à la signature', t.depot, s.numero ? `Soumission ${s.numero}` : 'Le numéro de la soumission')}
    ${photos.length ? section('clair', `${titre('Avant', 'les travaux.')}<div class="d-photos">${photos.map((p) => `<img src="${e(p)}" alt="Photo du projet">`).join('')}</div>`) : ''}
    ${options.length ? section('creme', choisir) : ''}
    ${section('creme', `${titre('Vos', 'travaux.')}${liste}${totaux(t)}${s.note ? `<div class="d-note">${enHtml(s.note)}</div>` : ''}`)}
    ${section('clair', `${titre('Conditions', 'à retenir.')}<div class="d-regles">${regles.map(([n, x]) => `<div><h3>${n}</h3><p>${e(x)}</p></div>`).join('')}</div>${s.conditions ? `<div class="d-colonnes d-conditions">${enHtml(s.conditions)}</div>` : ''}`)}
    ${signee(s.signature, 'cette soumission', preuve)}${(s.extras || []).map((x) => partieExtra(x, preuve)).join('')}</article>`;
}

// Un extra ajouté à la suite de la soumission : sa propre section, sa propre signature
function partieExtra(x, preuve) {
  const t = taxes(cent(x.montant), x.sans_taxes);
  return `${section('clair', `${titre('Extra', x.signature || x.accepte_par ? 'ajouté au contrat.' : 'à signer.')}${travaux([{ nom: x.titre, description: x.description, quantite: 1, prix: x.montant }])}${totaux({ net: cent(x.montant), ...t })}<p class="d-aide">Ce montant s’ajoute au contrat. Le reste du contrat ne change pas.${!x.signature && x.accepte_par ? ` Accepté par ${e(x.accepte_par)}.` : ''}</p>`)}${signee(x.signature, 'cet extra', preuve)}`;
}

// Un extra : le changement au contrat, son prix, et ce qu'il change
export function extraHtml(x, c, { chantier = {}, client = {}, preuve = false, soumission = null, autres = [] } = {}) {
  const t = taxes(cent(x.montant), x.sans_taxes);
  // Avec une soumission : un seul dossier, et l'extra du jour tout en bas, près de la signature
  if (soumission) return soumissionHtml({ ...soumission, extras: [...autres, x] }, c, { preuve }).replace(/(<article[^>]*>)/, (a) => `${a}${x.signature ? '' : section('creme', '<p><b>Un extra est à signer, au bas de ce document.</b> Votre soumission signée ne change pas.</p>')}`);
  return `<article class="doc">${couverture(c, { debut: 'Un changement', fin: x.signature ? 'approuvé.' : 'à approuver.', pastille: `Chantier n° ${chantier.numero}`, pour: client.nom })}
    ${section('creme', `${titre('Ce qui', 's’ajoute.')}${travaux([{ nom: x.titre, description: x.description, quantite: 1, prix: x.montant }])}${totaux({ net: cent(x.montant), ...t })}<p class="d-aide">Ce montant s’ajoute au contrat${chantier.nom ? ` « ${e(chantier.nom)} »` : ''}. Le reste du contrat ne change pas.</p>`)}
    ${signee(x.signature, 'ce changement', preuve)}</article>`;
}

// Une facture, dans le même style que la soumission. t : les montants calculés par etatFacture
const FACTURES = { depot: ['Votre dépôt,', 'pour réserver.', 'Dépôt', 'à la signature.'], progressive: ['Votre projet,', 'il avance.', 'Vos', 'travaux.'], finale: ['Votre projet,', 'bien terminé.', 'Vos', 'travaux.'], retenue: ['Votre projet,', 'dernière étape.', 'Retenue', 'à libérer.'] };
export function factureHtml(f, t, c, { reglages: r = {}, chantier = null } = {}) {
  const [debut, fin, quoi, suite] = FACTURES[f.type] || FACTURES.finale, lignes = (f.lignes || []).map((l) => ({ ...l, montant: Number(l.montant) || 0 })), plus = lignes.filter((l) => l.montant >= 0), moins = lignes.filter((l) => l.montant < 0);
  // La quantité ne s'écrit que si elle donne bien le montant de la ligne
  const vues = plus.map((l) => (nombre(l.quantite) && cent(l.quantite * l.prix) === l.montant ? l : { ...l, quantite: 1, prix: l.montant }));
  const total = `<div class="d-totaux">${moins.length ? rang('Total des travaux', argentCents(cent(plus.reduce((s, l) => s + l.montant, 0)))) + moins.map((l) => rang(e(l.nom).replace(/n° /g, 'n°&nbsp;'), `− ${argentCents(-l.montant)}`, 'd-moins')).join('') : ''}${rang(moins.length ? 'Reste avant taxes' : 'Sous-total', argentCents(t.sous))}${t.retenue ? rang(`Retenue de ${compte(f.retenue_pct)} %, facturée plus tard`, `− ${argentCents(t.retenue)}`, 'd-moins') : ''}${rang('TPS (5 %)', argentCents(t.tps))}${rang('TVQ (9,975 %)', argentCents(t.tvq))}${rang('Total', argentCents(t.total), 'd-total')}${t.paye ? rang('Payé', `− ${argentCents(t.paye)}`) + rang('Solde à payer', argentCents(t.solde), 'd-total') : ''}</div>`;
  const lieu = chantier && [chantier.nom, chantier.adresse].filter(Boolean).join(', ');
  const regles = [['Date', dateEcrite(f.le)], f.echeance && ['À payer au plus tard le', dateEcrite(f.echeance)], lieu && ['Chantier', lieu], r.paiement_texte && ['Comment payer', r.paiement_texte], (r.no_tps || r.no_tvq) && ['Numéros de taxes', [r.no_tps && `TPS ${r.no_tps}`, r.no_tvq && `TVQ ${r.no_tvq}`].filter(Boolean).join('\n')]].filter(Boolean);
  return `<article class="doc">${couverture(c, { debut, fin, pastille: `Facture n° ${f.numero}`, pour: [f.client?.nom, f.client?.adresse].filter(Boolean).join(', '), avant: 'Facturé à' })}
    ${virement(r.interac_courriel, f.type === 'depot' ? 'Dépôt à payer' : 'Montant à payer', t.paye ? t.solde : t.total, `Facture ${f.numero}`)}
    ${section('creme', `${titre(quoi, suite)}${travaux(vues)}${total}${f.note ? `<div class="d-note">${enHtml(f.note)}</div>` : ''}`)}
    ${section('clair', `${titre('Paiement', 'et détails.')}<div class="d-regles">${regles.map(([n, x]) => `<div><h3>${n}</h3><p>${e(x)}</p></div>`).join('')}</div>`)}
    ${r.conditions ? section('clair', `${titre('Conditions', 'générales.')}<div class="d-colonnes d-conditions">${enHtml(r.conditions)}</div>`) : ''}</article>`;
}

// Le style de l'entente, aux couleurs de l'entreprise
export function styleDocument(fonce, accent, surFonce, surAccent) {
  // Chaque règle garde un texte lisible sur son fond, et les teintes jaunes suivent la couleur d’accent
  const defaut = accent.toLowerCase() === '#ffd65a', encreDoc = contraste(fonce, '#ffffff') >= 4.5 ? fonce : '#242427', teinte = (p) => `color-mix(in srgb, ${accent} ${p}%, #fff)`;
  // « #242427 » : l'encre foncée ne doit pas être repeinte ensuite avec la couleur principale
  const garde = (x) => x.replace(/#242426/i, '#242427');
  const regle = (corps) => {
    const fonds = corps.match(/background[^;}]*/g)?.join(' ') || '', sombre = /#242426|#343437/i.test(fonds), jaune = /#ffd65a|#ffe07a|#f7c733/i.test(fonds) && !sombre;
    return corps.replace(/(^|;)(\s*color\s*:\s*)(#242426|#343437|#fff\b|#ffd65a)/gi, (m, a, b, c) => a + b + (jaune ? garde(surAccent) : sombre ? (/#ffd65a/i.test(c) && contraste(accent, fonce) >= 3 ? accent : garde(surFonce)) : /#242426|#343437/i.test(c) ? encreDoc : /#ffd65a/i.test(c) ? accent : c));
  };
  const teinter = (t) => (defaut ? t : t.replace(/(transparent 64%,)#ffd65a/g, `$1${contraste(accent, encreDoc) >= 3 ? accent : fonce}`).replace(/#fff1bd/gi, teinte(18)).replace(/#fffdf4/gi, teinte(4)).replace(/#fdf6de/gi, teinte(10)).replace(/#fdf1c6/gi, teinte(16)).replace(/rgba\(255,214,90,\.22\)/g, `color-mix(in srgb, ${accent} 22%, transparent)`));
  const peindre = (t) => teinter(t.replace(/\{([^{}]*)\}/g, (m, corps) => `{${regle(corps)}}`)).replace(/#ffd65a|#ffe07a|#f7c733/gi, accent).replace(/#242426|#343437/gi, fonce);
  return `${peindre(STYLE_DOC)}.doc .d-prix{grid-template-columns:1fr}.doc .d-prix>div{text-align:left;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 16px}.doc .d-prix>div>*{grid-column:1}.doc .d-prix b{min-height:0}.doc .d-prix p{margin:0;font-size:.82rem;white-space:pre-line}.doc .d-prix span{grid-column:2;grid-row:1;justify-self:end;align-self:start;margin:0;color:${surFonce}}.doc .d-prix small{color:#66635a}.doc .d-option small{white-space:pre-line}.doc .d-option em{color:${surFonce}}
.doc .d-soleil{background:${fonce};color:${surFonce}}.doc .d-soleil .d-grand em{background:none;color:${accent}}.doc .d-soleil .d-pastille{background:${accent};color:${surAccent}}.doc .d-soleil .d-trait{background:${accent}}.doc .d-marque img{width:auto;max-width:190px;height:auto;max-height:84px;object-fit:contain}.doc .d-marque b{font-size:1.2rem}
.doc .d-regles{display:grid;gap:16px 28px;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}.doc .d-regles h3{font-size:.9rem;margin:0 0 .15em}.doc .d-regles p{margin:0;font-size:.88rem;white-space:pre-line}.doc .d-totaux span:last-child{white-space:nowrap}.doc .d-moins{color:#66635a}.doc .d-conditions{margin-top:22px;padding-top:16px;border-top:1px solid #e4dec9;font-size:.8rem}.doc .d-conditions>:first-child{margin-top:0}
.doc .d-depot{font-weight:600}.doc .d-note{margin-top:14px}.doc .d-signature{display:block;width:min(320px,100%);height:auto;background:#fff;border-radius:18px;margin-top:10px}.doc .d-preuve{font-size:.72rem;color:#66635a;word-break:break-word}`;
}
