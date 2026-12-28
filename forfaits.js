// Les forfaits du CRM, selon le nombre d'utilisateurs au bureau et aux ventes. Le terrain est gratuit. Le serveur et les réglages lisent cette même liste.
// Changer un prix ici vaut pour les nouveaux abonnés seulement : chacun garde le prix qu'il a accepté.
export const FORFAITS = [
  { cle: 'petit', nom: '1 à 3 utilisateurs', max: 3, prix: 149 },
  { cle: 'moyen', nom: '4 à 10 utilisateurs', max: 10, prix: 249 },
  { cle: 'grand', nom: '11 à 25 utilisateurs', max: 25, prix: 399 },
  { cle: 'geant', nom: '26 à 50 utilisateurs', max: 50, prix: 599 }
];
export const forfaitDe = (cle) => FORFAITS.find((f) => f.cle === cle) || null;
// Seuls ces accès comptent. Combien le compte peut en avoir : offert sans limite, essai au plus grand forfait
export const PAYANTS = ['membre', 'vendeur'];
export const limiteEquipe = (c) => (!c.abonnement || c.abonnement === 'offert' ? Infinity : (c.abonnement !== 'essai' && forfaitDe(c.forfait)?.max) || FORFAITS.at(-1).max);
// Le plus petit forfait qui contient l'équipe ; null : plus de 50, sur demande
export const forfaitPour = (n) => FORFAITS.find((f) => n <= f.max) || null;
// Tarif partenaire (entreprise qui prend un représentant) : seul le plus petit forfait change. Korpo seul pose la marque
export const PARTENAIRE = 99;
export const prixMois = (f, partenaire) => (partenaire && f.cle === 'petit' ? PARTENAIRE : f.prix);
// Par année, payée en un seul coup : 11 mois pour 12. Par mois, aucun rabais
export const prixAnnuel = (f, partenaire) => prixMois(f, partenaire) * 11;
export const prixDe = (f, rythme, partenaire) => (rythme === 'an' ? prixAnnuel(f, partenaire) : prixMois(f, partenaire));
