// Fausse base en mémoire : aucune donnée réelle, aucun envoi. Mêmes fonctions que base.js.
// genre : 'essai' (tests), 'toiture' (démonstration), 'equipe' (un employé de chantier), 'vide'
import { traiter } from '../supabase/functions/crm-client/coeur.js';
import { coffre } from '../supabase/functions/crm-client/quickbooks.js';
import { signer } from '../supabase/functions/crm-client/commun.js';

export function baseEssai(genre) {
  const JOUR = 864e5, copie = (x) => structuredClone(x), maintenant = Date.now();
  const deux = (n) => String(n).padStart(2, '0'), ymd = (d) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
  const jour = (j) => { const d = new Date(maintenant); d.setDate(d.getDate() + j); return ymd(d); };
  const il_y_a = (j) => new Date(maintenant - j * JOUR).toISOString();
  const a = (j, h) => { const d = new Date(`${jour(j)}T00:00:00`); d.setMinutes(Math.round(h * 60)); return d.toISOString(); };
  const ouvrable = (j, sens = -1) => { let k = j; while ([0, 6].includes(new Date(`${jour(k)}T12:00:00`).getDay()) || /-(12-25|01-01)$/.test(jour(k))) k += sens; return k; };
  let n = 0, hasard = 7;
  const id = (p) => `${p}-${++n}`, alea = () => { hasard = (hasard * 16807) % 2147483647; return hasard / 2147483647; };
  const demo = ['toiture', 'equipe'].includes(genre), courriel = genre === 'equipe' ? 'samuel@exemple.test' : 'a@exemple.test';
  const T = Object.fromEntries(['membres', 'leads', 'soumissions', 'articles', 'taux', 'budgets', 'extras', 'factures', 'paiements', 'equipes', 'employes', 'chantiers', 'affectations', 'depenses', 'heures', 'photos', 'suivis', 'liens', 'essais', 'branchements', 'textos_refus', 'inscriptions', 'quickbooks', 'virements', 'courriels', 'boites', 'appareils', 'appareils_codes', 'recup_codes', 'autres'].map((t) => [t, []]));
  let etapes = [], preferences = null;
  const mettre = (t, x) => { const l = { id: x.id || id(t), compagnie_id: 'c1', ...x }; T[t].push(l); return l; };
  const compagnie = { id: 'c1', nom: 'Toitures Essai', couleur: '#26364a', accent: '#f2b04a', adresse: '1, rue Fictive, Longueuil', telephone: '450 555-0100', courriel: 'info@exemple.test', rbq: '0000-0000-00', production: true };
  const reglages = { compagnie_id: 'c1', avis_courriel: ['vente', 'chantier', 'facture', 'demande', 'question', 'refus', 'virement'], script: '', services: genre === 'vide' ? [] : [{ cle: 'plat', nom: 'Toit plat' }, { cle: 'pente', nom: 'Toit en pente' }, { cle: 'entretien', nom: 'Entretien et réparation' }] };
  if (genre !== 'vide') Object.assign(reglages, { no_tps: '123456789 RT0001', no_tvq: '1234567890 TQ0001' });
  mettre('membres', { courriel: 'a@exemple.test', nom: 'Alex Essai', role: 'proprietaire', objectif: 0 });

  const lead = (id, entreprise, etape, plus = {}) => mettre('leads', { id, entreprise, etape, contact: entreprise, telephone: `450 555-01${deux(id)}`, courriel: `client${id}@exemple.test`, source: 'Site web', relance_le: null, relance_heure: '', activite: '', valeur: Number(id) * 1500, mensuel: 0, perdu_raison: '', consentement: true, ne_pas_appeler: false, publicite: '', services: [], services_vendus: [], adresse: '', lat: null, lng: null, responsable: 'Alex Essai', etape_depuis: il_y_a(2), cree_le: il_y_a(3), maj_le: il_y_a(1), historique: [], ...plus });
  if (genre === 'essai') {
    reglages.services = [{ cle: 'plat', nom: 'Toit plat' }, { cle: 'pente', nom: 'Toit en pente' }, { cle: 'piege', nom: '<img src=x onerror="parent.piege=1">' }];
    mettre('articles', { id: 'a1', nom: 'Solins et drains', description: 'Remplacement <b>complet</b>.', quantite: 1, prix: 850, cout: 0, heures: 0 });
    lead('1', 'Julie Exemple', 'nouveau', { relance_le: jour(-1) }); lead('2', 'Marc Modèle', 'appele', { maj_le: il_y_a(20) }); lead('3', 'Paul <img src=x onerror="parent.piege=1">', 'rendez_vous');
  }
  if (demo) demonstration();

  // ---------- Toitures Essai : une petite entreprise complète, tout est inventé ----------
  function demonstration() {
    const CONDITIONS = reglages.conditions = 'Les travaux sont garantis 5 ans sur la main-d’œuvre.\n\nToute modification est approuvée par écrit avant d’être faite.\n\nLe terrain est nettoyé chaque soir.';
    Object.assign(reglages, { avis_lien: 'https://exemple.test/avis', objectif_ventes: 75000, frais_generaux: 14500, marge_cible: 38, commission: 5, depot: 20, retenue: 10, delai_paiement: 30, charges: 32, heures_semaine: 40, no_tps: '000000000 RT0001', no_tvq: '0000000000 TQ0001', paiement_texte: 'Virement à paiements@exemple.test ou chèque au nom de Toitures Essai.' });
    T.membres[0].objectif = 45000; mettre('membres', { courriel: 'camille@exemple.test', nom: 'Camille Vente', role: 'membre', objectif: 30000 }); mettre('membres', { courriel: 'samuel@exemple.test', nom: 'Samuel Chef', role: 'equipe', objectif: 0 });
    for (const [nom, description, prix, cout, heures] of [['Membrane élastomère, pied carré', 'Deux plis, soudée au chalumeau, garantie de 15 ans sur la main-d’œuvre.', 19, 6.4, 0.09], ['Bardeaux d’asphalte, pied carré', 'Bardeaux architecturaux, sous-couche et clous compris.', 7.5, 2.7, 0.035], ['Arrachage et disposition', 'Conteneur, transport et frais d’écocentre.', 1850, 780, 9], ['Solins de cheminée', 'Remplacement des solins en acier prépeint.', 950, 210, 5], ['Puits de lumière', 'Fourni et posé, avec solins.', 1450, 610, 5.5], ['Ventilateur de toit', 'Fourni et posé.', 525, 165, 2]]) mettre('articles', { nom, description, quantite: 1, prix, cout, heures });
    const EQ = [['Équipe Nord', '#257de0', [['Samuel Chef', 'Couvreur', 36, true], ['Karim Essai', 'Couvreur', 31], ['Louis Modèle', 'Manœuvre', 25]]], ['Équipe Sud', '#f47230', [['Nadia Fictive', 'Couvreuse', 35, true], ['Tomas Démo', 'Couvreur', 30], ['Felix Invention', 'Apprenti', 24]]], ['Entretien', '#00b894', [['Mireille Exemple', 'Technicienne', 33, true], ['Jonas Factice', 'Manœuvre', 25]]]];
    const equipes = EQ.map(([nom, couleur, gens]) => { const q = mettre('equipes', { nom, couleur, actif: true }); q.gens = gens.map(([nom2, metier, taux, chef]) => { const x = mettre('employes', { nom: nom2, metier, equipe_id: q.id, telephone: '450 555-0199', courriel: nom2 === 'Samuel Chef' ? 'samuel@exemple.test' : '', chef: Boolean(chef), actif: true }); mettre('taux', { employe_id: x.id, depuis: jour(-500), taux: taux - 1.5, charges: 32 }); mettre('taux', { employe_id: x.id, depuis: jour(-120), taux, charges: 32 }); return x; }); return q; });
    // nom, ville, lat, lng, service, contrat, heures, matériaux, état, avancement, équipe, début (jours), durée, facteurs (heures, matériaux), personnes là maintenant
    const CH = [['Toiture Lavoie-Fictif', 'Longueuil', 45.531, -73.518, 'plat', 38500, 210, 11200, 'en_cours', 60, 0, -6, 9, 1.02, 0.98, 3], ['Duplex Démo', 'Saint-Lambert', 45.501, -73.507, 'pente', 21400, 128, 6100, 'en_cours', 45, 1, -4, 7, 1.34, 1.05, 3], ['Garage Modèle', 'Boucherville', 45.591, -73.436, 'plat', 9800, 52, 2900, 'planifie', 0, 1, 4, 3, 1, 1, 0], ['Condos Imaginaires', 'Brossard', 45.458, -73.465, 'plat', 64500, 340, 19800, 'planifie', 0, 0, 6, 12, 1, 1, 0], ['Fuite, école Essai', 'Chambly', 45.449, -73.287, 'entretien', 2450, 14, 420, 'en_cours', 70, 2, -1, 2, 1.1, 1.2, 1], ['Entretien, centre Fictif', 'Beloeil', 45.568, -73.205, 'entretien', 3900, 22, 600, 'planifie', 0, 2, 2, 2, 1, 1, 0], ['Maison Exemple', 'Saint-Bruno', 45.533, -73.348, 'pente', 17800, 105, 5200, 'a_planifier', 0, null, 0, 0, 1, 1, 0], ['Atelier Invention', 'Varennes', 45.683, -73.437, 'plat', 28900, 160, 8700, 'a_planifier', 0, null, 0, 0, 1, 1, 0], ['Résidence Factice', 'Candiac', 45.383, -73.517, 'pente', 24600, 140, 7100, 'en_pause', 30, 1, -14, 6, 1.05, 1, 0],
      ['Toit plat, rue Démo', 'Longueuil', 45.545, -73.49, 'plat', 31200, 172, 9300, 'termine', 100, 0, -24, 8, 0.96, 1.01, 0], ['Bardeaux, famille Essai', 'La Prairie', 45.417, -73.497, 'pente', 18900, 118, 5600, 'termine', 100, 1, -30, 6, 1.28, 1.04, 0], ['Commerce Modèle', 'Sainte-Julie', 45.587, -73.333, 'plat', 52800, 280, 15900, 'termine', 100, 0, -58, 13, 0.94, 0.97, 0], ['Chalet Fictif', 'Mont-Saint-Hilaire', 45.562, -73.191, 'pente', 22300, 132, 6600, 'termine', 100, 1, -75, 7, 1.12, 1, 0], ['Réparation, clinique Démo', 'Brossard', 45.47, -73.45, 'entretien', 4200, 24, 700, 'termine', 100, 2, -40, 3, 0.9, 1, 0]];
    CH.forEach(([nom, ville, lat, lng, service, contrat, prevu, mat, statut, avancement, q, debut, duree, kh, km, la], i) => {
      const numero = 2001 + i, client = { nom: `${nom.split(/[ ,]+/).pop()} (client inventé)`, telephone: `450 555-01${deux(20 + i)}`, courriel: `chantier${i + 1}@exemple.test` }, fini = statut === 'termine', commence = ['en_cours', 'en_pause', 'termine'].includes(statut);
      const c = mettre('chantiers', { numero, nom, client, adresse: `${i + 1}, rue Fictive, ${ville}`, lat, lng, statut, service, lead_id: null, soumission_id: null, avancement, taches: ['Protéger le terrain et les plantes', 'Arrachage', 'Pose de la membrane ou des bardeaux', 'Solins et finition', 'Nettoyage et photos'].map((texte, k) => ({ id: `t${i}-${k}`, texte, fait: k < Math.round(avancement / 20), par: 'Samuel Chef', le: il_y_a(2) })), notes: commence ? [{ le: il_y_a(-debut), par: 'Alex Essai', type: 'etape', texte: 'Étape : En cours (premier pointage)' }, { le: il_y_a(Math.max(0.2, -debut - 1)), par: 'Samuel Chef', texte: 'Entrée par la cour arrière. Le voisin demande de garder l’allée libre.' }] : [], debut_reel: commence ? jour(debut) : null, fin_reelle: fini ? jour(debut + duree) : null, cree_le: il_y_a(Math.max(3, 12 - debut)), maj_le: il_y_a(fini ? -(debut + duree) : 0.4) });
      const main = Math.round(prevu * 41);
      mettre('budgets', { chantier_id: c.id, heures_auto: false, main_oeuvre_auto: true, contrat, heures: prevu, main_oeuvre: main, materiaux: mat, sous_traitance: 0, equipement: Math.round(contrat * 0.02), permis: Math.round(contrat * 0.03), autre: 0, commission: 5, retenue: contrat > 30000 ? 10 : 0 });
      if (q !== null) mettre('affectations', { chantier_id: c.id, equipe_id: equipes[q].id, debut: jour(ouvrable(debut, 1)), fin: jour(ouvrable(debut + duree, 1)), heure_debut: '07:00', heure_fin: '15:30', fin_semaine: false, note: i === 0 ? 'Livraison des matériaux à 8 h.' : '' });
      if (commence) {
        const jours = []; for (let j = debut; j <= Math.min(-1, debut + duree); j += 1) if (ouvrable(j) === j) jours.push(j);
        const faites = prevu * kh * (avancement / 100), gens = equipes[q].gens, parJour = Math.min(10.5, faites / Math.max(1, jours.length * gens.length));
        for (const j of jours) for (const x of gens) { const h = Math.max(1, parJour + (alea() - 0.5) * 0.6); mettre('heures', { employe_id: x.id, chantier_id: c.id, genre: 'travail', debut: a(j, 7 + alea() * 0.2), fin: a(j, 7 + h + 0.5), pause: 30, majoration: 1, approuve: j < -7, note: '', corrige_par: '', lat: null, lng: null }); }
        for (let k = 0; k < la; k += 1) mettre('heures', { employe_id: gens[k].id, chantier_id: c.id, genre: 'travail', debut: new Date(maintenant - (3.2 + k * 0.1 + i * 0.35) * 36e5).toISOString(), fin: null, pause: 0, majoration: 1, approuve: false, note: '', corrige_par: '', lat: null, lng: null });
        const achete = mat * km * (fini ? 1 : Math.min(1, avancement / 100 + 0.25));
        mettre('depenses', { chantier_id: c.id, categorie: 'materiaux', fournisseur: 'Matériaux Fictifs', montant: Math.round(achete * 0.7), le: jour(debut), note: '', recu: null, par: 'a@exemple.test' }); mettre('depenses', { chantier_id: c.id, categorie: 'materiaux', fournisseur: 'Quincaillerie Démo', montant: Math.round(achete * 0.3), le: jour(Math.min(0, debut + 2)), note: 'Vis, scellant et solins', recu: null, par: 'samuel@exemple.test' });
        mettre('depenses', { chantier_id: c.id, categorie: 'permis', fournisseur: 'Conteneurs Modèle', montant: Math.round(contrat * 0.03), le: jour(debut), note: 'Conteneur', recu: null, par: 'a@exemple.test' });
        const lignes = (nom, montant) => [{ nom, montant: Math.round(montant * 100) / 100 }], facture = (type, montant, quand, statut2, paye) => { const f = mettre('factures', { numero: 3001 + T.factures.length, chantier_id: c.id, type, client: { ...client, adresse: c.adresse }, lignes: lignes(type === 'depot' ? 'Dépôt de 20 % à la signature' : 'Travaux exécutés', montant), retenue_pct: 0, le: jour(quand), echeance: jour(quand + 30), note: '', statut: statut2, envoyee_le: statut2 === 'envoyee' ? il_y_a(-quand) : null, cree_le: il_y_a(-quand) }), t = montant * 1.14975; if (paye) mettre('paiements', { facture_id: f.id, montant: Math.round(t * paye * 100) / 100, le: jour(Math.min(0, quand + 12)), moyen: 'Virement', note: '' }); return f; };
        facture('depot', contrat * 0.2, debut - 6, 'envoyee', 1);
        if (fini) facture('finale', contrat * 0.8, debut + duree, i === 10 ? 'brouillon' : 'envoyee', [10, 12].includes(i) ? 0 : i === 11 ? 0.5 : i === 9 ? 0 : 1);
      }
      if (i === 1) mettre('extras', { chantier_id: c.id, titre: 'Contreplaqué pourri à remplacer', description: 'Environ 6 feuilles près de la cheminée.', montant: 1450, heures: 10, materiaux: 420, main_oeuvre: 410, statut: 'propose', accepte_par: '', cree_le: il_y_a(1) });
      if (i === 0) mettre('extras', { chantier_id: c.id, titre: 'Deux ventilateurs ajoutés', description: '', montant: 1050, heures: 4, materiaux: 330, main_oeuvre: 164, statut: 'accepte', accepte_par: 'Lavoie-Fictif, par courriel', cree_le: il_y_a(4) });
    });
    const src = ['Publicité Meta', 'Référence', 'Site web', 'Appel direct'], qui = ['Alex Essai', 'Camille Vente'], cree = (age) => [{ le: il_y_a(age), par: 'Alex Essai', type: 'creation', texte: 'Client ajouté', etape: 'nouveau' }], appel = (age) => ({ le: il_y_a(age), par: 'Camille Vente', type: 'appel', texte: 'Appel : rejoint', resultat: 'Rejoint' });
    const L = (id2, nom, etape, plus) => lead(id2, nom, etape, { source: src[Number(id2) % 4], responsable: qui[Number(id2) % 2], adresse: `${id2}, avenue Inventée, Longueuil`, ...plus });
    L('1', 'Julie Exemple', 'nouveau', { valeur: 14500, activite: 'Appel', relance_le: jour(0), relance_heure: '10:30', services: ['plat'], cree_le: il_y_a(1), historique: [...cree(1), { le: il_y_a(1), par: 'Alex Essai', type: 'note', texte: 'Fuite près de la cheminée, visible depuis novembre.' }] });
    L('2', 'Marc Modèle', 'nouveau', { valeur: 9000, services: ['pente'], cree_le: il_y_a(2), historique: cree(2) }); L('3', 'Condos Fictifs', 'appele', { valeur: 48000, activite: 'Rencontre', relance_le: jour(2), services: ['plat', 'entretien'], cree_le: il_y_a(9), historique: [...cree(9), appel(8)] });
    L('4', 'Garage Démo', 'appele', { valeur: 7200, maj_le: il_y_a(18), services: ['plat'], cree_le: il_y_a(26), historique: [...cree(26), appel(20)] }); L('5', 'Sophie Invention', 'rendez_vous', { valeur: 19500, activite: 'Rencontre', relance_le: jour(-1), services: ['pente'], cree_le: il_y_a(12), historique: [...cree(12), appel(10)] });
    L('6', 'École Imaginaire', 'formation', { valeur: 41500, activite: 'Relance', relance_le: jour(4), services: ['plat'], cree_le: il_y_a(19), historique: [...cree(19), appel(17)] });
    // Une année de ventes et de pertes, pour les tendances
    let k = 7;
    for (let m = 0; m < 12; m += 1) for (let v = 0; v < 4 + Math.round(alea() * 3); v += 1) {
      const age = m * 30.4 + alea() * 22 + 1, gagne = alea() < 0.42 || v < 2, service = ['plat', 'pente', 'entretien'][Math.floor(alea() * 3)], valeur = Math.round((service === 'entretien' ? 2500 + alea() * 3000 : 12000 + alea() * 26000) / 50) * 50, avant = age + 8 + alea() * 25;
      L(String(k++), `Client fictif ${k}`, gagne ? 'service' : 'perdu', { valeur, services: [service], services_vendus: gagne ? [service] : [], perdu_raison: gagne ? '' : ['Prix trop élevé', 'A choisi un concurrent', 'Projet remis', 'Pas de réponse'][Math.floor(alea() * 4)], etape_depuis: il_y_a(age), maj_le: il_y_a(age), cree_le: il_y_a(avant), historique: [...cree(avant), appel(avant - 0.05 - alea() * 0.6), { le: il_y_a(age), par: 'Alex Essai', type: 'etape', texte: 'Changement d’étape', etape: gagne ? 'service' : 'perdu' }] });
    }
    const S1 = (numero, nom, statut, lignes, plus = {}) => mettre('soumissions', { numero, lead_id: null, client: { nom, adresse: '1, rue Fictive, Longueuil', courriel: 'client@exemple.test', telephone: '450 555-0150' }, lignes, rabais: 0, depot_pct: 20, valide_jusqua: jour(12), debut_prevu: jour(25), note: '', statut, options_choisies: null, cree_le: il_y_a(4), ...plus });
    const art = (i, quantite, optionnel = false) => { const { nom, description, prix, cout, heures } = T.articles[i]; return { nom, description, quantite, prix, cout, heures, optionnel }; };
    S1(1001, 'École Imaginaire', 'ouverte', [art(0, 1900), art(2, 1), art(5, 2, true)], { lead_id: '6', envoyee_le: il_y_a(3), ouverte_le: il_y_a(2.8), conditions: CONDITIONS }); S1(1002, 'Condos Fictifs', 'brouillon', [art(0, 2200), art(2, 2)], { lead_id: '3' }); S1(1003, 'Sophie Invention', 'lue', [art(1, 2100), art(3, 1), art(4, 1, true)], { lead_id: '5', valide_jusqua: jour(2), envoyee_le: il_y_a(1), ouverte_le: il_y_a(0.9), lue_le: il_y_a(0.9), conditions: CONDITIONS });
    const suivi = (numero, type, age, texte, par) => mettre('suivis', { genre: 'soumission', cible: T.soumissions.find((s) => s.numero === numero).id, type, texte, par, le: il_y_a(age) });
    suivi(1001, 'envoi', 3, 'client6@exemple.test', 'Alex Essai'); suivi(1001, 'ouverture', 2.8, '', 'École Imaginaire'); suivi(1001, 'question', 0.3, 'Est-ce que la garantie couvre aussi les solins ?', 'École Imaginaire');
    suivi(1003, 'envoi', 1, 'client5@exemple.test', 'Camille Vente'); suivi(1003, 'ouverture', 0.9, '', 'Sophie Invention'); suivi(1003, 'lecture', 0.899, '', 'Sophie Invention');
  }

  // ---------- Règles de la vraie base, imitées pour les essais ----------
  const etat = { connecte: genre !== 'essai', panne: false, oublie: false, journal: [], courriels: [], courrielPanne: false, televerses: new Map(), tables: T, reglages, compagnie, get etapes() { return etapes; }, get preferences() { return preferences; } };
  const refus = (code, message) => Object.assign(new Error(message), { code }), ecrire = (t) => { if (etat.panne || etat.sansReseau) throw new Error('Panne simulée'); etat.journal.push(t); };
  // Les mêmes limites que la vraie base (« check » des tables crm_*) : un essai ne doit pas accepter ce qu'elle refuse
  const min0 = (...l) => l.map((c) => [c, (v) => Number(v) >= 0]), pct = (...l) => l.map((c) => [c, (v) => Number(v) >= 0 && Number(v) <= 100]), plein = (c, n = Infinity) => [c, (v) => String(v).trim().length >= 1 && String(v).trim().length <= n], heure = (c) => [c, (v) => v === '' || /^[0-2]\d:[0-5]\d$/.test(v)], parmi = (c, ...l) => [c, (v) => l.includes(v)];
  const LIMITES = {
    soumissions: [['jours', (v) => Number(v) > 0], ...min0('rabais'), ...pct('depot_pct'), parmi('statut', 'brouillon', 'envoyee', 'ouverte', 'lue', 'acceptee', 'vendue', 'refusee', 'annulee')],
    articles: [plein('nom'), ['materiaux', Array.isArray], ...min0('prix', 'quantite', 'cout', 'heures')], affectations: [heure('heure_debut'), heure('heure_fin')], leads: [plein('entreprise', 160), ...min0('valeur', 'mensuel'), heure('relance_heure')],
    budgets: [...min0('autre', 'contrat', 'equipement', 'heures', 'main_oeuvre', 'materiaux', 'permis', 'sous_traitance'), ...pct('commission', 'retenue')], chantiers: [...pct('avancement'), parmi('statut', 'a_planifier', 'planifie', 'en_cours', 'en_pause', 'termine', 'annule')],
    depenses: [...min0('montant'), parmi('categorie', 'materiaux', 'sous_traitance', 'equipement', 'permis', 'autre')], employes: [plein('nom', 160), ['courriel', (v) => v === String(v).trim().toLowerCase()]], equipes: [plein('nom', 60), ['couleur', (v) => /^#[0-9a-f]{6}$/i.test(v)]],
    extras: [plein('titre'), ...min0('heures', 'main_oeuvre', 'materiaux'), parmi('statut', 'propose', 'accepte', 'refuse')], factures: [...pct('retenue_pct'), parmi('statut', 'brouillon', 'envoyee', 'annulee'), parmi('type', 'depot', 'progressive', 'finale', 'retenue')],
    heures: [plein('genre', 30), ['majoration', (v) => [1, 1.5, 2].includes(Number(v))], ['pause', (v) => Number(v) >= 0 && Number(v) <= 600]], paiements: [['montant', (v) => Number(v) > 0]], taux: [...min0('taux'), ['charges', (v) => Number(v) >= 0 && Number(v) <= 200]],
    reglages: [...pct('depot', 'retenue', 'commission', 'marge_cible'), ...min0('frais_generaux', 'objectif_ventes'), ['charges', (v) => Number(v) >= 0 && Number(v) <= 200], ['heures_semaine', (v) => Number(v) >= 0 && Number(v) <= 168], ['delai_paiement', (v) => Number(v) >= 0 && Number(v) <= 365], ['conditions', (v) => v.length <= 6000], ['avis_lien', (v) => v === '' || /^https:\/\//.test(v)]],
    compagnies: [plein('nom'), ['couleur', (v) => /^#[0-9a-f]{6}$/i.test(v)], ['accent', (v) => /^#[0-9a-f]{6}$/i.test(v)]]
  };
  const limites = (t, x) => {
    for (const [c, ok] of LIMITES[t] || []) if (x[c] !== undefined && x[c] !== null && !ok(x[c])) throw refus('23514', `new row for relation "crm_${t}" violates check constraint "crm_${t}_${c}_check"`);
    if (['heures', 'affectations'].includes(t) && x.debut && x.fin && x.fin < x.debut) throw refus('23514', `"crm_${t}_check"`);
  };
  const role = () => T.membres.find((m) => m.courriel === courriel)?.role, BUREAU = ['leads', 'soumissions', 'articles', 'taux', 'budgets', 'extras', 'factures', 'paiements', 'membres', 'suivis', 'quickbooks', 'virements'];
  // Le vendeur : mêmes règles que « crm_ventes_lire » et « crm_ventes_garder » de la base
  const DU_VENDEUR = ['membres', 'courriels', 'leads', 'soumissions', 'articles', 'suivis', 'equipes', 'employes', 'chantiers', 'affectations'], INTERNE = ['cout', 'heures', 'cout_st', 'majoration', 'qui', 'st_id'];
  const sans = (l, cles) => Object.fromEntries(Object.entries(l).filter(([k]) => !cles.includes(k))), sansCouts = (lignes, src) => (lignes || []).map((l, i) => ({ ...sans(l, [...INTERNE, 'src']), src: `${src}:${i}` }));
  const avecCouts = (lignes) => lignes.map((l) => { const [g, i, k] = String(l.src || '').split(':'), vu = g === 'a' ? T.articles.find((a) => a.id === i) : g === 'm' ? reglages.modeles?.find((m) => m.cle === i)?.lignes[k] : g === 's' ? T.soumissions.find((x) => x.id === i)?.lignes[k] : null; return { ...sans(l, [...INTERNE, 'src']), ...Object.fromEntries(INTERNE.filter((c) => vu?.[c] !== undefined).map((c) => [c, vu[c]])) }; });
  const vueVendeur = (t, x) => (role() !== 'vendeur' ? x : t === 'soumissions' ? { ...x, lignes: sansCouts(x.lignes, `s:${x.id}`) } : t === 'articles' ? { ...sans(x, ['cout', 'heures', 'materiaux']), src: `a:${x.id}` } : x);
  const deVendeur = (t, x) => (role() === 'vendeur' && t === 'soumissions' && x.lignes ? { ...x, lignes: avecCouts(x.lignes) } : x);
  const permis = (t) => { if (role() === 'vendeur' && !DU_VENDEUR.includes(t)) throw refus('42501', 'refusé'); if (['liens', 'essais'].includes(t) || (role() === 'equipe' && BUREAU.includes(t))) throw refus('42501', 'refusé'); };
  const visible = (t, x) => {
    if (role() === 'vendeur' && t === 'courriels') return Boolean(x.lead_id);
    if (role() !== 'equipe' || !['heures', 'depenses'].includes(t)) return true;
    const m = T.employes.find((y) => y.courriel === courriel);
    return t === 'depenses' ? x.par === courriel : !x.fin || x.employe_id === m?.id || Boolean(m?.chef && T.employes.find((y) => y.id === x.employe_id)?.equipe_id === m.equipe_id);
  };
  const DEFAUTS = { chantiers: () => ({ cree_le: il_y_a(0), maj_le: il_y_a(0) }), leads: () => ({ cree_le: il_y_a(0), maj_le: il_y_a(0), etape_depuis: il_y_a(0), valeur: 0, mensuel: 0, historique: [], services: [], services_vendus: [] }), soumissions: () => ({ cree_le: il_y_a(0) }), factures: () => ({ cree_le: il_y_a(0) }), heures: () => ({ approuve: false, majoration: 1, corrige_par: '' }), equipes: () => ({ actif: true }) };
  // Le vrai moteur du serveur, branché sur ces tables : les courriels sont gardés dans etat.courriels, aucun ne part
  const lignesDe = (t) => ({ compagnies: [compagnie, ...T.autres], reglages: [reglages], etapes })[t] || T[t];
  const colle = (x, f) => Object.entries(f).every(([k, v]) => (Array.isArray(v) ? v.includes(x[k]) : v == null ? x[k] == null : x[k] === v));
  const db = {
    un: async (t, f) => copie(lignesDe(t).find((x) => colle(x, f)) || null), tous: async (t, f) => copie(lignesDe(t).filter((x) => colle(x, f))),
    maj: async (t, i, champs, f = {}) => { const l = lignesDe(t).find((x) => (t === 'reglages' ? x.compagnie_id : x.id) === i && colle(x, f)); return l ? copie(Object.assign(l, copie(champs))) : null; },
    retirer: async (t, f) => { T[t] = T[t].filter((x) => !colle(x, f)); },
    inserer: async (t, x) => { if (t === 'paiements' && x.reference && T.paiements.some((y) => y.reference === x.reference)) throw refus('23505', 'déjà inscrit'); if (t === 'virements' && T.virements.some((y) => y.compagnie_id === x.compagnie_id && y.cle === x.cle)) throw refus('23505', 'déjà reçu'); return copie(mettre({ compagnies: 'autres', reglages: 'autres' }[t] || t, { ...DEFAUTS[t]?.(), ...copie(x) })); }, prendre: async (cle, max, depuis, le) => { if (T.essais.filter((x) => x.cle === cle && x.le >= depuis).length >= max) return false; T.essais.push({ cle, le }); return true; }
  };
  const poster = async (m) => { if (etat.courrielPanne) throw new Error('Panne du courriel simulée'); etat.courriels.push(m); return true; };
  // Sans les services, l'entreprise d'essai a sa boîte reliée : ses courriels aux clients sont gardés comme les autres
  const boitePrete = async () => true;
  const envoiBoite = async (x, c, par, m) => { await poster({ de: m.de, to: m.to, repondreA: par, subject: m.subject, html: m.html, attachments: (m.pieces || []).map((p) => ({ filename: p.nom, contenu: new TextDecoder().decode(Uint8Array.from(atob(p.base64), (o) => o.charCodeAt(0))) })) }); return 'gmail'; };
  // Faux Stripe, Twilio et Meta : allumés avec etat.services = true ; chaque appel est gardé dans etat.appels
  const site = new URL('..', location.href).href.replace(/\/$/, '');
  etat.services = demo; etat.appels = []; etat.reponses = {}; etat.comptes = [];
  const faux = (nom, defaut) => async (methode, chemin, p, plus = {}) => { etat.appels.push({ nom, methode, chemin, p, plus }); const r = Object.entries(etat.reponses).find(([k]) => chemin.startsWith(k))?.[1]; if (r instanceof Error) throw r; return copie(r ?? defaut(chemin, p)); };
  // Faux Stripe : garde ses prix, ses clients et ses abonnements ; mettre etat.stripe.taxes = [] pour une TPS/TVQ oubliée
  const st = etat.stripe = { prix: [], abonnements: [], sessions: [], taxes: [{ country: 'CA', country_options: { ca: { type: 'standard' } } }, { country: 'CA', country_options: { ca: { type: 'province_standard', province_standard: { province: 'QC' } } } }] };
  const fauxStripe = faux('stripe', (c, p) => {
    const q = new URLSearchParams(c.split('?')[1] || ''), abo = /^subscriptions\/(.+)$/.exec(c), ses = /^checkout\/sessions\/(.+)\/expire$/.exec(c);
    if (c === 'tax/settings') return { status: 'active' };
    if (c.startsWith('tax/registrations?')) return { data: st.taxes };
    if (c.startsWith('prices?')) return { data: st.prix.filter((x) => x.lookup_key === q.get('lookup_keys[]')) };
    if (c === 'prices') { const x = { id: `price_${st.prix.length + 1}`, ...p }; st.prix.push(x); return x; }
    if (c === 'customers') return { id: 'cus_1' };
    if (c.startsWith('payment_methods/')) return { card: { brand: 'visa', last4: '4242' } };
    if (c.startsWith('customers/')) return { id: 'cus_1', invoice_settings: { default_payment_method: 'pm_1' } };
    if (c.startsWith('subscriptions?')) return { data: st.abonnements.filter((x) => x.customer === q.get('customer')) };
    if (abo) { const x = st.abonnements.find((y) => y.id === abo[1]); if (p?.items) x.items.data = [{ id: p.items[0].id, price: st.prix.find((y) => y.id === p.items[0].price) }]; return x; }
    if (c.startsWith('checkout/sessions?')) return { data: st.sessions.filter((x) => x.status === 'open' && x.customer === q.get('customer')) };
    if (ses) { st.sessions.find((x) => x.id === ses[1]).status = 'expired'; return {}; }
    if (c === 'checkout/sessions' && p.mode === 'subscription') st.sessions.push({ id: `cs_${st.sessions.length + 1}`, status: 'open', customer: p.customer });
    return { id: 'acct_1', charges_enabled: true, url: `https://paiement.test/${c}` };
  });
  // Faux QuickBooks : garde ses fiches, refuse les doublons et les vieux jetons, calcule ses taxes comme le vrai
  const refusQb = (statut, code, Detail = code) => Object.assign(new Error(Detail), { statut, code }), coffreEssai = coffre('phrase d’essai'), rond = (v) => Math.round(v * 100 + 1e-6) / 100;
  const qb = etat.qb = { jeton: 0, n: 100, panne: null, arrondi: 0, demandes: new Map(), Customer: [], Vendor: [], Invoice: [], Payment: [], Item: [], CompanyInfo: [{ CompanyName: 'Livres de Toitures Essai' }], Preferences: [{ SalesFormsPrefs: { CustomTxnNumbers: true }, CurrencyPrefs: { HomeCurrency: { value: 'CAD' }, MultiCurrencyEnabled: false } }],
    Account: [{ Id: '1', Name: 'Ventes', AccountType: 'Income', AccountSubType: 'SalesOfProductIncome' }, { Id: '2', Name: 'Services', AccountType: 'Income', AccountSubType: 'ServiceFeeIncome' }], TaxRate: [{ Id: '1', RateValue: 5 }, { Id: '2', RateValue: 9.975 }, { Id: '3', RateValue: 13 }],
    TaxCode: [{ Id: '9', Name: 'TVH', SalesTaxRateList: { TaxRateDetail: [{ TaxRateRef: { value: '3' } }] } }, { Id: '7', Name: 'TPS/TVQ QC - 9,975', SalesTaxRateList: { TaxRateDetail: [{ TaxRateRef: { value: '1' } }, { TaxRateRef: { value: '2' } }] } }] };
  const trouverQb = (type, i) => { const o = qb[type].find((y) => y.Id === String(i)); if (!o) throw refusQb(400, '610', 'Object Not Found'); return o; };
  const ecrireQb = (chemin, corps) => {
    const type = { customer: 'Customer', item: 'Item', invoice: 'Invoice', payment: 'Payment' }[chemin.split('?')[0]], vider = /void/.test(chemin);
    let o = corps.Id && trouverQb(type, corps.Id);
    if (o && o.SyncToken !== corps.SyncToken) throw refusQb(400, '5010', 'Stale Object');
    if (type === 'Payment') { const i = trouverQb('Invoice', (corps.Line || o.Line)[0].LinkedTxn[0].TxnId), avant = o ? o.Line[0].Amount : 0, apres = vider ? 0 : corps.Line[0].Amount; if (apres > i.Balance + avant + 0.001) throw refusQb(400, '6000', 'Trop payé'); i.Balance = rond(i.Balance + avant - apres); }
    if (vider) return Object.assign(o, type === 'Payment' ? { TotalAmt: 0, Line: [{ ...o.Line[0], Amount: 0 }] } : { TotalAmt: 0, Balance: 0 }, { annule: true, SyncToken: String(Number(o.SyncToken) + 1) });
    if (type === 'Customer' && [...qb.Customer, ...qb.Vendor].some((y) => y.DisplayName.toLowerCase() === corps.DisplayName.toLowerCase())) throw refusQb(400, '6240', 'Duplicate Name Exists Error');
    if (type === 'Item' && !corps.IncomeAccountRef) throw refusQb(400, '6000', 'IncomeAccountRef');
    if (type === 'Invoice' && !o) {
      if (!qb.Customer.some((y) => y.Id === corps.CustomerRef.value) || corps.Line.some((l) => !qb.Item.some((y) => y.Id === l.SalesItemLineDetail.ItemRef.value))) throw refusQb(400, '2500', 'Invalid Reference Id');
      if (corps.Line.some((l) => l.Amount <= 0)) throw refusQb(400, '2290', 'NegativeAmount');
      if (corps.GlobalTaxCalculation !== 'TaxExcluded' || corps.Line.some((l) => l.SalesItemLineDetail.TaxCodeRef.value !== '7')) throw refusQb(400, '6100', 'Invalid Line TaxCode');
      if (corps.DocNumber && qb.Invoice.some((y) => y.DocNumber === corps.DocNumber)) throw refusQb(400, '6140', 'Duplicate Doc Num');
    }
    if (!o) qb[type].push(o = { Id: String(++qb.n), SyncToken: '-1' });
    Object.assign(o, copie(corps), { SyncToken: String(Number(o.SyncToken) + 1) });
    if (type === 'Invoice') {
      const net = o.Line.reduce((t, l) => t + l.Amount, 0), lignes = corps.TxnTaxDetail?.TaxLine || [[5, rond(net * 0.05)], [9.975, rond(net * 0.09975 + qb.arrondi)]].map(([p, m]) => ({ Amount: m, DetailType: 'TaxLineDetail', TaxLineDetail: { TaxPercent: p } })), taxes = rond(lignes.reduce((t, l) => t + l.Amount, 0));
      Object.assign(o, { TxnTaxDetail: { TotalTax: taxes, TaxLine: lignes }, TotalAmt: rond(net + taxes), Balance: rond(net + taxes) });
    }
    return o;
  };
  const intuit = async (methode, chemin, corps, plus = {}) => {
    etat.appels.push({ nom: 'intuit', methode, chemin, corps: copie(corps ?? null), plus });
    const panne = qb.panne?.(methode, chemin, corps);
    if (panne instanceof Error) throw panne;
    if (chemin === 'oauth/retirer') return {};
    if (chemin === 'oauth/jeton') { if (corps.grant_type === 'refresh_token' ? corps.refresh_token !== `r${qb.jeton}` : corps.code !== 'bon') throw refusQb(400, 'invalid_grant'); qb.jeton += 1; return { access_token: `a${qb.jeton}`, refresh_token: `r${qb.jeton}`, expires_in: 3600, x_refresh_token_expires_in: 8640000 }; }
    if (plus.acces !== `a${qb.jeton}`) throw refusQb(401, '3200');
    const c = chemin.replace(/^company\/\d+\//, ''), q = /^query\?query=(.*)$/.exec(c);
    if (q) { const [, type, nom, v] = /^select \* from (\w+)(?: where (\w+) = '((?:\\.|[^'\\])*)')? maxresults 1000$/.exec(decodeURIComponent(q[1])), vaut = v?.replace(/\\(.)/g, '$1'), l = qb[type].filter((y) => !nom || String(nom === 'CustomerRef' ? y.CustomerRef.value : y[nom]).toLowerCase() === vaut.toLowerCase()); return { QueryResponse: l.length ? { [type]: copie(l) } : {} }; }
    if (methode === 'GET') { const [t, i] = c.split('/'), type = t[0].toUpperCase() + t.slice(1); return { [type]: copie(trouverQb(type, i)) }; }
    if (qb.demandes.has(plus.requestid)) return copie(qb.demandes.get(plus.requestid));
    const type = c.split('?')[0], r = { [type[0].toUpperCase() + type.slice(1)]: copie(ecrireQb(c, corps)) };
    if (plus.requestid) qb.demandes.set(plus.requestid, r);
    if (panne?.apres) throw panne.apres; // passé là-bas, mais la réponse s'est perdue
    return copie(r);
  };
  // Faux Google : un code sert une fois, un accès retiré le reste, et chaque courriel envoyé est relu comme par une vraie boîte
  const google = etat.google = { n: 0, adresse: 'alex@gmail.test', droits: 'openid email https://www.googleapis.com/auth/gmail.send', retire: false, panne: null, envois: [], perimes: new Set() };
  const refusG = (statut, code) => Object.assign(new Error(code), { statut, code }), un64 = (t) => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '')), (o) => o.charCodeAt(0)));
  // Faux Microsoft : le jeton de renouvellement change à chaque fois, et la boîte rend ses messages depuis la date demandée
  const ms = etat.ms = { n: 0, adresse: 'olivier@hotmail.test', envois: [], boite: [] };
  const outlook = async (quoi, corps, acces) => {
    if (quoi === 'jeton') {
      if (corps.grant_type === 'refresh_token' ? corps.refresh_token !== `mr${ms.n}` : corps.code !== 'bon') throw Object.assign(new Error('invalid_grant'), { statut: 400, code: 'invalid_grant' });
      ms.n += 1;
      return { access_token: `ma${ms.n}`, refresh_token: `mr${ms.n}`, expires_in: 3599, scope: 'Mail.Read Mail.Send openid', ...(corps.code ? { id_token: `x.${btoa(JSON.stringify({ preferred_username: ms.adresse })).replace(/=+$/, '')}.y` } : {}) };
    }
    if (acces !== `ma${ms.n}`) throw Object.assign(new Error('jeton'), { statut: 401, code: 'jeton' });
    if (quoi === 'envoyer') { ms.envois.push(corps.mime); return {}; }
    return { value: ms.boite.filter((m) => new Date(m.receivedDateTime) >= new Date(corps.depuis)) };
  };
  const gmail = async (quoi, corps, acces) => {
    etat.appels.push({ nom: 'gmail', quoi, corps: copie(corps) });
    if (quoi === 'retirer') { google.retire = true; return {}; }
    if (quoi === 'jeton') {
      if (corps.grant_type === 'refresh_token' ? google.retire || corps.refresh_token !== 'gr' : corps.code !== 'bon') throw refusG(400, 'invalid_grant');
      google.n += 1;
      if (corps.code) google.retire = false;
      return { access_token: `ga${google.n}`, expires_in: 3599, scope: google.droits, ...(corps.code ? { refresh_token: 'gr', id_token: `x.${btoa(JSON.stringify({ email: google.adresse, email_verified: true })).replace(/=+$/, '')}.y` } : {}) };
    }
    if (google.panne) throw google.panne;
    if (google.retire || google.perimes.has(acces) || acces !== `ga${google.n}`) throw refusG(401, 'authError');
    // Avec des pièces jointes, le message est la première partie de l'enveloppe
    const entier = un64(corps.raw), mixte = /multipart\/mixed; boundary="([^"]+)"/.exec(entier)?.[1];
    const brut = mixte ? `${entier.slice(0, entier.indexOf('Content-Type: multipart/mixed'))}${entier.split(`\r\n--${mixte}\r\n`)[1]}` : entier;
    const [tete, ...reste] = brut.split('\r\n\r\n'), 
plat = tete.replace(/\r\n /g, ' '), mot = (t) => t.replace(/\?= =\?/g, '?==?').replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, b) => un64(b)), champ = (n) => mot(new RegExp(`^${n}: (.*)$`, 'm').exec(plat)?.[1] || ''), corpsBrut = reste.join('\r\n\r\n'), coupe = /boundary="([^"]+)"/.exec(plat)?.[1];
    let images = [];
    const parts = coupe ? corpsBrut.split(`--${coupe}`).slice(1, -1).map((p) => { const lot = /multipart\/related; boundary="([^"]+)"/.exec(p)?.[1], q = lot ? p.split(`--${lot}`).slice(1, -1) : [p]; images = q.slice(1); return un64(q[0].split('\r\n\r\n')[1]); }) : [un64(corpsBrut)];
    google.envois.push({ brut: entier, tete, de: champ('From'), a: champ('To'), objet: champ('Subject'), texte: parts[0], html: parts[1] || '', images });
    return { id: `m${google.envois.length}` };
  };
  // Faux Twilio, JustCall et Zapier : refusent les mauvaises clés, retiennent ce qu'on y change
  const lignes = etat.lignes = { twilio: [{ sid: 'PN1', phone_number: '+14505550199', capabilities: { sms: true, voice: true }, sms_url: 'https://ancien.test/sms', voice_url: 'https://demo.twilio.com/welcome/voice/' }, { sid: 'PN2', phone_number: '+14505550198', capabilities: { sms: true, voice: true }, sms_url: '', voice_url: 'https://standard.test/appel' }, { sid: 'PN3', phone_number: '+14505550197', capabilities: { sms: false }, sms_url: '', voice_url: '' }], crochets: [], n: 0, panne: null };
  const refusLigne = (statut) => Object.assign(new Error(`refus ${statut}`), { statut }), telephonie = {
    twilio: async (methode, chemin, p, s) => { etat.appels.push({ nom: 'twilio', methode, chemin, p: copie(p) }); if (s.sid !== `AC${'a'.repeat(32)}` || s.jeton !== 'b'.repeat(32)) throw refusLigne(401); if (lignes.panne) throw refusLigne(500); if (chemin === 'IncomingPhoneNumbers.json') return { incoming_phone_numbers: copie(lignes.twilio) }; const i = /^IncomingPhoneNumbers\/(\w+)\.json$/.exec(chemin); if (i) { const l = lignes.twilio.find((y) => y.sid === i[1]); if ('SmsUrl' in p) l.sms_url = p.SmsUrl; if ('VoiceUrl' in p) l.voice_url = p.VoiceUrl; return copie(l); } return { sid: 'SM1' }; },
    justcall: async (methode, chemin, p, s) => { etat.appels.push({ nom: 'justcall', methode, chemin, p: copie(p ?? null) }); if (s.cle !== 'cle_jc' || s.jeton !== 'secret_jc') throw refusLigne(401); if (chemin === 'phone-numbers') return { status: 'success', data: [{ id: 7, justcall_number: '14505550166', justcall_line_name: 'Ventes', capabilities: { call: 'Yes', sms: 'Yes' } }] }; if (chemin === 'webhooks' && methode === 'POST') { const url_id = `u${++lignes.n}`; lignes.crochets.push({ ...p, url_id }); const v = (await etat.canal({ canal: 'ligne', query: new URL(p.webhook_url).searchParams, brut: JSON.stringify({ webhook_url: p.webhook_url, type: p.type }) })); if (v.statut !== 200) throw refusLigne(400); return { data: {} }; } if (chemin === 'webhooks') return { data: lignes.crochets.map((y) => ({ type: y.type, urls: [{ webhook_url: y.webhook_url, url_id: y.url_id }] })) }; if (methode === 'DELETE') { lignes.crochets = lignes.crochets.filter((y) => !chemin.endsWith(`/${y.url_id}`)); return {}; } return { data: { id: 1 } }; },
    crochet: async (u, p) => { etat.appels.push({ nom: 'crochet', u, p: copie(p) }); }
  };
  // Resend inventé : un courriel transféré au CRM, signé comme le vrai. Les avis Interac sont fictifs.
  const recus = etat.recus = {}, SECRET = `whsec_${btoa('secret d-essai')}`;
  const lireCourriel = async (i) => { if (etat.recusPanne) throw new Error('Resend, lecture 500'); return copie(recus[i]); };
  const piecesRecues = async (i) => copie(recus[i]?.attachments || []);
  etat.recevoirCourriel = async ({ vers, pour = 'paiements@exemple.test', de = 'Interac <notify@payments.interac.ca>', dmarc = 'pass', attachments = [], objet = '', texte = '', html = '', message_id, id: i = `courriel-${++n}`, sceau, quand }) => {
    recus[i] = { attachments, id: i, from: de, to: [pour], subject: objet, text: texte, html, headers: { To: pour, From: de }, message_id: message_id || `<${i}@exemple.test>`, received_for: [vers], authentication: { spf: 'fail', dkim: dmarc, dmarc } };
    const brut = JSON.stringify({ type: 'email.received', data: { email_id: i, from: de, to: [pour], received_for: [vers], subject: objet } }), t = String(Math.floor((quand || Date.now()) / 1000)), s = sceau || await signer(new TextEncoder().encode('secret d-essai'), `msg_1.${t}.${brut}`, 'SHA-256', 'base64');
    return etat.canal({ canal: 'courriel', brut, entetes: (k) => ({ 'svix-id': 'msg_1', 'svix-timestamp': t, 'svix-signature': `v1,${s}` })[k] || null });
  };
  // Un avis de dépôt automatique, en anglais ou en français
  etat.avis = (vers, { nom = 'PAT EXEMPLE', montant = 229.95, message = '', ref = `CA${++n}ESSAI`, fr = false, depose = true, ...plus } = {}) => {
    const an = montant.toLocaleString('en-CA', { minimumFractionDigits: 2 }), q = montant.toLocaleString('fr-CA', { minimumFractionDigits: 2 });
    return etat.recevoirCourriel({ vers, ...(fr ? { objet: `Virement Interac : Vous avez reçu ${q} $ de ${nom} et ce montant a été automatiquement déposé.`, texte: `Bonjour Toitures Essai,\n\nFonds déposés!\n${q} $\n\nDétails du virement\n\n${message ? `Message :\n${message}\n\n` : ''}Date : 25 décembre 2026\nNuméro de référence : ${ref}\nEnvoyé par : ${nom}\nMontant : ${q} $ (CAD)` }
      : { objet: depose ? `Interac e-Transfer: You've received $${an} from ${nom} and it has been automatically deposited.` : `Interac e-Transfer: ${nom} sent you $${an}. Claim your deposit!`, texte: `Hi Toitures Essai,\n\n${depose ? 'Funds Deposited!' : 'Claim your deposit'}\n$${an}\n\nTransfer Details\n\n${message ? `Message:\n${message}\n\n` : ''}Date: Dec 25, 2026\nReference Number: ${ref}\nSent From: ${nom}\nAmount: $${an} (CAD)` }), ...plus });
  };
  // Faux sites web : la page, sa feuille de style et ses images
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', octetsDe = (t) => new TextEncoder().encode(t);
  const pagesWeb = etat.pagesWeb = {
    'https://toiture-essai.ca/': ['text/html; charset=utf-8', '<html><head><meta name="theme-color" content="#12355b"><link rel="stylesheet" href="/theme.css?a=1&amp;b=2"><link rel="apple-touch-icon" href="/icone.png"><script>fetch("https://ailleurs.test/vol")</script></head><body><header><img class="site-logo" src="data:image/gif;base64,AAAA" data-src="/logo.svg" alt="Logo"></header><img src="/equipe.jpg"></body></html>'],
    'https://toiture-essai.ca/theme.css?a=1&b=2': ['text/css', ':root{--bs-primary:#0d6efd;--brand-accent:#e8a317;--gris:#777}.btn{background:#E8A317;color:#fff}.facebook{color:#1877f2}h1{color:#12355b}'],
    'https://toiture-essai.ca/logo.svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="300" height="100" fill="#e8a317"/></svg>'],
    'https://toiture-essai.ca/icone.png': ['image/png', Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0))],
    'https://vide-essai.ca/': ['text/html', '<html><body>Bonjour</body></html>']
  };
  const lireWeb = async (url, sortes, max) => { etat.lus = [...(etat.lus || []), url]; const p = pagesWeb[url], o = p && (typeof p[1] === 'string' ? octetsDe(p[1]) : p[1]); return p && sortes.test(p[0]) && o.length <= max ? { url, type: p[0], octets: o } : null; };
  // Faux livreur d'alertes
  etat.pousses = []; etat.pushRefus = {};
  const pousser = async (a, m) => { if (etat.pushRefus[a.endpoint]) throw Object.assign(new Error('refus'), { statut: etat.pushRefus[a.endpoint] }); etat.pousses.push({ ...copie(m), a: a.endpoint }); };
  // Au plus 3 appareils à la fois : etat.appareilsAutres compte les AUTRES sessions déjà ouvertes avant l'essai
  etat.appareilsAutres = etat.appareilsAutres || 0; etat.appareilsLiberes = false;
  const appareilsEssai = {
    verifier: async (_uid, _sid) => etat.appareilsAutres < 3,
    liberer: async (_uid) => { etat.appareilsAutres = 0; etat.appareilsLiberes = true; },
    verifierMotDePasse: async (c, m) => (m === 'essai' && c === courriel ? 'u1' : null),
  };
  // Double vérification : retirer() simule l'admin Supabase qui enlève le facteur TOTP
  etat.mfaRetires = etat.mfaRetires || [];
  const mfaEssai = { retirer: async (uid) => { etat.mfaRetires.push(uid); etat.mfa.enrole = false; etat.mfa.niveau = 'aal1'; } };
  // Par défaut, le compte d'essai a déjà activé et vérifié sa double vérification (ne bloque pas les autres essais)
  etat.mfa = etat.mfa || { enrole: true, niveau: 'aal2', secret: '123456', factorId: 'f1' };
  etat.passkeys = etat.passkeys || [];
  const deps = () => ({ db, lireWeb, courriel: poster, site, adresse: 'https://serveur.test/crm-client', ip: etat.ip || '0.0.0.0', agent: 'essai', cron: false, membre: null,
    membreId: etat.connecte ? 'u1' : null, sessionId: etat.connecte ? 'sess-neuve' : null, appareils: appareilsEssai, mfa: mfaEssai,
    registre: async (n) => { if (etat.registrePanne) throw new Error('registre'); return copie(etat.registre?.[n] || null); },
    televerser: async (chemin, octets) => { etat.televerses.set(chemin, new Blob([octets], { type: 'image/jpeg' })); },
    ...(etat.services ? { stripe: fauxStripe, meta: faux('meta', () => ({ success: true })), intuit, gmail, outlook, pousser, lireCourriel, piecesRecues, coffre: coffreEssai, telephonie, creerCompte: async (c, m) => { if (m === 'motdepasse-fuite') throw Object.assign(new Error('faible'), { code: 'weak_password' }); etat.comptes.push(c); return c === 'a@exemple.test' ? 'existe' : 'cree'; },
      config: { outlook_app: 'ms-app', verification: etat.verification ?? false, stripe_essai: etat.stripeEssai ?? null, inscriptions: true, conditions: 'conditions.html', meta_app: '1', meta_version: 'v0', meta_messages: etat.messages ?? false, depots_domaine: 'depots.exemple.test', intuit_app: 'intuit_1', gmail_app: 'google_1', vapid: 'BAAA', gmail_essai: etat.gmailEssai ?? null }, secrets: { stripe: ['whsec_essai'], meta: 'secret_meta', meta_verif: 'verif', resend: SECRET } } : {}), ...(etat.services && etat.vraiGmail ? {} : { envoiBoite, boitePrete }) });
  etat.canal = async (canal) => (await traiter(null, { ...deps(), canal: { methode: 'POST', query: new URLSearchParams(), brut: '', entetes: () => null, ...canal } })).brut;
  etat.horloge = async () => (await traiter({ action: 'relances' }, { ...deps(), cron: true })).corps;
  // Les relances automatiques, à l'heure voulue
  etat.relances = async (quand) => (await traiter({ action: 'relances' }, { db, courriel: poster, ...(etat.services ? { gmail, coffre: coffreEssai, telephonie, config: {} } : {}), ...(etat.services && etat.vraiGmail ? {} : { envoiBoite, boitePrete }), membre: null, cron: true, maintenant: () => new Date(quand), site: 'https://exemple.test' })).corps;
  const base = {
    session: async () => { if (etat.sansReseau) throw new Error('Failed to fetch'); return (etat.connecte ? { user: { email: courriel } } : null); }, connecter: async (_c, m) => { if (m !== 'essai') throw new Error('refus'); etat.connecte = true; }, deconnecter: async () => { etat.connecte = false; },
    motDePasseOublie: async () => { etat.oublie = true; }, changerMotDePasse: async () => {}, surRecuperation: (quoi) => { etat.recuperation = quoi; }, passkeyPret: async () => !!etat.passkeys, passkeyEntrer: async () => { etat.connecte = true; }, passkeyAjouter: async () => { etat.passkeys.push({ id: 'k' + etat.passkeys.length }); }, passkeys: async () => etat.passkeys.slice(), passkeyRetirer: async (id) => { etat.passkeys = etat.passkeys.filter((c) => c.id !== id); }, compagnies: async () => [copie(compagnie)], garderCompagnie: async (_id, c) => { ecrire('compagnies'); return copie((limites('compagnies', c), Object.assign(compagnie, c))); },
    aal: async () => ({ currentLevel: etat.mfa.niveau, nextLevel: etat.mfa.enrole ? 'aal2' : etat.mfa.niveau }),
    mfaFactors: async () => ({ totp: etat.mfa.enrole ? [{ id: etat.mfa.factorId, status: 'verified' }] : [] }),
    mfaEnroler: async () => ({ id: etat.mfa.factorId, totp: { qr_code: 'data:image/svg+xml;base64,AA==', secret: etat.mfa.secret, uri: 'otpauth://totp/x' } }),
    mfaInscrire: async (_factorId, code) => { if (code !== etat.mfa.secret) throw new Error('code'); etat.mfa.enrole = true; etat.mfa.niveau = 'aal2'; },
    mfaChallenge: async () => ({ id: 'c1' }),
    mfaVerifier: async (_factorId, _challengeId, code) => { if (code !== etat.mfa.secret) throw new Error('code'); etat.mfa.niveau = 'aal2'; },
    profil: async () => { const m = T.membres.find((x) => x.courriel === courriel); return { nom: m.nom, courriel, role: m.role }; },
    // Comme les règles de la base : un employé voit ses heures et ses dépenses, un chef celles de son équipe, et qui est au travail en ce moment
    lire: async (t, _c, f = {}) => { permis(t); return copie(T[t].filter((x) => visible(t, x) && (!f.champ || String(x[f.champ]) >= f.depuis) && (!f.egal || x[f.egal[0]] === f.egal[1])).map((x) => vueVendeur(t, x)).filter((x) => role() !== 'vendeur' || t !== 'suivis' || x.genre === 'soumission')); },
    garder: async (t, x0) => {
      const x = deVendeur(t, x0); if (role() === 'membre' && (t === 'taux' || (t === 'articles' && (x.cout || x.heures || x.materiaux?.length)))) throw refus('42501', 'Seul le propriétaire');
      permis(t); ecrire(t); limites(t, x);
      if ((t === 'suivis' && x.type !== 'repondu') || ['quickbooks', 'virements', 'boites', 'appareils'].includes(t)) throw refus('42501', 'refusé'); // les autres suivis viennent du serveur
      // Comme le déclencheur de la base : tant que le document n'est pas parti, il suit les numéros inscrits
      const taxable = ['soumissions', 'factures', 'extras'].includes(t), ancien = taxable && T[t].find((y) => y.id === x.id);
      if (taxable) x.sans_taxes = !ancien || (t === 'extras' ? !ancien.envoye_le && ancien.statut !== 'accepte' : ancien.statut === 'brouillon') ? !reglages.no_tps && !reglages.no_tvq : Boolean(ancien.sans_taxes);
      if (x.id && T[t].some((y) => y.id === x.id)) { const l = T[t].find((y) => y.id === x.id); return copie(Object.assign(l, copie(x))); }
      if (x.numero && T[t].some((y) => y.numero === x.numero)) throw refus('23505', 'numéro pris');
      if (t === 'heures' && !x.fin && T.heures.some((h) => h.employe_id === x.employe_id && !h.fin)) throw refus('23505', 'déjà pointé');
      return copie(vueVendeur(t, mettre(t, { ...DEFAUTS[t]?.(), ...copie(x) })));
    },
    inserer: async (t, x) => { if (T[t].some((y) => y.id === x.id)) return null; return base.garder(t, x); },
    insererTous: async (t, lignes) => { permis(t); ecrire(t); etat.lots = (etat.lots || 0) + 1; if (etat.coupureAuLot === etat.lots) throw new Error('Failed to fetch'); for (const x of lignes) limites(t, x); for (const x of lignes) if (!T[t].some((y) => y.id === x.id)) mettre(t, { ...DEFAUTS[t]?.(), ...copie(x) }); },
    retirerTous: async (t, ids) => { permis(t); ecrire(t); T[t].splice(0, T[t].length, ...T[t].filter((x) => !ids.includes(x.id))); },
    garderTous: async (t, ids, champs) => { permis(t); ecrire(t); limites(t, champs); return copie(T[t].filter((x) => ids.includes(x.id)).map((x) => Object.assign(x, champs))); },
    retirer: async (t, i) => { permis(t); ecrire(t); const k = T[t].findIndex((x) => x.id === i); if (k < 0) throw new Error('absent'); T[t].splice(k, 1); },
    modifierSi: async (t, i, champs, lu) => { ecrire(t); limites(t, champs); const l = T[t].find((x) => x.id === i); if (!l || l.maj_le !== lu) return false; Object.assign(l, copie(deVendeur(t, champs))); return role() === 'vendeur' && t === 'soumissions' ? copie(vueVendeur(t, l)) : true; },
    etapes: async () => copie(etapes), garderEtape: async (x) => { ecrire('etapes'); etapes = [...etapes.filter((y) => y.etape !== x.etape), copie(x)]; }, retirerEtape: async (_c, e) => { etapes = etapes.filter((y) => y.etape !== e); },
    reglages: async () => { const r = copie(reglages); if (role() === 'equipe') return { services: r.services, heures_semaine: r.heures_semaine, conges: r.conges }; if (role() === 'vendeur') return { ...sans(r, ['frais_generaux', 'marge_cible', 'commission', 'objectif_ventes', 'charges']), modeles: (r.modeles || []).map((m) => ({ ...m, lignes: sansCouts(m.lignes, `m:${m.cle}`) })) }; return r; }, garderReglages: async (r) => { ecrire('reglages'); if (role() === 'vendeur' || (role() === 'membre' && ['frais_generaux', 'marge_cible', 'marge_minimum', 'commission'].some((k) => k in r && r[k] !== reglages[k]))) throw refus('42501', 'Seul le propriétaire'); limites('reglages', r); if (['interac_courriel', 'paiement_texte'].some((k) => k in r && r[k] !== (reglages[k] || ''))) throw refus('P0001', 'Ce réglage ne se change pas ici.'); Object.assign(reglages, copie(r)); },
    preferences: async () => copie(preferences), garderPreferences: async (p) => { ecrire('preferences'); preferences = copie(p); return copie(p); },
    enregistrerArticle: async (x) => { ecrire('articles'); limites('articles', x); const l = T.articles.find((y) => y.nom === x.nom); return copie(l ? Object.assign(l, x) : mettre('articles', x)); },
    televerser: async (chemin, blob) => { ecrire('fichiers'); etat.televerses.set(chemin, blob); }, lienFichier: async (chemin) => URL.createObjectURL(etat.televerses.get(chemin)), retirerFichier: async (chemin) => { etat.televerses.delete(chemin); },
    appelClient: async (corps) => { etat.journal.push(`client:${corps.action}`); const r = copie((await traiter(copie(corps), { ...deps(), membre: etat.connecte ? courriel : null })).corps); if (r.lien) etat.dernierLien = r.lien; return r; },
    chercherAdresse: async (q) => [{ nom: `${q} (adresse d’essai)`, lat: 45.52, lng: -73.45 }],
    meteo: async () => ({ ville: 'Ville d’essai', periodes: Array.from({ length: 7 }, (_, j) => { const d = new Date(maintenant + j * JOUR), pluie = j === ouvrable(1, 1); return { period: { value: { en: d.toLocaleDateString('en-CA', { weekday: 'long' }) } }, abbreviatedForecast: { textSummary: { fr: pluie ? 'Pluie' : j % 3 ? 'Ensoleillé' : 'Nuageux' } }, temperatures: { temperature: [{ value: { fr: 4 - j } }] }, precipitation: pluie ? { accumulation: { name: { fr: 'pluie' }, amount: { value: { fr: 14 } } } } : {}, winds: { periods: [{ gust: { value: { fr: pluie ? 70 : 20 } } }] } }; }) })
  };
  return { base, etat };
}
