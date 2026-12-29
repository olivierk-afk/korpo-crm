// Factures : dépôt, avancement, solde, retenue ; paiements ; comptes à recevoir ; impression.
import { ymd, plusJours, dateCourte, midi, argent, argentCents, nombre, cent, somme, TYPES_FACTURE, ETATS_FACTURE, etatFacture, totauxSoumission, totauxFacture, lignesFinales, ajusterDeductions, estDepot, estRabaisAccorde , sansNumeros } from './calcul.js';
import { $, e, dire, confirmer, essayer, formulaire, replier, peindre, vide, kpi, barre, boutonRetour } from './outils.js';
import { S, garder, retirer, relire, creerNumerote, chantierDe, soumissionDe, factureDe, nomChantier, bilan, argentDe, dans, provisoire } from './donnees.js';
import { factureHtml, dateEcrite } from './doc/documents.js';
import { ouvrirComptable } from './comptable.js';
import { blocSuivi, envoyer, lien, resumeSuivi } from './envois.js';
import { carteVirements, gesteVirement } from './virements.js';
import { blocQb, suivreQb } from './quickbooks.js';

export const tables = ['factures', 'paiements', 'chantiers', 'budgets', 'extras', 'depenses', 'heures', 'taux', 'employes', 'soumissions', 'suivis', 'quickbooks', 'virements'];
const zone = $('p-factures');
let outils = {}, ouverte = null, filtre = 'toutes', recherche = '';
export const etatDe = (f) => etatFacture(f, dans('paiements', 'facture_id', f.id));
const TEINTE = { payee: 'bon', retard: 'grave', partielle: 'attention', envoyee: 'attention' };
const pastille = (t, f) => (f && provisoire(f) ? '<span class="etat">Provisoire</span>' : `<span class="etat ${TEINTE[t.etat] || ''}">${ETATS_FACTURE[t.etat]}${t.retard ? ` de ${t.retard} j` : ''}</span>`);
const MOYENS = ['Virement', 'Chèque', 'Comptant', 'Carte', 'Autre'];
const FILTRES = [['toutes', 'Toutes', () => true], ['brouillon', 'À envoyer', (t, f) => t.etat === 'brouillon' && !provisoire(f)], ['recevoir', 'À recevoir', (t) => ['envoyee', 'partielle', 'retard'].includes(t.etat)], ['retard', 'En retard', (t) => t.etat === 'retard'], ['payee', 'Payées', (t) => t.etat === 'payee']];
export const ligneFacture = (f) => { const t = etatDe(f); return `<button type="button" class="doc-lien rangee" data-facture="${e(f.id)}"><span><b>${TYPES_FACTURE[f.type] || 'Facture'} · n° ${e(f.numero)}</b><small>${dateCourte(f.le)} ${pastille(t, f)}</small></span><strong>${argentCents(t.total)}</strong></button>`; };

// ---------- Ce qui est dû, et ce qui est fait mais pas encore facturé ----------
export function comptes() {
  const dues = S.factures.map((f) => ({ f, ...etatDe(f) })).filter((x) => ['envoyee', 'partielle', 'retard'].includes(x.etat)), mois = ymd().slice(0, 7);
  const tranche = (de, a) => cent(somme(dues.filter((x) => x.retard >= de && x.retard <= a), 'solde'));
  const aFacturer = S.chantiers.filter((c) => !['annule', 'a_planifier', 'planifie'].includes(c.statut)).map((c) => { const b = bilan(c), a = argentDe(c, b); return { c, montant: cent(b.revenu * b.avance / 100 - a.facture), retenue: c.statut === 'termine' ? a.retenue : 0 }; }).filter((x) => x.montant >= 1).sort((a, b) => b.montant - a.montant);
  return { dues, recevoir: cent(somme(dues, 'solde')), retard: cent(somme(dues.filter((x) => x.retard), 'solde')), nbRetard: dues.filter((x) => x.retard).length, encaisse: cent(somme(S.paiements.filter((p) => p.le.slice(0, 7) === mois), 'montant')), aFacturer,
    tranches: [['À jour', tranche(0, 0)], ['1 à 30 jours', tranche(1, 30)], ['31 à 60 jours', tranche(31, 60)], ['61 à 90 jours', tranche(61, 90)], ['Plus de 90 jours', tranche(91, 1e9)]] };
}

