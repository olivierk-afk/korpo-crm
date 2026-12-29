// Ce qui demande une action, du plus pressant au moins pressant.
import { ymd, plusJours, ecartJours, etatFacture, dateCourte, argent, argentCents, heuresDe, heureTexte, travaille, totauxSoumission, totauxFacture, somme, jourVente, ancienClient } from './calcul.js';
import { S, avecProduction, planifie, chantierDe, employeDe, equipeDe, nomChantier, bilan, presents, provisoire } from './donnees.js';
import { aFaireLead, activiteDe } from './pipeline.js';
import { comptes } from './factures.js';
import { aVerifier } from './virements.js';
import { aRelancer, ilYA, questionOuverte, suivisDe } from './envois.js';
import { refusQb } from './quickbooks.js';
import { aVerifierHeures } from './heures.js';

const s = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
export function alertes(maintenant = new Date()) {
  // nouvelle : le moment où un client a fait quelque chose ; le CRM l'annonce alors à l'écran, une fois
  const l = [], auj = ymd(maintenant), ajouter = (poids, icone, titre, detail, vers, niveau, nouvelle = niveau === 'bonne' && 'oui', depuis = null) => l.push({ depuis, poids, niveau: niveau || (poids >= 80 ? 'grave' : 'attention'), icone, titre, detail, vers, nouvelle });
  // Les bonnes nouvelles restent trois jours dans la cloche
  const recent = (quand) => quand && ecartJours(ymd(new Date(quand)), auj) < 3;
  // Une demande du site web se rappelle dans les minutes qui suivent
  const web = (x) => x.etape === 'nouveau' && (x.historique?.[0]?.web || x.historique?.[0]?.par === 'Formulaire web') && !x.historique.some((h) => h.type === 'appel');
  for (const x of S.leads.filter(web)) ajouter(86, 'telephone', `Nouvelle demande : ${x.entreprise}`, `${x.historique[0].par} · ${ilYA(x.cree_le)}`, ['lead', x.id], '', x.cree_le);
  // Un texto reçu, sans réponse ni appel depuis
  for (const x of S.leads) { const h = (x.historique || []).findLast((y) => ['texto', 'appel'].includes(y.type)); if (h?.recu && !web(x)) ajouter(85, 'bulle', `Texto de ${x.contact || x.entreprise}`, `${String(h.texte).slice(0, 110)} · ${ilYA(h.le)}`, ['lead', x.id], '', h.le); }
  for (const cle of new Set(S.suivis.filter((x) => x.type === 'question').map((x) => `${x.genre} ${x.cible}`))) {
    const [genre, id] = cle.split(' '), q = questionOuverte(genre, id), vers = genre === 'extra' ? ['chantier', S.extras.find((x) => x.id === id)?.chantier_id] : [genre, id];
    if (q && vers[1]) ajouter(84, 'bulle', `Question du client : ${q.par}`, `${q.texte.slice(0, 110)} · ${ilYA(q.le)}`, vers, '', q.le);
  }
  for (const x of S.leads.filter((y) => aFaireLead(y) && !web(y))) { const [etat, texte] = activiteDe(x); ajouter(etat === 'retard' ? 70 : 60, 'personne', x.entreprise, texte, ['lead', x.id], undefined, undefined,  x.relance_le); }
  for (const x of S.soumissions) {
    const attente = ['envoyee', 'ouverte', 'lue'].includes(x.statut), nom = x.client?.nom || 'Sans nom';
    if (attente && x.valide_jusqua && x.valide_jusqua <= plusJours(auj, 3)) ajouter(65, 'fichier', `Soumission n° ${x.numero} · ${nom}`, x.valide_jusqua < auj ? `Expirée depuis le ${dateCourte(x.valide_jusqua)}` : `Expire le ${dateCourte(x.valide_jusqua)} : ${argent(totauxSoumission(x).net)}`, ['soumission', x.id]);
    if (aRelancer(x) && !S.leads.some((l) => l.id === x.lead_id && aFaireLead(l))) ajouter(62, 'envoi', `Soumission n° ${x.numero} · ${nom}`, 'Sans nouvelles depuis 3 jours : relancez', ['soumission', x.id], undefined, undefined,  x.envoyee_le);
    const refus = x.statut === 'refusee' && suivisDe('soumission', x.id).findLast((y) => y.type === 'refus');
    if (refus && ecartJours(ymd(new Date(refus.le)), auj) < 7) ajouter(58, 'fichier', `Soumission n° ${x.numero} refusée`, `${nom}${refus.texte ? ` : ${refus.texte.slice(0, 90)}` : ', sans raison donnée'}`, ['soumission', x.id], '', refus.le);
    if (x.statut === 'brouillon' && ecartJours(ymd(new Date(x.cree_le)), auj) >= 2) ajouter(45, 'fichier', `Soumission n° ${x.numero} · ${nom}`, 'Préparée, pas encore envoyée', ['soumission', x.id], undefined, undefined,  x.cree_le);
    if (planifie() && ['acceptee', 'vendue'].includes(x.statut) && !S.chantiers.some((c) => c.soumission_id === x.id)) ajouter(75, 'casque', recent(x.acceptee_le) ? `Vente signée : ${nom}` : `Soumission n° ${x.numero} vendue`, recent(x.acceptee_le) ? `${argent(totauxSoumission(x).net)} : planifiez le chantier` : `${nom} : planifiez le chantier`, ['vente', x.id], '', recent(x.acceptee_le) && x.acceptee_le, x.acceptee_le || x.vendue_le);
    else if (recent(x.acceptee_le)) ajouter(57, 'crayon', `Vente signée : ${nom}`, `Soumission n° ${x.numero} · ${argent(totauxSoumission(x).net)}`, ['soumission', x.id], 'bonne');
  }
  if (planifie()) for (const x of S.leads) if (x.etape === 'service' && !ancienClient(x) && ecartJours(jourVente(x), auj) <= 14 && !S.chantiers.some((c) => c.lead_id === x.id) && !S.soumissions.some((y) => y.lead_id === x.id && ['acceptee', 'vendue'].includes(y.statut))) ajouter(74, 'casque', `${x.entreprise} : gagné`, 'Planifiez son chantier', ['gagne', x.id], undefined, undefined, jourVente(x));
  if (!planifie()) return l.sort((a, b) => b.poids - a.poids);
  for (const h of S.heures.filter(aVerifierHeures)) ajouter(84, 'horloge', `Heures à vérifier : ${employeDe(h.employe_id)?.nom || ''}`, `Arrêt oublié le ${dateCourte(ymd(new Date(h.debut)))} : 8 h inscrites`, ['p-heures']);
  for (const h of S.heures) if (!h.fin && heuresDe(h, +maintenant) > 14) ajouter(85, 'horloge', `Pointage oublié : ${employeDe(h.employe_id)?.nom || ''}`, `Ouvert depuis le ${dateCourte(ymd(new Date(h.debut)))}`, ['p-heures']);
  const heure = maintenant.getHours() + maintenant.getMinutes() / 60;
  for (const a of S.affectations.filter((x) => travaille(x, auj) && x.equipe_id)) {
    const c = chantierDe(a.chantier_id), [h, m] = (a.heure_debut || '08:00').split(':').map(Number);
    if (c && ['planifie', 'en_cours'].includes(c.statut) && !presents(c.id).length && heure > h + m / 60 + 1 && heure < 15 && !S.heures.some((x) => x.chantier_id === c.id && ymd(new Date(x.debut)) === auj)) ajouter(72, 'epingle', nomChantier(c), `${equipeDe(a.equipe_id)?.nom} prévue ${a.heure_debut ? `à ${heureTexte(a.heure_debut)}` : 'ce matin'}, personne de pointé`, ['chantier', c.id]);
  }
  for (const c of S.chantiers.filter((x) => ['en_cours', 'en_pause'].includes(x.statut))) for (const [niveau, texte] of bilan(c).alertes) if (niveau === 'grave') ajouter(90, 'alerte', nomChantier(c), texte, ['chantier', c.id]);
  const aPlanifier = S.chantiers.filter((c) => c.statut === 'a_planifier');
  if (aPlanifier.length) ajouter(50, 'calendrier', `${s(aPlanifier.length, 'chantier')} à planifier`, aPlanifier.slice(0, 3).map(nomChantier).join(', '), ['p-calendrier'], undefined, undefined,  aPlanifier.map((c) => c.cree_le).sort()[0]);
  for (const x of S.extras) if (x.statut === 'propose' && chantierDe(x.chantier_id) && chantierDe(x.chantier_id).statut !== 'annule') ajouter(55, 'plus', `Extra à faire approuver : ${x.titre}`, `${nomChantier(chantierDe(x.chantier_id))} · ${argent(x.montant)}`, ['chantier', x.chantier_id], undefined, undefined, x.cree_le);
  for (const v of aVerifier()) ajouter(87, 'dollar', `Virement à vérifier : ${argentCents(v.montant)}`, `${v.nom || 'Client inconnu'} · ${ilYA(v.recu_le)}`, ['p-factures'], '', v.id);
  const a = comptes();
  for (const x of a.dues) if (x.retard) ajouter(x.retard > 30 ? 88 : 78, 'dollar', `Facture n° ${x.f.numero} en retard de ${x.retard} j`, `${x.f.client?.nom || ''} : ${argentCents(x.solde)}`, ['facture', x.f.id], undefined, undefined,  x.f.echeance);
  // Un paiement arrivé tout seul, par carte ou par virement
  for (const p of S.paiements) {
    const f = p.reference && recent(p.cree_le || `${p.le}T12:00:00`) && S.factures.find((y) => y.id === p.facture_id);
    if (!f) continue;
    const c = f.chantier_id && chantierDe(f.chantier_id), siennes = c?.statut === 'termine' ? S.factures.filter((y) => y.chantier_id === c.id && y.statut !== 'annulee') : [], fini = f.type === 'finale' && siennes.every((y) => etatFacture(y, S.paiements).etat === 'payee');
    ajouter(57, 'dollar', fini ? `Chantier payé : ${f.client?.nom || nomChantier(c)}` : `Paiement reçu : ${f.client?.nom || ''}`, `Facture n° ${f.numero} · ${argentCents(p.montant)}`, ['facture', f.id], 'bonne', p.id);
  }
  const brouillons = S.factures.filter((f) => f.statut === 'brouillon' && !provisoire(f));
  if (brouillons.length) ajouter(48, 'dollar', `${s(brouillons.length, 'facture')} à envoyer`, argentCents(somme(brouillons, (f) => totauxFacture(f).total)), ['p-factures'], undefined, undefined,  brouillons.map((f) => f.cree_le).sort()[0]);
  for (const x of new Map(refusQb().map((y) => [y.facture_id, y])).values()) { const f = S.factures.find((y) => y.id === x.facture_id); if (f) ajouter(64, 'lien', `QuickBooks a refusé : facture n° ${f.numero}`, x.erreur, ['facture', f.id]); }
  if (S.branchements?.quickbooks?.probleme) ajouter(66, 'lien', 'QuickBooks', S.branchements.quickbooks.message, ['p-automatisations', 'comptes']);
  if (S.reglages.avis_lien) for (const c of S.chantiers) if (c.statut === 'termine' && !c.avis_le && c.fin_reelle && ecartJours(c.fin_reelle, auj) <= 21) ajouter(34, 'etoile', `Demandez un avis : ${nomChantier(c)}`, c.client?.nom || '', ['chantier', c.id], undefined, undefined, c.fin_reelle);
  for (const x of a.aFacturer) if (x.c.statut === 'termine') ajouter(68, 'dollar', `${nomChantier(x.c)} : terminé, à facturer`, `${argent(x.montant)} avant taxes`, ['chantier', x.c.id], undefined, undefined,  x.c.fin_reelle);
  return l.sort((x, y) => y.poids - x.poids);
}
