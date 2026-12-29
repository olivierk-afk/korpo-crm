// Calculs du CRM : aucune page, aucune base. Chaque règle est vérifiée dans tests/calcul.html.

// Au cent le plus proche. 1,005 s'écrit 1,00499… dans l'ordinateur : sans la correction, un demi-cent sur mille tombait du mauvais côté
export const cent = (x) => { const n = Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-6) / 100; return n === 0 ? 0 : n; };
export const nombre = (v) => Math.max(0, Number(v) || 0);
export const somme = (liste, quoi) => liste.reduce((t, x) => t + (Number(typeof quoi === 'function' ? quoi(x) : x[quoi]) || 0), 0);
export const argent = (n) => `${(Math.round(Number(n) || 0) || 0).toLocaleString('fr-CA')} $`;
export const argentCents = (x) => (Number(x) || 0).toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $';
export const pourcent = (x, decimales = 0) => (x === null || !Number.isFinite(x) ? '—' : `${x.toLocaleString('fr-CA', { maximumFractionDigits: decimales })} %`);

// ---------- Dates : AAAA-MM-JJ en heure locale, jamais en UTC ----------
export const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const midi = (jour) => new Date(`${jour}T12:00:00`);
export const plusJours = (jour, n) => { const d = midi(jour); d.setDate(d.getDate() + n); return ymd(d); };
export const ecartJours = (a, b) => Math.round((midi(b) - midi(a)) / 864e5);
export const debutSemaine = (jour) => plusJours(jour, -midi(jour).getDay()); // du dimanche au samedi
export const semaineDe = (jour) => Array.from({ length: 7 }, (_, i) => plusJours(debutSemaine(jour), i));
export const finDeSemaine = (jour) => [0, 6].includes(midi(jour).getDay());
export const dateCourte = (jour) => (jour ? midi(jour).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' }) : '—');
export const dateLongue = (jour) => (jour ? midi(jour).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }) : 'à convenir');
export const heureTexte = (h) => (h ? h.slice(0, 5).replace(/^0/, '').replace(':', ' h ').replace(/ 00$/, '') : '');
export const dureeTexte = (heures) => { const m = Math.round(heures * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };
export const heuresTexte = (h) => `${(Math.round(h * 10) / 10).toLocaleString('fr-CA')} h`;

// ---------- Soumissions ----------
export const STATUTS = { brouillon: 'Brouillon', envoyee: 'Envoyée', ouverte: 'Ouverte', lue: 'Lue', acceptee: 'Acceptée', vendue: 'Vendue', refusee: 'Refusée', annulee: 'Annulée' };
export const EN_ATTENTE = ['envoyee', 'ouverte', 'lue']; // chez le client, sans réponse
// Aucun numéro de TPS ni de TVQ inscrit : aucune taxe. Le choix est gardé sur chaque document (« sans_taxes »)
export const sansNumeros = (r) => !r?.no_tps && !r?.no_tvq;
export const AVIS_SANS_TAXES = 'Aucune taxe sur ce document : aucun numéro de TPS ou de TVQ n’est inscrit.';
export function taxes(net, sans = false) {
  if (sans) return { tps: 0, tvq: 0, total: cent(net) };
  const tps = cent(net * 0.05), tvq = cent(net * 0.09975);
  return { tps, tvq, total: cent(net + tps + tvq) };
}
// Les lignes qui comptent : les options seulement si le client les a prises
export const lignesRetenues = (s) => (s.lignes || []).filter((l, k) => !l.optionnel || (s.options_choisies || []).includes(k));
export function totauxSoumission(s, lignes = lignesRetenues(s)) {
  // La somme des lignes comme le client les voit, chacune au cent
  const sous = cent(somme(lignes, (l) => cent(nombre(l.quantite) * nombre(l.prix))));
  const rabais = Math.min(sous, nombre(s.rabais)), net = cent(sous - rabais), t = taxes(net, s.sans_taxes);
  return { sous, rabais, net, ...t, depot: cent(t.total * Math.min(100, nombre(s.depot_pct)) / 100) };
}
// Une coordonnée vide est permise ; inventée ou incomplète, non. Rend le message à afficher, ou ''.
export const erreurCourriel = (v) => { const t = String(v ?? '').trim(); return !t || (/^[^\s@<>,;"]+@[^\s@<>,;".]+(\.[^\s@<>,;".]+)*\.[a-z]{2,}$/i.test(t) && !t.includes('..')) ? '' : 'Ce courriel n’est pas valide. Exemple : nom@entreprise.ca. Laissez vide si vous ne l’avez pas.'; };
export function erreurTelephone(v) {
  const t = String(v ?? '').trim(), numero = t.replace(/\s*[,;]?\s*(?:poste|post|ext\.?|p\.|p|x|#)\s*\d{1,6}$/i, ''), n = numero.replace(/\D/g, '');
  if (!t) return '';
  // Au Canada et aux États-Unis : ni l'indicatif ni le numéro ne commencent par 0 ou 1. Ailleurs : un + et le pays.
  const bon = /^[+\d\s().-]+$/.test(numero) && !/^(\d)\1+$/.test(n) && (/^1?[2-9]\d\d[2-9]\d{6}$/.test(n) || (/^\+[2-9]/.test(numero) && n.length >= 8 && n.length <= 15));
  return bon ? '' : 'Ce numéro de téléphone n’est pas valide : il faut 10 chiffres. Exemple : 450 555-0100. Laissez vide si vous ne l’avez pas.';
}
// Le coûtant interne d'une soumission : jamais montré au client
// Une ligne est faite par l'entreprise (matériaux et heures) ou par un sous-traitant (son prix)
export const parSt = (l) => l.qui === 'st';
export function coutantSoumission(lignes, tauxHoraire) {
  const maison = lignes.filter((l) => !parSt(l)), heures = somme(maison, (l) => l.quantite * nombre(l.heures)), materiaux = cent(somme(maison, (l) => l.quantite * nombre(l.cout)));
  const main_oeuvre = cent(heures * tauxHoraire), sous_traitance = cent(somme(lignes.filter(parSt), (l) => l.quantite * nombre(l.cout_st)));
  return { heures, materiaux, main_oeuvre, sous_traitance, total: cent(materiaux + main_oeuvre + sous_traitance) };
}
// Le même coûtant avec l'équipe et les jours choisis : 3 employés × 3 jours × 8 h = 72 h, chacun à son vrai taux.
// Sans nombre de jours, les heures sont celles des lignes ; sans équipe, le taux est la moyenne du personnel.
export const HEURES_JOUR = 8;
export function coutantPrevu(s, lignes, employes, taux) {
  const jours = nombre(s.jours), t = tauxEquipes(s.equipe_id ? [{ equipe_id: s.equipe_id, jours: jours || 1, parJour: HEURES_JOUR, debut: s.debut_prevu || ymd() }] : [], employes, taux);
  const c = coutantSoumission(lignes, t.taux), gens = s.equipe_id ? employes.filter((x) => x.actif !== false && x.equipe_id === s.equipe_id).length : 0, compte = gens && jours ? { gens, jours } : null;
  if (!compte) return { ...c, lignes: c.heures, taux: t.taux, moyenne: t.moyenne, manque: t.manque, vides: t.vides, compte };
  const main_oeuvre = cent(t.heures * t.taux);
  return { ...c, lignes: c.heures, heures: t.heures, main_oeuvre, total: cent(c.materiaux + main_oeuvre + c.sous_traitance), taux: t.taux, moyenne: t.moyenne, manque: t.manque, vides: t.vides, compte };
}
// Marge (sur le prix) et majoration (sur le coût) : deux choses différentes
// La commission se paie sur le prix : elle compte dans le prix à demander, sinon la marge visée n'est jamais atteinte
export const prixPourMarge = (cout, marge, commission = 0) => (marge + commission < 100 ? cent(cout / (1 - (marge + commission) / 100)) : 0);
export const margeDe = (prix, cout) => (prix > 0 ? ((prix - cout) / prix) * 100 : null);

// ---------- Heures et main-d'œuvre ----------
export const HEURES_MAX = 16; // un pointage oublié ne gonfle pas le coût du chantier pendant des jours
export function heuresDe(h, maintenant = Date.now()) {
  const brut = ((h.fin ? +new Date(h.fin) : maintenant) - new Date(h.debut)) / 36e5;
  return Math.max(0, (h.fin ? brut : Math.min(HEURES_MAX, brut)) - (Number(h.pause) || 0) / 60);
}
// Le taux en vigueur ce jour-là : une augmentation ne change pas les chantiers passés
export function tauxDe(taux, employe, jour) {
  let choisi = null;
  for (const t of taux) if (t.employe_id === employe && t.depuis <= jour && (!choisi || t.depuis > choisi.depuis)) choisi = t;
  return choisi;
}
// Un taux moyen garde ses décimales : arrondi au cent, il fausserait le total de plusieurs centaines d'heures
const fin8 = (x) => Math.round(x * 1e8) / 1e8;
export const tauxCharge = (t) => Number(t.taux) * (1 + (Number(t.charges) || 0) / 100);
// Sans taux inscrit, le coût est inconnu (null) : il n'est jamais compté comme gratuit
export function coutHeures(h, taux, maintenant) {
  const t = tauxDe(taux, h.employe_id, ymd(new Date(h.debut)));
  return t ? heuresDe(h, maintenant) * tauxCharge(t) * (Number(h.majoration) || 1) : null;
}
// Le personnel de bureau ne travaille pas sur les chantiers : son salaire est dans les frais généraux
export const BUREAU = 'Bureau et ventes';
export const VENDEUR = 'Représentant aux ventes';
export const surChantier = (x) => x.actif !== false && x.metier !== BUREAU && x.metier !== VENDEUR;
export function tauxMoyen(employes, taux, jour = ymd()) {
  const terrain = employes.filter(surChantier), connus = (terrain.length ? terrain : employes.filter((x) => x.actif !== false)).map((x) => tauxDe(taux, x.id, jour)).filter(Boolean).map(tauxCharge);
  return connus.length ? fin8(somme(connus, (x) => x) / connus.length) : 0;
}

// Le coût d'une heure pour les équipes choisies, selon leurs jours et leurs membres. Sans équipe : la moyenne du personnel.
// parts : [{ equipe_id, jours, parJour, debut }] ; manque : les membres sans taux, à signaler plutôt qu'à compter 0 $
export function tauxEquipes(parts, employes, taux) {
  let poids = 0, total = 0;
  const manque = new Set(), vides = new Set();
  for (const p of parts) {
    const gens = employes.filter((x) => x.actif !== false && x.equipe_id === p.equipe_id), connus = [];
    if (!gens.length) vides.add(p.equipe_id);
    for (const x of gens) { const t = tauxDe(taux, x.id, p.debut) || tauxDe(taux, x.id, ymd()); if (t) connus.push(tauxCharge(t)); else manque.add(x.nom); }
    if (!connus.length) continue;
    const n = p.jours * p.parJour * gens.length;
    poids += n; total += n * (somme(connus, (x) => x) / connus.length);
  }
  return { taux: poids ? fin8(total / poids) : tauxMoyen(employes, taux), moyenne: !poids, manque: [...manque], vides: [...vides], heures: cent(somme(parts, (p) => p.jours * p.parJour * employes.filter((x) => x.actif !== false && x.equipe_id === p.equipe_id).length)) };
}
// La journée d'une équipe : son horaire moins une demi-heure de dîner, sinon 8 h
export function heuresJour(a) {
  const [d, f] = [a.heure_debut, a.heure_fin].map((h) => (h ? Number(h.slice(0, 2)) + Number(h.slice(3, 5)) / 60 : null));
  return d === null || f === null || f <= d ? 8 : Math.max(0.5, f - d - (f - d > 5 ? 0.5 : 0));
}

// ---------- Rentabilité d'un chantier ----------
export const CATEGORIES = [['main_oeuvre', 'Main-d’œuvre'], ['materiaux', 'Matériaux'], ['sous_traitance', 'Sous-traitance'], ['equipement', 'Équipement'], ['permis', 'Permis et disposition'], ['autre', 'Autres']];
const zero = () => Object.fromEntries(CATEGORIES.map(([c]) => [c, 0]));

// Le taux actuel de chacun, en moyenne
function tauxPersonnel(taux) {
  const l = [...new Set(taux.map((t) => t.employe_id))].map((id) => tauxDe(taux, id, ymd())).filter(Boolean);
  return l.length ? somme(l, tauxCharge) / l.length : 0;
}
// frais : part des frais généraux sur chaque dollar vendu (0,18 = 18 %)
// Le rabais accordé après l’envoi d’une facture : une ligne à part, qui réduit aussi le revenu du chantier
export const estRabaisAccorde = (l) => String(l.nom || '').startsWith('Rabais accordé');
export const rabaisAccordes = (factures) => cent(-somme(factures.filter((f) => f.statut !== 'annulee').flatMap((f) => f.lignes || []).filter(estRabaisAccorde), 'montant'));
export function rentabilite({ chantier, budget, extras = [], depenses = [], heures = [], taux = [], frais = 0, cible = 0, rabais = 0 }, maintenant = Date.now()) {
  const b = budget || {}, acceptes = extras.filter((x) => x.statut === 'accepte'), fini = chantier.statut === 'termine';
  const avance = fini ? 100 : Math.min(100, nombre(chantier.avancement));
  const contrat = cent(nombre(b.contrat)), ajouts = cent(somme(acceptes, 'montant')), revenu = cent(contrat + ajouts - rabais);

  const prevu = zero(), reel = zero(), projete = zero();
  for (const [c] of CATEGORIES) prevu[c] = cent(nombre(b[c]) + somme(acceptes, c));
  const heuresPrevues = nombre(b.heures) + somme(acceptes, 'heures');
  let heuresReelles = 0, sansTaux = 0, prime = 0; // prime : ce que le temps et demi et le temps double ajoutent au taux régulier
  for (const h of heures) {
    const n = heuresDe(h, maintenant), c = coutHeures(h, taux, maintenant);
    heuresReelles += n;
    if (c === null) sansTaux += n; else { reel.main_oeuvre += c; prime += c - c / (Number(h.majoration) || 1); }
  }
  // Des heures sans taux ne sont jamais gratuites : on les estime au taux du chantier, du budget, puis du personnel
  const connues = heuresReelles - sansTaux, repli = connues > 0 ? reel.main_oeuvre / connues : nombre(b.heures) && nombre(b.main_oeuvre) ? b.main_oeuvre / b.heures : tauxPersonnel(taux);
  reel.main_oeuvre += sansTaux * repli;
  for (const d of depenses) reel[d.categorie in reel ? d.categorie : 'autre'] += Number(d.montant) || 0;

  // À la fin : la main-d'œuvre suit l'avancement, le reste ne descend jamais sous le budget avant la fin
  // Sous 20 % d'avancement, une première journée projetée sur tout le chantier ne voudrait rien dire
  const suit = avance >= 20 && heuresReelles > 0;
  const heuresProjetees = fini ? heuresReelles || heuresPrevues : suit ? heuresReelles / (avance / 100) : Math.max(heuresPrevues, heuresReelles);
  for (const [c] of CATEGORIES) {
    reel[c] = cent(reel[c]);
    // Terminé, mais rien d'inscrit alors qu'un coût était prévu : on garde le prévu, sinon le profit serait gonflé d'autant
    projete[c] = fini ? reel[c] || prevu[c] : c === 'main_oeuvre' && suit ? cent(reel[c] / (avance / 100)) : Math.max(c === 'main_oeuvre' ? cent(prevu[c] + prime) : prevu[c], reel[c]);
  }
  const commission = cent(revenu * nombre(b.commission) / 100);
  const total = (x) => cent(somme(CATEGORIES, ([c]) => x[c]) + commission);
  const couts = { prevu: total(prevu), reel: total(reel), projete: total(projete) };
  const marge = { prevue: cent(revenu - couts.prevu), projetee: cent(revenu - couts.projete) };
  const fraisGeneraux = cent(revenu * frais), pct = margeDe(revenu, couts.projete), pctPrevu = margeDe(revenu, couts.prevu);
  const profit = cent(marge.projetee - fraisGeneraux);

  const alertes = [];
  if (!budget) alertes.push(['info', 'Aucun budget']);
  else if (!revenu) alertes.push(['info', 'Montant du contrat à inscrire']);
  if (!fini && heuresPrevues && heuresReelles > heuresPrevues) alertes.push(['grave', `Heures prévues dépassées de ${heuresTexte(heuresReelles - heuresPrevues)}`]);
  else if (!fini && heuresPrevues && heuresProjetees > heuresPrevues * 1.1) alertes.push(['attention', `À ce rythme : ${heuresTexte(heuresProjetees)} au lieu de ${heuresTexte(heuresPrevues)}`]);
  for (const [c, n] of CATEGORIES.slice(1)) if (prevu[c] && reel[c] > prevu[c] * 1.02) alertes.push(['attention', `${n} : ${argent(reel[c] - prevu[c])} de plus que prévu`]);
  if (revenu > 0 && marge.projetee < 0) alertes.push(['grave', `Perte prévue de ${argent(-marge.projetee)}`]);
  else if (revenu > 0 && sousCible(pct, cible)) alertes.push(['attention', `Marge ${fini ? 'finale' : 'prévue'} de ${pourcent(pct)}, sous la cible de ${pourcent(cible)}`]);
  if (fini) for (const [c, n] of CATEGORIES) {
    if (prevu[c] && !reel[c]) alertes.push(['attention', c === 'main_oeuvre' ? `Main-d’œuvre : aucune heure inscrite. Le montant prévu de ${argent(prevu[c])} est utilisé.` : `${n} : aucune dépense inscrite. Le montant prévu de ${argent(prevu[c])} est utilisé.`]);
    else if (reel[c] < prevu[c] * 0.5) alertes.push(['attention', `${n} : ${argent(reel[c])} inscrits sur ${argent(prevu[c])} prévus. En manque-t-il ?`]);
  }
  if (sansTaux) alertes.push(['info', repli ? `${heuresTexte(sansTaux)} sans taux horaire, estimées à ${argentCents(repli)} l’heure` : `${heuresTexte(sansTaux)} sans taux horaire : leur coût n’est pas compté`]);

  return { revenu, contrat, ajouts, prevu, reel, projete, commission, couts, marge, pct, pctPrevu, fraisGeneraux, profit, pctProfit: margeDe(revenu, revenu - profit),
    heuresPrevues, heuresReelles, heuresProjetees, sansTaux, avance, margeHeure: heuresProjetees ? marge.projetee / heuresProjetees : null, alertes };
}

// Comparé tel qu'affiché : « 38 %, sous la cible de 38 % » n'aurait aucun sens
export const sousCible = (pct, cible) => nombre(cible) > 0 && pct !== null && Math.round(pct) < Math.round(nombre(cible));

// Seuil de rentabilité : les ventes à faire chaque mois pour payer les frais généraux
export const partFrais = (r) => (nombre(r?.objectif_ventes) ? nombre(r?.frais_generaux) / nombre(r.objectif_ventes) : 0);
export const seuilMensuel = (frais, marge) => (marge > 0 ? cent(nombre(frais) / (marge / 100)) : null);

// ---------- Factures : la retenue se facture (avec ses taxes) quand elle est libérée ----------
export const TYPES_FACTURE = { depot: 'Dépôt', progressive: 'Facture progressive', finale: 'Facture finale', retenue: 'Libération de la retenue' };
export const ETATS_FACTURE = { brouillon: 'Brouillon', envoyee: 'À recevoir', partielle: 'Payée en partie', retard: 'En retard', payee: 'Payée', annulee: 'Annulée' };
export function totauxFacture(f) {
  const sous = cent(somme(f.lignes || [], 'montant')), retenue = cent(sous * Math.min(100, nombre(f.retenue_pct)) / 100), net = cent(sous - retenue);
  return { sous, retenue, net, ...taxes(net, f.sans_taxes) };
}
// Le montant avant taxes d'un dépôt reçu taxes comprises. Jamais plus que ce qui a été reçu : au pire, un ou deux cents de moins.
export function netDe(total) {
  const autour = cent(total / 1.14975);
  return [2, 1, 0, -1, -2, -3].map((k) => cent(autour + k / 100)).find((n) => taxes(n).total <= cent(total)) ?? autour;
}
// La facture finale : tout ce qui a été vendu, puis ce qui a déjà été facturé en moins. Son sous-total est exactement ce qui reste.
export function lignesFinales({ contrat, soumission = null, extras = [], factures = [], payee = () => false }) {
  const t = soumission && totauxSoumission(soumission), lignes = [];
  if (t && Math.abs(t.net - contrat) < 0.05) { // au plus quelques cents d'arrondi, remis sur la première ligne
    for (const l of lignesRetenues(soumission)) lignes.push({ nom: l.nom, description: l.description || '', quantite: Number(l.quantite), prix: Number(l.prix), montant: cent(l.quantite * l.prix) });
    if (t.rabais) lignes.push({ nom: 'Rabais', montant: -t.rabais });
    const ecart = cent(contrat - somme(lignes, 'montant'));
    if (ecart && lignes.length) { const l = lignes[0]; lignes[0] = { nom: l.nom, description: l.description, montant: cent(l.montant + ecart) }; }
  } else if (contrat) lignes.push({ nom: 'Travaux selon le contrat', montant: cent(contrat) });
  for (const x of extras.filter((y) => y.statut === 'accepte')) lignes.push({ nom: `Extra : ${x.titre}`, description: x.description || '', montant: cent(Number(x.montant)) });
  for (const f of factures.filter((y) => y.statut !== 'annulee' && y.type !== 'retenue').sort((a, b) => a.numero - b.numero)) lignes.push({ nom: `${f.type === 'depot' ? 'Dépôt' : 'Montant'} déjà ${payee(f) ? 'payé' : 'facturé'} (facture n° ${f.numero})`, montant: -totauxFacture(f).sous });
  return lignes;
}
// Une facture finale corrigée à la main garde ses lignes : seules les déductions suivent les autres factures
const DEDUCTION = /^(Dépôt|Montant) déjà (payé|facturé) \(facture n° \d+\)$/;
export const ajusterDeductions = (actuelles, nouvelles) => [...actuelles.filter((l) => !DEDUCTION.test(l.nom)), ...nouvelles.filter((l) => DEDUCTION.test(l.nom))];
// QuickBooks refuse les montants négatifs : une facture avec un escompte ou une retenue y entre en une seule ligne, au montant net
export function lignesNettes(f) {
  const t = totauxFacture(f), lignes = (f.lignes || []).filter((l) => Number(l.montant));
  return t.retenue || lignes.some((l) => Number(l.montant) < 0) ? [{ nom: `${lignes.map((l) => l.nom).join(', ')} (net${t.retenue ? ` de la retenue de ${argentCents(t.retenue)}` : ''})`, montant: t.net }] : lignes;
}
// Un dépôt n’a pas sa propre facture : c’est un paiement marqué « Dépôt » sur la facture finale
export const estDepot = (p) => String(p.note || '').startsWith('Dépôt');
export function etatFacture(f, paiements, aujourdhui = ymd()) {
  const t = totauxFacture(f), paye = cent(somme(paiements.filter((p) => p.facture_id === f.id), 'montant')), solde = cent(t.total - paye);
  const etat = ['brouillon', 'annulee'].includes(f.statut) ? f.statut : solde <= 0 ? 'payee' : f.echeance && f.echeance < aujourdhui ? 'retard' : paye > 0 ? 'partielle' : 'envoyee';
  return { ...t, paye, solde: Math.max(0, solde), etat, retard: etat === 'retard' ? ecartJours(f.echeance, aujourdhui) : 0 };
}
// Les avis envoyés aussi par courriel : [clé, nom]. Au départ, seulement le plus important
export const AVIS = [['vente', 'Une vente est signée'], ['chantier', 'Un chantier est payé au complet'], ['facture', 'Une facture est payée'], ['demande', 'Un nouveau client demande un prix'], ['question', 'Un client pose une question'], ['refus', 'Un client refuse'], ['virement', 'Un virement est à associer']];
export const avisChoisis = (r) => (Array.isArray(r?.avis_courriel) ? r.avis_courriel : ['vente', 'chantier', 'facture']);
// Ce qui est vendu, facturé, retenu et encaissé pour un chantier (avant taxes, sauf « encaissé »)
export function facturation(revenu, factures, paiements) {
  const actives = factures.filter((f) => f.statut !== 'annulee'), totaux = actives.map((f) => ({ f, ...totauxFacture(f) }));
  const travaux = totaux.filter((x) => x.f.type !== 'retenue');
  const facture = cent(somme(travaux, 'sous')), libere = cent(somme(totaux.filter((x) => x.f.type === 'retenue'), 'sous'));
  return { facture, reste: Math.max(0, cent(revenu - facture)), trop: Math.max(0, cent(facture - revenu)), retenue: Math.max(0, cent(somme(travaux, 'retenue') - libere)),
    encaisse: cent(somme(paiements.filter((p) => actives.some((f) => f.id === p.facture_id)), 'montant')) };
}

// ---------- Congés : jours fériés, vacances de la construction, fermetures de l'entreprise ----------
// Fériés de la Loi sur les normes du travail : https://educaloi.qc.ca/capsules/les-conges-feries/
// Dates de la construction : https://www.ccq.org/fr-CA/avantages-sociaux/dates-conges-vacances (conventions 2025-2029, à compléter ensuite)
export const VACANCES_CCQ = [['2026-07-19', '2026-08-01'], ['2026-12-20', '2027-01-02'], ['2027-07-25', '2027-08-07'], ['2027-12-19', '2028-01-01'], ['2028-07-23', '2028-08-05'], ['2028-12-24', '2029-01-06']];
const DEPLACES_CCQ = { 2027: { canada: '2027-07-02', souvenir: '2027-11-12' }, 2028: { nationale: '2028-06-23', canada: '2028-06-30', souvenir: '2028-11-10' } };
function paques(an) {
  const a = an % 19, b = Math.floor(an / 100), c = an % 100, d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, f = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7, g = d + f - 7 * Math.floor((a + 11 * d + 22 * f) / 451) + 114;
  return ymd(new Date(an, Math.floor(g / 31) - 1, (g % 31) + 1, 12));
}
const lundi = (an, mois, rang) => { const d = new Date(an, mois - 1, 1, 12); return plusJours(ymd(d), ((8 - d.getDay()) % 7) + (rang - 1) * 7); };
export function feries(an, { regle = 'normes', paques: choix = 'vendredi' } = {}) {
  if (regle === 'aucun') return {};
  const p = paques(an), ccq = regle === 'ccq', ici = (ccq && DEPLACES_CCQ[an]) || {}, dimanche = (j) => (midi(j).getDay() === 0 ? plusJours(j, 1) : j), avant25mai = `${an}-05-24`;
  return { [`${an}-01-01`]: 'Jour de l’An', ...(ccq || choix === 'vendredi' ? { [plusJours(p, -2)]: 'Vendredi saint' } : {}), ...(ccq || choix === 'lundi' ? { [plusJours(p, 1)]: 'Lundi de Pâques' } : {}),
    [plusJours(avant25mai, -((midi(avant25mai).getDay() + 6) % 7))]: 'Journée des patriotes', [ici.nationale || dimanche(`${an}-06-24`)]: 'Fête nationale', [ici.canada || dimanche(`${an}-07-01`)]: 'Fête du Canada',
    [lundi(an, 9, 1)]: 'Fête du Travail', [lundi(an, 10, 2)]: 'Action de grâces', ...(ici.souvenir ? { [ici.souvenir]: 'Jour du Souvenir' } : {}), [`${an}-12-25`]: 'Noël' };
}
let regles = {}, parAn = new Map();
export function poserConges(r) { regles = r || {}; parAn = new Map(); }
// Le nom du congé, ou rien si l'entreprise travaille ce jour-là
export function conge(jour) {
  const an = Number(jour.slice(0, 4));
  if (!parAn.has(an)) parAn.set(an, feries(an, regles));
  return parAn.get(an)[jour] || (regles.fermetures || []).find((f) => f.debut <= jour && jour <= (f.fin || f.debut))?.nom || (regles.vacances && VACANCES_CCQ.some(([a, b]) => a <= jour && jour <= b) ? 'Vacances de la construction' : '');
}
export const ferme = (jour) => finDeSemaine(jour) || Boolean(conge(jour));

// ---------- Horaire des équipes ----------
export const travaille = (a, jour) => a.debut <= jour && jour <= a.fin && (a.fin_semaine || !ferme(jour) || a.debut === a.fin);
export function joursDe(a) {
  const jours = [];
  for (let j = a.debut; j <= a.fin && jours.length < 400; j = plusJours(j, 1)) if (travaille(a, j)) jours.push(j);
  return jours;
}
// Avance de n jours travaillés
export function ouvrable(jour, n, finSemaine) {
  let j = jour;
  while (n > 0) { j = plusJours(j, 1); if (finSemaine || !ferme(j)) n -= 1; }
  return j;
}
const memesHeures = (a, b) => (a.heure_debut || '00:00') < (b.heure_fin || '24:00') && (b.heure_debut || '00:00') < (a.heure_fin || '24:00');
export const enConflit = (a, b) => a.id !== b.id && Boolean(a.equipe_id) && a.equipe_id === b.equipe_id && a.debut <= b.fin && b.debut <= a.fin && memesHeures(a, b)
  && joursDe(a).some((j) => travaille(b, j));

// Commencé avant la date prévue : tout le chantier avance du même nombre de jours travaillés, sans changer de durée.
// Un premier jour de fin de semaine ou de congé compte seul ; la suite reprend au prochain jour travaillé.
export function devancer(affectations, jour) {
  const premier = affectations.map((a) => a.debut).sort()[0];
  if (!premier || premier <= jour) return [];
  let n = ferme(jour) ? 1 : 0;
  for (let j = jour; j < premier; j = plusJours(j, 1)) if (!ferme(j)) n += 1;
  return affectations.flatMap((a) => {
    const duree = Math.max(1, joursDe(a).length), etendre = (debut, jours) => ({ debut, fin: ouvrable(debut, jours - 1, a.fin_semaine) });
    if (a.debut === premier) {
      if (!ferme(jour) || a.fin_semaine || duree === 1) return [{ id: a.id, ...etendre(jour, duree) }];
      const { id, compagnie_id: _c, cree_le: _l, maj_le: _m, ...reste } = a;
      return [{ id, debut: jour, fin: jour }, { ...reste, ...etendre(ouvrable(jour, 1, false), duree - 1) }];
    }
    let debut = a.debut;
    for (let k = n; k > 0 && debut > jour;) { debut = plusJours(debut, -1); if (!ferme(debut)) k -= 1; }
    return [{ id: a.id, ...etendre(debut, duree) }];
  });
}

// Pluie : le chantier de ce jour glisse d’un jour travaillé, et seulement ceux que ça bouscule ensuite
export function decaler(affectations, jour, equipes) {
  const changes = [];
  for (const equipe of equipes) {
    const suite = affectations.filter((a) => a.equipe_id === equipe && a.fin >= jour).sort((a, b) => a.debut.localeCompare(b.debut));
    if (!suite.some((a) => travaille(a, jour))) continue;
    const place = []; // déjà replacés
    for (const a of suite) {
      const duree = Math.max(1, joursDe(a).length);
      let debut = a.debut, fin = a.fin, gene;
      if (travaille(a, jour)) {
        if (a.debut === jour) debut = ouvrable(a.debut, 1, a.fin_semaine);
        fin = ouvrable(a.fin, 1, a.fin_semaine);
      }
      // Bousculé par un chantier replacé avant lui : il commence le jour travaillé suivant
      while ((gene = place.find((p) => p.bouge && enConflit({ ...a, debut, fin }, p)))) { debut = ouvrable(gene.fin, 1, a.fin_semaine); fin = ouvrable(debut, duree - 1, a.fin_semaine); }
      const bouge = debut !== a.debut || fin !== a.fin;
      place.push({ ...a, debut, fin, bouge });
      if (bouge) changes.push({ id: a.id, debut, fin });
    }
  }
  return changes;
}

// ---------- Ventes ----------
export const CHANCES = { nouveau: 10, appele: 25, rendez_vous: 45, formation: 60, service: 100, perdu: 0 };
export const chance = (etape) => CHANCES[etape] ?? 50; // les colonnes ajoutées par l'entreprise
// Un client venu d'une liste importée : ni une demande reçue, ni une vente, tant qu'il n'a rien acheté dans le CRM
export const importe = (l) => (l.historique || []).some((h) => h.importe);
export const ancienClient = (l) => l.etape === 'service' && importe(l) && !l.historique.some((h) => h.etape === 'service');
// Une soumission vendue fait du lead un client : les mêmes champs, depuis le CRM ou depuis la signature en ligne
// Chaque vente garde son montant et sa date dans l'historique : une deuxième vente s'ajoute, elle n'efface pas la première.
// ref : la soumission vendue. Revendue après une correction, elle ne compte qu'une fois.
export function venteLead(l, montant, texte, par, client = 'Client', le = new Date().toISOString(), ref = '') {
  const services = l.services || [], deja = l.etape === 'service' && !ancienClient(l), avant = [...(l.historique || [])], quand = (h) => 'vente' in h, revendue = Boolean(ref) && avant.some((h) => h.ref === ref);
  if (deja && !avant.some(quand)) {
    // Gagné à la main il y a longtemps : c'était une autre vente. Récemment : c'est celle-ci, au prix de la soumission
    const k = avant.findLastIndex((h) => h.etape === 'service');
    if (nombre(l.valeur) && ecartJours(jourVente(l), ymd(new Date(le))) > 30) { if (k >= 0) avant[k] = { ...avant[k], vente: nombre(l.valeur) }; else avant.unshift({ le: l.etape_depuis, par, texte: 'Vente précédente', type: 'modif', vente: nombre(l.valeur) }); }
  } else if (deja && !revendue) {
    // Le montant a été corrigé à la main depuis : la correction reste sur la dernière vente
    const k = avant.findLastIndex((h) => h.vente > 0), ecart = cent(nombre(l.valeur) - somme(avant, 'vente'));
    if (k >= 0 && ecart) avant[k] = { ...avant[k], vente: Math.max(0, cent(avant[k].vente + ecart)) };
  }
  const historique = [...avant.map((h) => (ref && h.ref === ref ? { ...h, vente: 0 } : h)), { le, par, texte, type: 'modif', vente: nombre(montant), ...(ref ? { ref } : {}) }];
  return { valeur: cent(somme(historique, 'vente')), relance_le: null, relance_heure: '', activite: '', ...(services.length === 1 && !(l.services_vendus || []).length ? { services_vendus: services } : {}),
    ...(l.etape === 'service' && !ancienClient(l) ? { historique } : { etape: 'service', etape_depuis: le, perdu_raison: '', historique: [...historique, { le, par, texte: `Déplacé vers « ${client} »`, type: 'etape', etape: 'service' }] }) };
}
// Une soumission vendue remise en préparation : sa vente ne compte plus. Rien à faire si elle n'avait pas été notée.
export function annulerVente(l, ref, texte, par, le = new Date().toISOString()) {
  const montant = somme((l.historique || []).filter((h) => h.ref === ref), 'vente');
  return montant ? { valeur: Math.max(0, cent(nombre(l.valeur) - montant)), historique: [...l.historique.map((h) => (h.ref === ref ? { ...h, vente: 0 } : h)), { le, par, texte, type: 'modif' }] } : null;
}
// Les ventes d'un client : une date et un montant chacune
export function ventesDe(l) {
  if (ancienClient(l)) return [];
  const notees = (l.historique || []).filter((h) => 'vente' in h), liste = notees.filter((h) => h.vente > 0).map((h) => ({ jour: ymd(new Date(h.le)), montant: Number(h.vente) })).sort((a, b) => a.jour.localeCompare(b.jour));
  if (l.etape !== 'service') return liste; // de retour dans le pipeline pour un autre projet : ses ventes passées restent
  if (!notees.length || (!liste.length && nombre(l.valeur))) return [{ jour: jourVente(l), montant: nombre(l.valeur) }];
  const ecart = cent(nombre(l.valeur) - somme(liste, 'montant'));
  if (liste.length && ecart) liste.at(-1).montant = Math.max(0, cent(liste.at(-1).montant + ecart));
  return liste;
}
export const jourVente = (l) => ymd(new Date((l.historique || []).filter((h) => h.etape === 'service').pop()?.le || l.etape_depuis));
const jourPerte = (l) => ymd(new Date((l.historique || []).filter((h) => h.etape === 'perdu').pop()?.le || l.etape_depuis));
// Le montant unique seulement : le montant mensuel n'est jamais additionné avec lui
export function bilanVentes(leads, de, a) {
  const dans = (jour) => jour >= de && jour <= a;
  const parClient = leads.map((l) => [l, ventesDe(l)]), ventes = parClient.flatMap(([, v]) => v).filter((v) => dans(v.jour)), gagnes = parClient.filter(([, v]) => v.some((x) => dans(x.jour))).map(([l]) => l), perdus = leads.filter((l) => l.etape === 'perdu' && dans(jourPerte(l)));
  const recus = leads.filter((l) => !importe(l) && dans(ymd(new Date(l.cree_le))));
  // Le délai de vente se mesure sur la première vente d'un client seulement
  const cycle = parClient.filter(([, v]) => v.length && dans(v[0].jour)).map(([l, v]) => Math.max(0, ecartJours(ymd(new Date(l.cree_le)), v[0].jour)));
  const montant = cent(somme(ventes, 'montant')), decides = gagnes.length + perdus.length;
  return { gagnes, perdus, recus, montant, taux: decides ? (gagnes.length / decides) * 100 : null, cycle: cycle.length ? somme(cycle, (x) => x) / cycle.length : null, moyenne: ventes.length ? montant / ventes.length : null };
}

// Délai avant le premier contact, en heures : la médiane, pour qu'un seul lead oublié ne fausse pas tout
export function premierContact(leads) {
  const l = leads.map((x) => { const h = (x.historique || []).filter((y) => ['appel', 'courriel', 'texto'].includes(y.type)).map((y) => new Date(y.le)).sort((a, b) => a - b)[0]; return h ? Math.max(0, (h - new Date(x.cree_le)) / 36e5) : null; }).filter((x) => x !== null).sort((a, b) => a - b);
  return l.length ? (l[Math.floor((l.length - 1) / 2)] + l[Math.ceil((l.length - 1) / 2)]) / 2 : null;
}
// Vitesse de vente : ce que le pipeline rapporte par jour au rythme actuel
export const vitesseVente = (ouverts, { taux, moyenne, cycle }) => (ouverts && taux && moyenne && cycle >= 1 ? (ouverts * (taux / 100) * moyenne) / cycle : null);

// ---------- Couleurs ----------
// Texte lisible sur une couleur choisie par l'entreprise : foncé ou blanc, le plus contrasté
export function encre(hex) {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  return (l + 0.05) / 0.0676 > 1.05 / (l + 0.05) ? '#242426' : '#ffffff';
}
export const contraste = (a, b) => { const l = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((t, c, i) => t + c * [0.2126, 0.7152, 0.0722][i], 0.05); const [x, y] = [l(a), l(b)]; return Math.max(x, y) / Math.min(x, y); };
// Équipes : ordre fixe, validé pour les daltoniens ; le nom de l'équipe est toujours écrit à côté
export const COULEURS_EQUIPE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

// ---------- Météo : une ligne par jour, d'après les périodes d'Environnement Canada ----------
const JOURS_EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export function resumerMeteo(periodes, aujourdhui = ymd()) {
  const parJour = {};
  for (const p of periodes || []) {
    const mots = String(p.period?.value?.en || '').toLowerCase(), rang = JOURS_EN.findIndex((j) => mots.startsWith(j));
    if (rang < 0) continue;
    const jour = plusJours(aujourdhui, (rang - midi(aujourdhui).getDay() + 7) % 7), nuit = mots.includes('night');
    if (nuit && parJour[jour]) continue; // le jour l'emporte sur la nuit : les chantiers roulent le jour
    const texte = p.abbreviatedForecast?.textSummary?.fr || '', quantite = p.precipitation?.accumulation;
    parJour[jour] = { texte, nuit, degres: p.temperatures?.temperature?.[0]?.value?.fr ?? null,
      genre: /neige|poudrerie/i.test(texte) ? 'neige' : /pluie|averse|orage|bruine|verglas/i.test(texte) ? 'pluie' : /soleil|ensoleill|dégag/i.test(texte) ? 'soleil' : 'nuage',
      mm: /pluie/i.test(quantite?.name?.fr || '') ? Number(quantite.amount?.value?.fr) || 0 : 0, rafales: Math.max(0, ...(p.winds?.periods || []).map((v) => Number(v.gust?.value?.fr) || 0)) };
  }
  return parJour;
}