export function dessiner() {
  const f = ouverte && factureDe(ouverte);
  if (f) return peindre(zone, page(f));
  ouverte = null;
  const a = comptes(), q = recherche.toLowerCase(), toutes = S.factures.map((x) => [x, etatDe(x)]), garde = FILTRES.find(([c]) => c === filtre)[2], foyer = document.activeElement?.id === 'facture-recherche';
  const vues = toutes.filter(([x, t]) => garde(t, x) && (!q || `${x.numero} ${x.client?.nom} ${nomChantier(chantierDe(x.chantier_id))}`.toLowerCase().includes(q))).sort((x, y) => y[0].numero - x[0].numero), max = Math.max(1, ...a.tranches.map(([, m]) => m));
  // Rien encore : une phrase et un bouton, sans tableaux pleins de zéros
  if (!S.factures.length && !a.aFacturer.length) return peindre(zone, `<div class="tete"><div><h1>Factures</h1><p>Ce que vos clients vous doivent</p></div></div>
    <div class="ui-card">${vide('Aucune facture pour le moment. Elle se remplit toute seule à partir d’un chantier ou d’une soumission acceptée.', '<button type="button" class="ui-btn ui-btn-primary" data-nouvelle>+ Faire ma première facture</button>')}</div>${carteVirements()}`);
  peindre(zone, `<div class="tete"><div><h1>Factures</h1><p>${argentCents(a.recevoir)} à recevoir, taxes comprises</p></div><button type="button" class="ui-btn ui-btn-outline" data-comptable>Pour mon comptable</button><button type="button" class="ui-btn ui-btn-primary" data-nouvelle>+ Nouvelle facture</button></div>
    <div class="kx-kpis">${kpi('À recevoir', argent(a.recevoir), `${a.dues.length} facture${a.dues.length > 1 ? 's' : ''}`, 'nuit')}${kpi('En retard', `<span class="${a.retard ? 'mal' : ''}">${argent(a.retard)}</span>`, a.nbRetard ? `${a.nbRetard} à relancer` : 'Rien en retard')}${kpi('Encaissé ce mois-ci', argent(a.encaisse), 'taxes comprises')}${kpi('Fait, pas encore facturé', argent(somme(a.aFacturer, 'montant')), 'avant taxes')}</div>
    ${carteVirements()}<div class="deux-colonnes"><section class="ui-card"><div class="filtres"><div class="pastilles">${FILTRES.map(([c, n, g]) => `<button type="button" data-filtre="${c}" aria-pressed="${c === filtre}">${n} (${toutes.filter(([x, t]) => g(t, x)).length})</button>`).join('')}</div><input id="facture-recherche" type="search" class="ui-input" placeholder="Client ou numéro" aria-label="Chercher une facture" value="${e(recherche)}"></div>
      ${vues.length ? `<div class="table-tour"><table class="ui-table"><thead><tr><th>Client et chantier</th><th>N°</th><th>Échéance</th><th>Total</th><th>Solde</th><th>État</th></tr></thead><tbody>${vues.map(([x, t]) => `<tr data-ouvrir="${e(x.id)}" tabindex="0"><td><b>${e(x.client?.nom || 'Sans nom')}</b><small class="sous">${TYPES_FACTURE[x.type] || ''} · ${e(nomChantier(chantierDe(x.chantier_id)))}</small></td><td>${e(x.numero)}</td><td>${dateCourte(x.echeance)}</td><td>${argentCents(t.total)}</td><td>${['brouillon', 'annulee'].includes(t.etat) ? '—' : argentCents(t.solde)}</td><td>${pastille(t, x)}</td></tr>`).join('')}</tbody></table></div>` : vide(S.factures.length ? 'Aucune facture ne correspond.' : 'Aucune facture. Un dépôt, une facture à l’avancement ou un solde se crée en quelques secondes depuis un chantier.')}</section>
    <aside class="pile"><section class="ui-card"><h2 class="ui-title">Âge des comptes</h2>${a.tranches.map(([n, m]) => `<div class="ligne-barre"><span>${n}</span><b>${argent(m)}</b>${barre((m / max) * 100, `${n} : ${argent(m)}`, m > 0 && n !== 'À jour')}</div>`).join('')}</section>
      <section class="ui-card"><h2 class="ui-title">À facturer maintenant</h2><p class="aide">Travaux exécutés selon l’avancement, moins ce qui est déjà facturé.</p>${a.aFacturer.slice(0, 8).map((x) => `<button type="button" class="doc-lien rangee" data-facturer="${e(x.c.id)}"><span><b>${e(nomChantier(x.c))}</b><small>${x.c.statut === 'termine' ? 'terminé' : `avancement ${Number(x.c.avancement) || 0} %`}</small></span><strong>${argent(x.montant)}</strong></button>`).join('') || '<p class="aide">Tout est facturé.</p>'}</section></aside></div>`);
  if (foyer) { const r = $('facture-recherche'); r.focus(); r.setSelectionRange(r.value.length, r.value.length); }
}
export function ouvrir(id) { ouverte = id; }

// ---------- Une facture ----------

