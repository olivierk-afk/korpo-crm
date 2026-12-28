// Le départ de chaque métier : ses services et ses modèles de soumission. Tout se renomme, s'ajoute ou se retire ensuite.
// Une étape : 'Nom' (faite par l'entreprise) ou '~Nom' (confiée d'habitude à un sous-traitant). Les prix restent à inscrire.
const M = (nom, service, etapes) => ({ nom, service, etapes });
export const METIERS = {
  general: { nom: 'Entrepreneur général', services: ['Cuisine', 'Salle de bain', 'Sous-sol', 'Agrandissement', 'Construction neuve', 'Commercial'], modeles: [
    M('Cuisine', 0, ['Démolition et protection', '~Plomberie', '~Électricité', 'Charpente et modifications des murs', '~Gypse et tirage de joints', 'Armoires et comptoirs', 'Revêtement de plancher', 'Peinture', 'Finition et nettoyage']),
    M('Salle de bain', 1, ['Démolition et protection', '~Plomberie', '~Électricité et ventilation', 'Imperméabilisation', 'Céramique', 'Vanité, toilette et douche', 'Peinture et finition', 'Nettoyage']),
    M('Sous-sol', 2, ['Préparation et protection', 'Charpente des murs', 'Isolation et pare-vapeur', '~Électricité', '~Plomberie', '~Gypse et tirage de joints', 'Revêtement de plancher', 'Portes, moulures et finition', 'Peinture']),
    M('Agrandissement', 3, ['Plans et permis', '~Excavation', '~Fondations', 'Charpente', '~Toiture', 'Portes et fenêtres', 'Revêtement extérieur', '~Électricité', '~Plomberie et chauffage', 'Isolation', '~Gypse et tirage de joints', 'Finition intérieure', 'Nettoyage']),
    M('Construction neuve', 4, ['Plans et permis', '~Excavation', '~Fondations', 'Charpente', '~Toiture', 'Portes et fenêtres', 'Revêtement extérieur', '~Électricité', '~Plomberie', '~Chauffage et ventilation', 'Isolation', '~Gypse et tirage de joints', 'Armoires et comptoirs', 'Revêtements de plancher', 'Peinture', 'Finition intérieure', '~Aménagement extérieur', 'Nettoyage et livraison']),
    M('Aménagement commercial', 5, ['Plans et permis', 'Démolition', 'Cloisons', '~Électricité', '~Plomberie', '~Ventilation', '~Plafonds suspendus', '~Gypse et tirage de joints', 'Revêtement de plancher', 'Peinture', 'Finition et nettoyage'])] },
  toiture: { nom: 'Toiture', services: ['Toit plat', 'Toit en pente', 'Entretien et réparation'], modeles: [M('Toit en bardeaux', 1, ['Protection du terrain', 'Arrachage et disposition', 'Membrane et sous-couche', 'Pose des bardeaux', 'Solins et ventilation', 'Nettoyage']), M('Toit plat', 0, ['Protection du terrain', 'Arrachage et disposition', 'Isolant et panneau de support', 'Pose de la membrane', 'Solins et drains', 'Nettoyage'])] },
  revetement: { nom: 'Revêtement extérieur', services: ['Revêtement', 'Soffites, fascias et gouttières', 'Réparation'], modeles: [M('Revêtement extérieur', 0, ['Protection du terrain', 'Arrachage et disposition', 'Pare-intempéries et fourrures', 'Pose du revêtement', 'Moulures, coins et scellant', 'Nettoyage']), M('Soffites, fascias et gouttières', 1, ['Retrait des anciens', 'Soffites ventilés', 'Fascias', 'Gouttières et descentes', 'Nettoyage'])] },
  excavation: { nom: 'Excavation et drains', services: ['Excavation', 'Drain français', 'Fissure de fondation'], modeles: [M('Drain français', 1, ['Localisation des services souterrains', 'Excavation', 'Nettoyage et imperméabilisation de la fondation', 'Pose du drain et de la pierre', 'Remblayage', 'Remise en état du terrain'])] },
  pavage: { nom: 'Pavage', services: ['Asphalte', 'Pavé uni', 'Réparation'], modeles: [M('Entrée en asphalte', 0, ['Excavation et disposition', 'Fondation de pierre et compaction', 'Pose de l’asphalte', 'Finition des bordures']), M('Pavé uni', 1, ['Excavation et disposition', 'Fondation de pierre et compaction', 'Lit de pose', 'Pose du pavé', 'Bordures et sable polymère'])] },
  portes: { nom: 'Portes et fenêtres', services: ['Portes', 'Fenêtres', 'Réparation'], modeles: [M('Remplacement de fenêtres', 1, ['Prise de mesures', 'Fourniture des fenêtres', 'Retrait des anciennes fenêtres', 'Installation et isolation', 'Moulures et calfeutrage', 'Disposition et nettoyage'])] },
  paysagement: { nom: 'Paysagement', services: ['Aménagement', 'Terrasse', 'Entretien'], modeles: [M('Aménagement paysager', 0, ['Préparation du terrain', 'Terre et nivellement', 'Plantation', 'Tourbe ou semence', 'Nettoyage'])] },
  peinture: { nom: 'Peinture', services: ['Intérieur', 'Extérieur', 'Commercial'], modeles: [M('Peinture intérieure', 0, ['Protection des meubles et planchers', 'Réparation et sablage des murs', 'Apprêt', 'Deux couches de peinture', 'Nettoyage'])] },
  electricite: { nom: 'Électricité', services: ['Résidentiel', 'Commercial', 'Service et dépannage'], modeles: [M('Changement de panneau', 0, ['Coupure et protection', 'Retrait de l’ancien panneau', 'Installation du nouveau panneau', 'Raccordement et essais'])] },
  plomberie: { nom: 'Plomberie', services: ['Résidentiel', 'Commercial', 'Service et dépannage'], modeles: [M('Travaux de plomberie', 0, ['Protection et fermeture de l’eau', 'Retrait des anciens appareils', 'Tuyauterie', 'Installation des appareils', 'Essais et nettoyage'])] },
  autre: { nom: 'Autre métier', services: [], modeles: [] }
};
// Les types d'employés proposés : ceux des services choisis d'abord, puis ceux de toutes les entreprises
const OUVRIERS = { general: 'Charpentier-menuisier', toiture: 'Couvreur', excavation: 'Opérateur', pavage: 'Paveur', portes: 'Installateur', paysagement: 'Paysagiste', peinture: 'Peintre', electricite: 'Électricien', plomberie: 'Plombier' };
import { BUREAU, VENDEUR } from './calcul.js';
export { BUREAU, VENDEUR };
export const CHEF = 'Chef d’équipe';
export function typesEmploye(services = [], deja = []) {
  const siens = services.map((s) => OUVRIERS[/^s_([a-z]+)_\d+$/.exec(s.cle)?.[1]]).filter(Boolean);
  return [...new Set([...(siens.length ? siens : ['Ouvrier spécialisé']), 'Manœuvre', 'Apprenti', CHEF, VENDEUR, BUREAU, ...deja.filter(Boolean)])];
}
// Un nouvel entrepreneur général voit d'où vient son prix : le coût du sous-traitant plus une majoration, à ajuster
const MAJORATION = 15;
export function departMetier(m) {
  const { services, modeles } = METIERS[m] || METIERS.autre, cle = (k) => `s_${m}_${k + 1}`;
  return { services: services.map((nom, k) => ({ cle: cle(k), nom })),
    modeles: modeles.map((x, k) => ({ cle: `m_${m}_${k + 1}`, nom: x.nom, service: cle(x.service), lignes: x.etapes.map((t) => ({ nom: t.replace(/^~/, ''), description: '', quantite: 1, prix: 0, optionnel: false, cout: 0, heures: 0, ...(t[0] === '~' ? { qui: 'st', cout_st: 0, majoration: MAJORATION } : {}) })) })) };
}
