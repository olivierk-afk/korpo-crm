// Les documents remis au client : soumission, extra, facture. Du texte pur, sans page ni base :
// le CRM, la page du client et le serveur (copie signée) produisent exactement le même document.
import { echapper as e, enHtml, STYLE_DOC } from './texte.js';
import { cent, nombre, argentCents, taxes, totauxSoumission, midi, TYPES_FACTURE } from '../calcul.js';

export const image = (u) => (/^(https:\/\/|blob:|data:image\/(png|jpeg|webp);base64,)/.test(u || '') ? u : '');
export const marque = (c) => (image(c.logo) ? `<img src="${e(c.logo)}" alt="${e(c.nom)}">` : `<b>${e(c.nom)}</b>`);
export const dateEcrite = (d) => (d ? midi(d).toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ') : 'à convenir');
const instantEcrit = (d) => new Date(d).toLocaleString('fr-CA', { timeZone: 'America/Toronto', dateStyle: 'long', timeStyle: 'short' });
const section = (fond, html) => `<section class="d-${fond}">${html}</section>`;
const titre = (debut, fin) => `<h2 class="d-grand"><span>${e(debut)}</span><em>${e(fin)}</em></h2><i class="d-trait"></i>`;
const compte = (n) => Number(n).toLocaleString('fr-CA', { maximumFractionDigits: 2 });

const couverture = (c, { debut, fin, pastille, pour }) => section('soleil', `<div class="d-couv"><div><div class="d-marque">${marque(c)}</div>
  <h1 class="d-grand"><span>${e(debut)}</span><em>${e(fin)}</em></h1><p class="d-pastille">${e(pastille)}</p>${pour ? `<p class="d-pour">Préparé pour : ${e(pour)}</p>` : ''}</div>
  <div>${image(c.photo) ? `<div class="d-image"><img src="${e(c.photo)}" alt=""></div>` : ''}<i class="d-trait"></i><div class="d-contact">${[c.adresse, [c.telephone, c.site].filter(Boolean).join(' · '), c.courriel, c.rbq && `RBQ ${c.rbq}`].filter(Boolean).map((x) => `<div>${e(x)}</div>`).join('')}</div></div></div>`);

const travaux = (lignes) => `<div class="d-prix">${lignes.map((l) => `<div><b>${e(l.nom)}</b>${l.description ? `<p>${e(l.description)}</p>` : ''}<span>${argentCents(cent(l.quantite * l.prix))}</span>${Number(l.quantite) === 1 ? '' : `<small>${compte(l.quantite)} × ${argentCents(l.prix)}</small>`}</div>`).join('')}</div>`;
const rang = (nom, valeur, classe = '') => `<div class="${classe}"><span>${nom}</span><span>${valeur}</span></div>`;
const totaux = (t) => `<div class="d-totaux">${rang('Sous-total', argentCents(t.sous ?? t.net))}${t.rabais ? rang('Rabais', `− ${argentCents(t.rabais)}`) : ''}${rang('TPS (5 %)', argentCents(t.tps))}${rang('TVQ (9,975 %)', argentCents(t.tvq))}${rang('Total', argentCents(t.total), 'd-total')}${t.depot ? rang('Dépôt à la signature', argentCents(t.depot), 'd-depot') : ''}</div>`;

// preuve : adresse IP, appareil et empreinte, pour l'entreprise seulement ; jamais dans la copie du client
function signee(g, verbe, preuve) {
  if (!g) return '';
  return section('creme', `${titre('Accepté', 'et signé.')}<p><b>${e(g.nom)}</b> a accepté ${verbe} le ${instantEcrit(g.date)}.</p>${image(g.image) ? `<img class="d-signature" src="${e(g.image)}" alt="Signature de ${e(g.nom)}">` : ''}
    ${preuve && g.empreinte ? `<p class="d-preuve">Preuve, visible par vous seulement : adresse IP ${e(g.ip)} · ${e(g.agent)}<br>Empreinte SHA-256 : ${e(g.empreinte)}</p>` : ''}`);
}

export const decidee = (s) => ['acceptee', 'vendue'].includes(s?.statut);
// Tant que rien n'est décidé, le client coche ses options ; ensuite, seules celles qu'il a prises restent
export const lignesVues = (s, cochees = []) => { const prises = decidee(s) ? s.options_choisies || [] : cochees; return (s.lignes || []).filter((l, k) => !l.optionnel || prises.includes(k)); };
export function soumissionHtml(s, c, { cochees = [], preuve = false } = {}) {
  const retenues = lignesVues(s, cochees), t = totauxSoumission(s, retenues), options = decidee(s) ? [] : (s.lignes || []).map((l, k) => [k, l]).filter(([, l]) => l.optionnel);
  const regles = [['Validité', `Jusqu’au ${dateEcrite(s.valide_jusqua)}.`], ['Paiement', nombre(s.depot_pct) ? `Dépôt de ${compte(s.depot_pct)} % à la signature, solde à la fin des travaux.` : 'À la fin des travaux.'], ['Début des travaux', `${s.debut_prevu ? dateEcrite(s.debut_prevu) : 'À convenir'}${s.client?.adresse ? `, au ${s.client.adresse}` : ''}.`]];
  if (!s.valide_jusqua) regles.shift();
  return `<article class="doc">${couverture(c, { debut: 'Votre projet,', fin: 'clair et chiffré.', pastille: `Soumission n° ${s.numero || 'à venir'}`, pour: s.client?.nom })}
    ${options.length ? section('creme', `${titre('Ajoutez', 'des options.')}<div class="d-choix" role="group" aria-label="Options"><p class="d-aide">Cochez ce que vous voulez ajouter. Prix taxes comprises.</p>${options.map(([k, l]) => `<label class="d-option"><input type="checkbox" value="${k}"${cochees.includes(k) ? ' checked' : ''}><span><b>${e(l.nom)}</b>${l.description ? `<small>${e(l.description)}</small>` : ''}</span><em>+ ${argentCents(taxes(cent(l.quantite * l.prix)).total)}</em></label>`).join('')}</div>`) : ''}
    ${section('creme', `${titre('Vos', 'travaux.')}${travaux(retenues)}${totaux(t)}${s.note ? `<div class="d-note">${enHtml(s.note)}</div>` : ''}`)}
    ${section('clair', `${titre('Conditions', 'à retenir.')}<div class="d-regles">${regles.map(([n, x]) => `<div><h3>${n}</h3><p>${e(x)}</p></div>`).join('')}</div>${s.conditions ? `<div class="d-colonnes d-conditions">${enHtml(s.conditions)}</div>` : ''}`)}
    ${signee(s.signature, 'cette soumission', preuve)}</article>`;
}

// Un extra : le changement au contrat, son prix, et ce qu'il change
export function extraHtml(x, c, { chantier = {}, client = {}, preuve = false } = {}) {
  const t = taxes(cent(x.montant));
  return `<article class="doc">${couverture(c, { debut: 'Un changement', fin: x.signature ? 'approuvé.' : 'à approuver.', pastille: `Chantier n° ${chantier.numero}`, pour: client.nom })}
    ${section('creme', `${titre('Ce qui', 's’ajoute.')}${travaux([{ nom: x.titre, description: x.description, quantite: 1, prix: x.montant }])}${totaux({ net: cent(x.montant), ...t })}<p class="d-aide">Ce montant s’ajoute au contrat${chantier.nom ? ` « ${e(chantier.nom)} »` : ''}. Le reste du contrat ne change pas.</p>`)}
    ${signee(x.signature, 'ce changement', preuve)}</article>`;
}

// Une facture. t : les montants calculés par etatFacture
export function factureHtml(f, t, c, { reglages: r = {}, chantier = null } = {}) {
  const ligne = (a, b, classe = '') => `<tr class="${classe}"><td>${a}</td><td>${b}</td></tr>`, lieu = chantier && [chantier.nom, chantier.adresse].filter(Boolean).map(e).join(', ');
  return `<article class="papier"><header><div class="papier-marque">${marque(c)}</div><div><h2>Facture</h2><p>N° ${e(f.numero)}</p></div></header>
    <div class="papier-deux"><div><small>De</small><b>${e(c.nom)}</b>${[c.adresse, c.telephone, c.courriel, c.rbq && `RBQ ${c.rbq}`].filter(Boolean).map((x) => `<p>${e(x)}</p>`).join('')}</div><div><small>À</small><b>${e(f.client?.nom || '')}</b>${[f.client?.adresse, f.client?.courriel, f.client?.telephone].filter(Boolean).map((x) => `<p>${e(x)}</p>`).join('')}</div>
      <div><small>Date</small><p>${dateEcrite(f.le)}</p></div><div><small>Payable au plus tard le</small><p>${dateEcrite(f.echeance)}</p></div></div>
    <p class="papier-objet">${TYPES_FACTURE[f.type] || 'Facture'}${lieu ? ` · ${lieu}` : ''}</p>
    <table><thead><tr><th>Description</th><th>Montant</th></tr></thead><tbody>${(f.lignes || []).map((l) => ligne(e(l.nom), argentCents(l.montant))).join('')}</tbody>
      <tfoot>${ligne('Sous-total', argentCents(t.sous))}${t.retenue ? ligne(`Retenue de ${compte(f.retenue_pct)} %, facturée plus tard`, `− ${argentCents(t.retenue)}`) : ''}${ligne(`TPS (5 %)${r.no_tps ? ` · ${e(r.no_tps)}` : ''}`, argentCents(t.tps))}${ligne(`TVQ (9,975 %)${r.no_tvq ? ` · ${e(r.no_tvq)}` : ''}`, argentCents(t.tvq))}${ligne('Total', argentCents(t.total), 'total')}${t.paye ? ligne('Payé', `− ${argentCents(t.paye)}`) + ligne('Solde à payer', argentCents(t.solde), 'total') : ''}</tfoot></table>
    ${f.note ? `<p class="papier-note">${e(f.note)}</p>` : ''}${r.paiement_texte ? `<p class="papier-note">${e(r.paiement_texte)}</p>` : ''}</article>`;
}

// Le style de l'entente, aux couleurs de l'entreprise
export function styleDocument(fonce, accent, surFonce, surAccent) {
  const peindre = (t) => t.replace(/#ffd65a|#ffe07a|#f7c733/gi, accent).replace(/#242426|#343437/gi, fonce);
  return `${peindre(STYLE_DOC)}.doc .d-prix{grid-template-columns:1fr}.doc .d-prix>div{text-align:left;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 16px}.doc .d-prix>div>*{grid-column:1}.doc .d-prix b{min-height:0}.doc .d-prix p{margin:0;font-size:.82rem;white-space:pre-line}.doc .d-prix span{grid-column:2;grid-row:1;justify-self:end;align-self:start;margin:0;color:${surFonce}}.doc .d-prix small{color:#66635a}.doc .d-option small{white-space:pre-line}.doc .d-option em{color:${surFonce}}
.doc .d-soleil{background:${fonce};color:${surFonce}}.doc .d-soleil .d-grand em{background:none;color:${accent}}.doc .d-soleil .d-pastille{background:${accent};color:${surAccent}}.doc .d-soleil .d-trait{background:${accent}}.doc .d-marque img{width:auto;max-width:190px;height:auto;max-height:84px;object-fit:contain}.doc .d-marque b{font-size:1.2rem}
.doc .d-regles{display:grid;gap:16px 28px;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}.doc .d-regles h3{font-size:.9rem;margin:0 0 .15em}.doc .d-regles p{margin:0;font-size:.88rem}.doc .d-conditions{margin-top:22px;padding-top:16px;border-top:1px solid #e4dec9;font-size:.8rem}.doc .d-conditions>:first-child{margin-top:0}
.doc .d-depot{font-weight:600}.doc .d-note{margin-top:14px}.doc .d-signature{display:block;width:min(320px,100%);height:auto;background:#fff;border-radius:18px;margin-top:10px}.doc .d-preuve{font-size:.72rem;color:#66635a;word-break:break-word}`;
}