function page(f) {
  const t = etatDe(f), paiements = [...dans('paiements', 'facture_id', f.id)].sort((a, b) => b.le.localeCompare(a.le)), active = ['envoyee', 'partielle', 'retard'].includes(t.etat), c = chantierDe(f.chantier_id), attente = provisoire(f), manque = !S.reglages.no_tps || !S.reglages.no_tvq;
  return `<div class="kx-pipe-entete no-print">${boutonRetour('Factures')}<div><h2>Facture n° ${e(f.numero)}</h2><p>${e(f.client?.nom || '')} · ${TYPES_FACTURE[f.type]}</p></div>${pastille(t, f)}<button type="button" class="ui-btn ui-btn-outline" data-action="imprimer">Imprimer ou PDF</button>${attente ? '<button type="button" class="ui-btn ui-btn-primary" data-action="chantier">Ouvrir le chantier</button>' : t.etat === 'brouillon' ? '<button type="button" class="ui-btn ui-btn-outline" data-action="modifier">Modifier</button><button type="button" class="ui-btn ui-btn-primary" data-action="envoyer">Envoyer au client</button>' : active ? '<button type="button" class="ui-btn ui-btn-primary" data-action="payer">Inscrire un paiement</button>' : ''}${active && !['depot', 'retenue'].includes(f.type) && t.solde > 0 ? '<button type="button" class="ui-btn ui-btn-outline" data-action="rabais">Accorder un rabais</button>' : ''}${f.type === 'depot' && active && !t.paye ? '<button type="button" class="ui-btn ui-btn-outline" data-action="demander">Demander le dépôt</button>' : ''}</div>
    <div class="deux-colonnes"><div>${factureHtml(f, t, S.compagnie, { reglages: { ...S.reglages, conditions: soumissionDe(c?.soumission_id)?.conditions || S.reglages.conditions }, chantier: c && { nom: nomChantier(c), adresse: c.adresse } })}</div><aside class="pile no-print">
      <section class="ui-card nuit"><div class="rang gros"><span>Solde</span><b>${argentCents(t.etat === 'brouillon' ? t.total : t.solde)}</b></div><div class="rang"><span>Total avec taxes</span><b>${argentCents(t.total)}</b></div><div class="rang"><span>Déjà payé</span><b>${argentCents(t.paye)}</b></div>${t.retard ? `<p>En retard de ${t.retard} jour${t.retard > 1 ? 's' : ''}</p>` : ''}</section>
      ${attente ? '<section class="ui-card"><h2 class="ui-title">Provisoire</h2><p class="aide">Le dépôt est déjà déduit. Quand les travaux seront finis, cette facture se mettra à jour avec les extras, puis vous pourrez l’envoyer.</p></section>' : ''}
      ${t.etat === 'brouillon' && manque ? '<section class="ui-card"><p class="aide">Vos numéros de TPS et de TVQ manquent. Ajoutez-les dans « Réglages » : ils s’impriment sur la facture.</p></section>' : ''}
      ${blocSuivi('facture', f)}
      <section class="ui-card"><h2 class="ui-title">Paiements</h2>${paiements.map((p) => `<button type="button" class="doc-lien rangee" data-paiement="${e(p.id)}"><span><b>${e(p.moyen)}</b><small>${dateEcrite(p.le)}${p.note ? ` · ${e(p.note)}` : ''}</small></span><strong>${argentCents(p.montant)}</strong></button>`).join('') || '<p class="aide">Aucun paiement inscrit.</p>'}</section>
      ${blocQb(f)}
      <div class="actions-soum">${active ? '<button type="button" class="ui-btn ui-btn-outline" data-action="relancer">Relancer par courriel</button><button type="button" class="ui-btn ui-btn-outline" data-action="lien">Copier le lien du client</button>' : ''}${t.etat === 'brouillon' && !attente ? '<button type="button" class="ui-btn ui-btn-outline" data-action="lien">Obtenir un lien</button><button type="button" class="ui-btn ui-btn-outline" data-action="remise">Marquer comme envoyée</button>' : ''}${c && !attente ? '<button type="button" class="ui-btn ui-btn-outline" data-action="chantier">Ouvrir le chantier</button>' : ''}${t.etat === 'brouillon' ? '<button type="button" class="ui-btn ui-btn-ghost" data-action="supprimer">Supprimer ce brouillon</button>' : t.etat !== 'annulee' && !t.paye ? '<button type="button" class="ui-btn ui-btn-ghost" data-action="annuler">Annuler la facture</button>' : ''}</div></aside></div>`;
}

