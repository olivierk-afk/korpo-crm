// Les forfaits du CRM, selon la taille de l'équipe. Le serveur et les réglages lisent cette même liste.
// Changer un prix ici vaut pour les nouveaux abonnés seulement : chacun garde le prix qu'il a accepté.
export const FORFAITS = [
  { cle: 'petit', nom: '1 à 3 employés', max: 3, prix: 149 },
  { cle: 'moyen', nom: '4 à 10 employés', max: 10, prix: 249 },
  { cle: 'grand', nom: '11 à 25 employés', max: 25, prix: 399 },
  { cle: 'geant', nom: '26 à 50 employés', max: 50, prix: 599 }
];
export const forfaitDe = (cle) => FORFAITS.find((f) => f.cle === cle) || null;
// Le plus petit forfait qui contient l'équipe ; null : plus de 50, sur demande
export const forfaitPour = (n) => FORFAITS.find((f) => n <= f.max) || null;
// Par année : 11 mois payés pour 12
export const prixAnnuel = (f) => f.prix * 11;
export const prixDe = (f, rythme) => (rythme === 'an' ? prixAnnuel(f) : f.prix);