// ---------- Le dépôt, puis la facture finale ----------
// Le dépôt prévu par la soumission, ou celui déjà facturé. Montants taxes comprises.
export function depotDe(c) {
  const f = [...dans('factures', 'chantier_id', c.id)].filter((x) => x.type === 'depot' && x.statut !== 'annulee').sort((a, b) => a.numero - b.numero)[0] || null, s = soumissionDe(c.soumission_id);
  if (!f) {
    const ids = dans('factures', 'chantier_id', c.id).filter((x) => x.statut !== 'annulee').map((x) => x.id), montant = s ? totauxSoumission(s).depot : 0, paye = cent(somme(S.paiements.filter((p) => ids.includes(p.facture_id) && estDepot(p)), 'montant'));
    return { f, montant, paye, recu: montant > 0 && paye >= montant - 0.02 };
  }
  const t = etatDe(f);
  return { f, montant: t.total, paye: t.paye, recu: t.solde <= 0 };
}
export const lignesSolde = (c, sans = null) => lignesFinales({ contrat: nombre(dans('budgets', 'chantier_id', c.id)[0]?.contrat), soumission: soumissionDe(c.soumission_id), extras: dans('extras', 'chantier_id', c.id), factures: dans('factures', 'chantier_id', c.id).filter((f) => f.id !== sans), payee: (f) => etatDe(f).etat === 'payee' });
// La facture finale pas encore envoyée : on la remet à jour au lieu d'en créer une deuxième
export const finaleEnPreparation = (c) => dans('factures', 'chantier_id', c.id).find((f) => f.type === 'finale' && f.statut === 'brouillon') || null;
// Un chantier garde un seul numéro : les dépôts et les extras vont sur la même facture, même déjà envoyée
export const factureDuChantier = (c) => finaleEnPreparation(c) || dans('factures', 'chantier_id', c.id).filter((f) => f.type === 'finale' && f.statut !== 'annulee').sort((a, b) => b.numero - a.numero)[0] || null;
// Déjà envoyée : ses lignes restent telles quelles, on ajoute seulement ce qui manque
function completer(f, calculees) {
  const lignes = [...(f.lignes || [])];
  for (const l of calculees) if (l.nom.startsWith('Extra : ') && !lignes.some((x) => x.nom === l.nom && Math.abs(x.montant - l.montant) < 0.01)) lignes.push(l);
  const manque = cent(somme(calculees, 'montant') - somme(lignes.filter((l) => !estRabaisAccorde(l)), 'montant'));
  if (manque >= 0.01) lignes.push({ nom: 'Autres travaux ajoutés', montant: manque });
  return lignes;
}
const sommeLignes = (lignes) => cent(somme(lignes, 'montant'));
const retenueDe = (c) => nombre(dans('budgets', 'chantier_id', c.id)[0]?.retenue);
// Ce que donnera la facture finale, selon que le dépôt a été payé ou non
export function apercuSolde(c, depotPaye, recu) {
  const d = depotDe(c), sans = factureDuChantier(c)?.id, lignes = lignesFinales({ contrat: nombre(dans('budgets', 'chantier_id', c.id)[0]?.contrat), soumission: soumissionDe(c.soumission_id), extras: dans('extras', 'chantier_id', c.id), factures: dans('factures', 'chantier_id', c.id).filter((f) => f.id !== sans && !(depotPaye === false && !d.paye && f.id === d.f?.id)), payee: (f) => etatDe(f).etat === 'payee' || (depotPaye && f.id === d.f?.id) });
  // Le dépôt sans facture à lui est un paiement : on le soustrait après les taxes, au montant exact reçu
  return { lignes, verse: d.f ? 0 : d.paye || (depotPaye ? nombre(recu) : 0), ...totauxFacture({ lignes, retenue_pct: retenueDe(c), sans_taxes: sansNumeros(S.reglages) }) };
}
// Le dépôt ne crée pas de facture à lui : il s’inscrit comme paiement sur la facture finale, gardée en préparation
export async function factureDuDepot(c) {
  await relire('factures', 'paiements');
  return finaleEnPreparation(c) || (await facturerSolde(c)) || dans('factures', 'chantier_id', c.id).find((f) => f.statut !== 'annulee' && etatDe(f).solde > 0) || null;
}
export async function inscrireDepot(c, { montant, le, moyen }) {
  const f = await factureDuDepot(c);
  if (!f) throw Object.assign(new Error('Il n’y a plus rien à payer sur ce chantier.'), { code: 'P0001' });
  const solde = etatDe(f).solde, recu = cent(montant);
  if (solde > 0) await garder('paiements', { facture_id: f.id, montant: Math.min(recu, solde), le, moyen, note: 'Dépôt' });
  if (f.statut !== 'brouillon') suivreQb(f.id);
}
export async function depotNonPaye(c) {
  const { f, paye } = depotDe(c);
  if (!f || paye) return;
  await garder('factures', { id: f.id, statut: 'annulee' });
  suivreQb(f.id);
}
// Une autre facture du chantier a changé : la facture finale en préparation déduit le bon montant
export async function suivreFinale(id) { const c = chantierDe(id); if (c && c.statut !== 'annule' && finaleEnPreparation(c)) await facturerSolde(c, true); }
// suivre : les travaux sont finis et la facture a pu être corrigée à la main, seules les déductions changent
export async function facturerSolde(c, suivre = false) {
  await relire('factures', 'paiements', 'extras', 'budgets');
  const deja = factureDuChantier(c), calculees = lignesSolde(c, deja?.id), lignes = suivre && deja && !provisoire(deja, c) ? ajusterDeductions(deja.lignes || [], calculees) : calculees;
  if (deja && deja.statut !== 'brouillon') {
    const plus = completer(deja, calculees);
    if (sommeLignes(plus) - sommeLignes(deja.lignes || []) < 0.01) return deja;
    // Elle était payée : le nouveau montant a droit à un nouveau délai
    const delai = etatDe(deja).solde > 0 ? {} : { echeance: plusJours(ymd(), nombre(S.reglages.delai_paiement ?? 30)) };
    const f = await garder('factures', { id: deja.id, lignes: plus, ...delai });
    suivreQb(deja.id);
    return f;
  }
  if (deja) {
    if (sommeLignes(lignes) < 0.01) { if (etatDe(deja).paye) return deja; await retirer('factures', deja.id); return null; }
    const change = Math.abs(sommeLignes(lignes) - sommeLignes(deja.lignes)) >= 0.01, dates = c.statut === 'termine' && provisoire(deja, c) ? { le: ymd(), echeance: plusJours(ymd(), nombre(S.reglages.delai_paiement ?? 30)), retenue_pct: retenueDe(c) } : null;
    return change || dates ? garder('factures', { id: deja.id, ...(change ? { lignes } : {}), ...dates }) : deja;
  }
  if (sommeLignes(lignes) < 0.01) return null;
  return creerNumerote('factures', { chantier_id: c.id, type: 'finale', client: { ...c.client, adresse: c.adresse }, lignes, retenue_pct: retenueDe(c), le: ymd(), echeance: plusJours(ymd(), nombre(S.reglages.delai_paiement ?? 30)), note: '', statut: 'brouillon' }, 3000);
}
export function recevoirDepot(c, apres) {
  const d = depotDe(c), reste = cent(d.montant - d.paye);
  formulaire({ titre: 'Dépôt reçu', bouton: 'Inscrire le dépôt', aide: 'Il sera déduit tout seul de la facture finale.', champs: [[{ type: 'nombre', nom: 'montant', titre: 'Montant reçu, taxes comprises ($)', valeur: reste || '', requis: true }, champsDepot(ymd())[0]], champsDepot(ymd())[1]],
    envoyer: async (v) => {
      const fin = finaleEnPreparation(c), max = d.f ? reste : fin ? etatDe(fin).solde : cent(totauxFacture({ lignes: lignesSolde(c), retenue_pct: retenueDe(c), sans_taxes: sansNumeros(S.reglages) }).total);
      if (!nombre(v.montant) || v.montant > max + 0.005) { dire(`Le dépôt doit être entre 0,01 $ et ${argentCents(max)}.`, 'error'); return false; }
      await inscrireDepot(c, { montant: v.montant, le: v.depot_le, moyen: v.depot_moyen });
      dire('Dépôt inscrit. Il sera déduit de la facture finale.'); apres?.();
    } });
}
export const champsDepot = (le) => [{ type: 'date', nom: 'depot_le', titre: 'Reçu le', valeur: le, requis: true }, { type: 'pastilles', nom: 'depot_moyen', titre: 'Moyen', options: MOYENS.map((m) => [m, m]), valeur: 'Virement' }];
// Où en est l'argent d'un chantier terminé
export function etapeArgent(c, b = bilan(c)) {
  if (!(b.revenu > 0)) return { etat: 'sans_prix' };
  const a = argentDe(c, b), liste = [...dans('factures', 'chantier_id', c.id)].sort((x, y) => y.numero - x.numero).map((f) => ({ f, ...etatDe(f) }));
  if (a.reste >= 0.01) return { etat: 'a_facturer', montant: a.reste };
  const brouillon = liste.find((x) => x.etat === 'brouillon'), dues = liste.filter((x) => ['envoyee', 'partielle', 'retard'].includes(x.etat));
  if (brouillon) return { etat: 'a_envoyer', f: brouillon.f, montant: brouillon.solde };
  if (dues.length) return { etat: 'a_recevoir', f: dues[0].f, montant: cent(somme(dues, 'solde')), retard: dues.some((x) => x.retard), nb: dues.length };
  return a.retenue >= 0.01 ? { etat: 'retenue', montant: a.retenue } : { etat: 'paye' };
}

// ---------- Préparer : le montant se propose tout seul ----------
export function proposer(c, type) {
  const b = bilan(c), a = argentDe(c, b), depot = pctDepot(c), retenue = nombre(dans('budgets', 'chantier_id', c.id)[0]?.retenue);
  return { depot: { nom: `Dépôt de ${depot.toLocaleString('fr-CA')} % à la signature`, montant: Math.min(a.reste, cent(b.revenu * depot / 100)), retenue: 0 }, progressive: { nom: `Travaux exécutés à ${b.avance} %, moins les montants déjà facturés`, montant: Math.max(0, cent(b.revenu * b.avance / 100 - a.facture)), retenue },
    finale: { nom: 'Solde du contrat et des extras acceptés', montant: a.reste, retenue }, retenue: { nom: 'Libération de la retenue', montant: a.retenue, retenue: 0 } }[type];
}
const pctDepot = (c) => nombre(soumissionDe(c.soumission_id)?.depot_pct ?? S.reglages.depot ?? 15);
// Sans dépôt au contrat : ce qui est exécuté, sinon le solde
const typeProbable = (c) => { const a = argentDe(c); return !a.facture && c.statut !== 'termine' ? (bilan(c).avance > 0 ? 'progressive' : 'finale') : c.statut === 'termine' ? (a.reste > 0 ? 'finale' : a.retenue > 0 ? 'retenue' : 'finale') : 'progressive'; };
export function nouvelleFacture(chantier = null) {
  const choix = S.chantiers.filter((c) => c.statut !== 'annule').sort((a, b) => b.numero - a.numero);
  if (!choix.length) return dire('Créez d’abord un chantier : la facture en part.', 'error');
  const c0 = chantierDe(chantier) || choix[0], type = typeProbable(c0), p = proposer(c0, type);
  let form;
  const remplir = (choisirType) => {
    const c = chantierDe(form.elements.chantier_id.value);
    if (choisirType) form.querySelector(`[name=type][value=${typeProbable(c)}]`).checked = true;
    const s = proposer(c, form.elements.type.value), a = argentDe(c);
    // La retenue ne se propose que s'il y en a une à libérer
    form.querySelector('[name=type][value=retenue]').closest('label').hidden = !(a.retenue > 0 || form.elements.type.value === 'retenue');
    form.elements.nom.value = s.nom; form.elements.montant.value = s.montant; form.elements.retenue_pct.value = s.retenue || '';
    form.querySelector('.resume').textContent = `Contrat et extras : ${argent(bilan(c).revenu)} · déjà facturé : ${argent(a.facture)} · reste : ${argent(a.reste)}${a.retenue ? ` · retenue à libérer : ${argent(a.retenue)}` : ''}`;
  };
  formulaire({ titre: 'Nouvelle facture', bouton: 'Créer la facture',
    champs: [{ type: 'liste', nom: 'chantier_id', titre: 'Chantier', options: choix.map((c) => [c.id, `${nomChantier(c)} · n° ${c.numero}`]), valeur: c0.id }, { html: '<p class="resume"></p>' }, { type: 'pastilles', nom: 'type', titre: 'Quoi facturer', options: Object.entries({ ...TYPES_FACTURE, depot: undefined, progressive: 'Travaux en cours', finale: 'Solde final' }).filter(([, nom]) => nom), valeur: type }, { nom: 'nom', titre: 'Description', valeur: p.nom, requis: true },
      [{ type: 'nombre', nom: 'montant', titre: 'Montant avant taxes ($)', valeur: p.montant, requis: true }, { type: 'nombre', nom: 'retenue_pct', titre: 'Retenue (%)', max: 100, valeur: p.retenue || '' }], [{ type: 'date', nom: 'le', titre: 'Date', valeur: ymd() }, { type: 'date', nom: 'echeance', titre: 'Échéance', valeur: plusJours(ymd(), nombre(S.reglages.delai_paiement ?? 30)) }], { type: 'texte', nom: 'note', titre: 'Note', lignes: 2 }],
    pret: (f) => { form = f; remplir(false); replier(f, ['retenue_pct', 'le', 'note'], nombre(p.retenue) > 0); f.addEventListener('change', (ev) => { if (ev.target.name === 'chantier_id') remplir(true); if (ev.target.name === 'type') remplir(false); }); },
    envoyer: async (v) => {
      const c = chantierDe(v.chantier_id), a = argentDe(c), disponible = v.type === 'retenue' ? a.retenue : a.reste;
      if (!nombre(v.montant)) { dire('Le montant doit être plus grand que zéro.', 'error'); return false; }
      if (v.montant > disponible + 0.01 && !(await confirmer('Plus que ce qui reste ?', `Il reste ${argentCents(disponible)} ${v.type === 'retenue' ? 'de retenue' : 'à facturer'} sur ce chantier. Pour des travaux ajoutés, inscrivez plutôt un extra accepté.`, 'Facturer quand même'))) return false;
      // Le chantier a déjà sa facture envoyée : on la complète, sans nouveau numéro
      const envoyee = v.type === 'finale' && factureDuChantier(c);
      if (envoyee && envoyee.statut !== 'brouillon') { await facturerSolde(c); dire(`La facture n° ${envoyee.numero} est celle de ce chantier. Vérifiez-la, puis renvoyez-la.`); outils.ouvrir('facture', envoyee.id); return; }
      // La facture finale déjà en préparation est reprise : jamais deux
      const prete = v.type === 'finale' && finaleEnPreparation(c);
      // Un dépôt y est déjà inscrit : on la garde, on ne la remplace pas
      if (prete && etatDe(prete).paye) { dire('La facture finale est déjà prête, avec le dépôt inscrit.'); outils.ouvrir('facture', prete.id); return; }
      if (prete) await retirer('factures', prete.id);
      const f = await creerNumerote('factures', { chantier_id: c.id, type: v.type, client: { ...c.client, adresse: c.adresse }, lignes: v.type === 'finale' && Math.abs(v.montant - a.reste) < 0.01 && v.nom === proposer(c, 'finale').nom ? lignesSolde(c) : [{ nom: v.nom, montant: cent(v.montant) }], retenue_pct: nombre(v.retenue_pct), le: v.le, echeance: v.echeance, note: v.note, statut: 'brouillon' }, 3000);
      if (v.type !== 'finale' && finaleEnPreparation(c)) await facturerSolde(c);
      dire('Facture créée. Vérifiez-la avant de l’envoyer.');
      outils.ouvrir('facture', f.id);
    } });
}
const rangLigne = (l = {}, k = '') => `<div class="ligne-f" data-rang="${k}"><input aria-label="Description" maxlength="200" value="${e(l.nom || '')}"><input type="number" step="any" inputmode="decimal" aria-label="Montant" value="${e(l.montant ?? '')}"><button type="button" aria-label="Retirer la ligne">✕</button></div>`;
function modifier(f) {
  let form;
  formulaire({ titre: `Facture n° ${f.numero}`, champs: [[{ nom: 'client', titre: 'Client', valeur: f.client?.nom, requis: true }, { nom: 'courriel', titre: 'Courriel', type: 'email', valeur: f.client?.courriel }], { nom: 'adresse_client', titre: 'Adresse', valeur: f.client?.adresse }, { html: `<fieldset class="lignes-f"><legend>Lignes, avant taxes</legend>${(f.lignes || []).map((l, k) => rangLigne(l, k)).join('')}<button type="button" data-plus>+ Ligne</button></fieldset>` }, { type: 'nombre', nom: 'retenue_pct', titre: 'Retenue (%)', max: 100, valeur: f.retenue_pct || '' }, [{ type: 'date', nom: 'le', titre: 'Date', valeur: f.le }, { type: 'date', nom: 'echeance', titre: 'Échéance', valeur: f.echeance }], { type: 'texte', nom: 'note', titre: 'Note', lignes: 2, valeur: f.note }],
    pret: (x) => { form = x; x.querySelector('.lignes-f').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; if ('plus' in b.dataset) b.insertAdjacentHTML('beforebegin', rangLigne()); else b.closest('.ligne-f').remove(); }); },
    envoyer: async (v) => {
      const lignes = [...form.querySelectorAll('.ligne-f')].map((l) => { const [nom, montant] = l.querySelectorAll('input'); const avant = f.lignes?.[l.dataset.rang || -1] || {}, m = cent(Number(montant.value) || 0); return { ...(avant.description ? { description: avant.description } : {}), ...(avant.quantite && avant.montant === m ? { quantite: avant.quantite, prix: avant.prix } : {}), nom: nom.value.trim(), montant: m }; }).filter((l) => l.nom || l.montant);
      if (!lignes.length || somme(lignes, 'montant') <= 0) { dire('Le total doit être plus grand que zéro.', 'error'); return false; }
      const avant = totauxFacture(f).sous;
      await garder('factures', { id: f.id, client: { ...f.client, nom: v.client, courriel: v.courriel, adresse: v.adresse_client }, lignes, retenue_pct: nombre(v.retenue_pct), le: v.le, echeance: v.echeance, note: v.note });
      if (f.type !== 'finale' && Math.abs(avant - sommeLignes(lignes)) >= 0.01) await suivreFinale(f.chantier_id);
      dessiner(); dire('Facture modifiée.');
    } });
}
// Une facture encore en brouillon est déjà déduite de la finale : si elle ne part jamais, son montant n'est jamais demandé au client
async function rienOublie(f) {
  const l = f.type !== 'finale' ? [] : dans('factures', 'chantier_id', f.chantier_id).filter((x) => x.id !== f.id && x.statut === 'brouillon' && x.type !== 'retenue');
  return !l.length || confirmer('Une facture n’est pas partie', `${l.map((x) => `La facture n° ${x.numero}, de ${argentCents(totauxFacture(x).total)},`).join(' ')} n’a pas été envoyée, mais son montant est déjà déduit de celle-ci. Envoyez-la aussi, ou supprimez-la pour que son montant revienne ici.`, 'Envoyer celle-ci quand même');
}
// Le rabais s’ajoute en ligne sur la même facture : les travaux et les extras signés restent affichés tels quels
function rabais(f) {
  const t = etatDe(f), travaux = cent(somme((f.lignes || []).filter((l) => l.montant > 0), 'montant')), facteur = totauxFacture({ lignes: [{ montant: 1000 }], sans_taxes: f.sans_taxes }).total / 1000;
  formulaire({ titre: `Rabais sur la facture n° ${f.numero}`, bouton: 'Accorder le rabais', aide: `Solde à payer : ${argentCents(t.solde)}. La facture garde son numéro ; renvoyez-la ensuite au client.`,
    champs: [[{ type: 'nombre', nom: 'valeur', titre: 'Rabais', requis: true }, { type: 'pastilles', nom: 'unite', titre: 'En', options: [['avant', '$ avant taxes'], ['avec', '$ taxes comprises'], ['pct', '% des travaux']], valeur: 'avant' }], { nom: 'raison', titre: 'Raison, visible par le client', exemple: 'Entente à la fin des travaux' }],
    envoyer: async (v) => {
      const n = nombre(v.valeur), montant = cent(v.unite === 'pct' ? (travaux * n) / 100 : v.unite === 'avec' ? n / facteur : n);
      const raison = String(v.raison || '').trim(), lignes = [...(f.lignes || []), { nom: `Rabais accordé${raison ? ` : ${raison}` : ''}`.slice(0, 200), montant: -montant }];
      const apres = totauxFacture({ ...f, lignes });
      if (!(montant > 0) || apres.total <= 0 || apres.total < t.paye - 0.005) { dire(`Ce rabais ne passe pas : la facture ne peut pas descendre sous ${argentCents(t.paye)} déjà payé${t.paye ? '' : ', ni à zéro'}.`, 'error'); return false; }
      if (!(await confirmer('Accorder ce rabais ?', `La facture n° ${f.numero} passe de ${argentCents(t.total)} à ${argentCents(apres.total)}. Un rabais accordé ne se retire plus.`, 'Accorder le rabais'))) return false;
      await garder('factures', { id: f.id, lignes });
      suivreQb(f.id); dessiner(); dire(`Rabais accordé. Renvoyez la facture n° ${f.numero} au client.`);
    } });
}
const actions = {
  imprimer: () => print(), modifier, rabais,
  envoyer: async (f) => { if (await rienOublie(f)) envoyer('facture', f.id); }, relancer: (f) => envoyer('facture', f.id, 'relance'), lien: async (f) => { if (f.statut !== 'brouillon' || (await rienOublie(f))) await essayer(() => lien('facture', f.id)); },
  remise: async (f) => { if ((await rienOublie(f)) && await confirmer('Marquer comme envoyée ?', 'Pour une facture remise en main propre ou envoyée autrement. Aucun courriel ne part, et elle ne se modifie plus.', 'Marquer comme envoyée')) essayer(async () => { await garder('factures', { id: f.id, statut: 'envoyee', envoyee_le: new Date().toISOString() }); dessiner(); dire('Facture envoyée : elle compte dans vos comptes à recevoir.'); suivreQb(f.id); }); },
  demander: (f) => outils.demanderDepot({ chantier: chantierDe(f.chantier_id) }),
  payer: (f, p = null) => { const t = etatDe(f); formulaire({ titre: 'Paiement reçu', champs: [{ type: 'nombre', nom: 'montant', titre: 'Montant ($)', valeur: p ? p.montant : t.solde, requis: true }, { type: 'date', nom: 'le', titre: 'Reçu le', valeur: p?.le || ymd() }, { type: 'pastilles', nom: 'moyen', titre: 'Moyen', options: MOYENS.map((m) => [m, m]), valeur: p?.moyen || 'Virement' }, { nom: 'note', titre: 'Note', valeur: p?.note, exemple: 'Numéro du chèque ou de confirmation' }],
    envoyer: async (v) => {
      const max = cent(t.solde + nombre(p?.montant));
      if (!nombre(v.montant) || v.montant > max + 0.005) { dire(`Le paiement doit être entre 0,01 $ et ${argentCents(max)}.`, 'error'); return false; }
      const depot = f.type === 'depot' && chantierDe(f.chantier_id);
      await garder('paiements', { ...(p ? { id: p.id } : { facture_id: f.id }), montant: cent(v.montant), le: v.le, moyen: v.moyen, note: v.note });
      dessiner(); dire(etatDe(factureDe(f.id)).etat === 'payee' ? 'Facture payée au complet.' : 'Paiement inscrit.');
      if (depot && depot.statut !== 'annule') await facturerSolde(depot, true);
      suivreQb(f.id);
    },
    retirer: p && (async () => { await retirer('paiements', p.id); dessiner(); dire('Paiement retiré.'); suivreQb(f.id); }) }); },
  chantier: (f) => outils.ouvrirChantier(f.chantier_id),
  supprimer: async (f) => { if (etatDe(f).paye) return dire('Un paiement est inscrit sur cette facture : retirez-le d’abord.', 'error'); if (await confirmer('Supprimer ce brouillon ?', `La facture n° ${f.numero} n’a pas été envoyée. Elle sera supprimée pour de bon.`)) essayer(async () => { await retirer('factures', f.id); if (f.type !== 'finale') await suivreFinale(f.chantier_id); outils.aller('p-factures'); }, 'Rien n’a été supprimé.'); },
  annuler: async (f) => { if (await confirmer('Annuler cette facture ?', `La facture n° ${f.numero} reste dans la liste, mais ne compte plus. Prévenez votre client si elle a été envoyée.`, 'Annuler la facture')) essayer(async () => { if (!etatDe(factureDe(f.id)).paye) { await garder('factures', { id: f.id, statut: 'annulee' }); if (f.type !== 'finale') await suivreFinale(f.chantier_id); } dessiner(); suivreQb(f.id); }); }
};
export function demarrer(fournis) {
  outils = fournis;
  zone.addEventListener('input', (ev) => { if (ev.target.id === 'facture-recherche') { recherche = ev.target.value; dessiner(); } });
  zone.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('tr[data-ouvrir]')) ev.target.click(); });
  zone.addEventListener('click', (ev) => {
    const b = ev.target.closest('button, [data-ouvrir]'), f = ouverte && factureDe(ouverte);
    if (!b) return;
    const d = b.dataset;
    if ('nouvelle' in d) return nouvelleFacture();
    if ('comptable' in d) return ouvrirComptable();
    if ('retour' in d) return outils.revenir('p-factures');
    if (d.virement) return gesteVirement(b, outils);
    if (d.filtre) { filtre = d.filtre; return dessiner(); }
    if (d.ouvrir) return outils.ouvrir('facture', d.ouvrir);
    if (d.facturer) return chantierDe(d.facturer)?.statut === 'termine' ? outils.finirChantier(d.facturer) : nouvelleFacture(d.facturer);
    if (d.paiement) return actions.payer(f, S.paiements.find((p) => p.id === d.paiement));
    if (d.action) return actions[d.action](f);
  });
}
