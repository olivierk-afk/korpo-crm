// Les courriels proposés au client : modifiables avant l'envoi dans le CRM, envoyés tels quels par les relances automatiques.
import { argentCents } from '../calcul.js';
import { dateEcrite } from './documents.js';

// genre : soumission, extra, facture ; type : envoi, relance, reponse ; d : le document ; x : ce qui l'entoure
export function courrielPropose(genre, type, d, { nom, total, solde, retard, chantier, moi, compagnie }) {
  const texte = (objet, corps, mot = 'Merci de votre confiance,') => ({ objet: `${objet} · ${compagnie}`, message: [`Bonjour${nom ? ` ${nom}` : ''},`, ...corps, `${mot}\n${[moi, compagnie].filter(Boolean).join('\n')}`].join('\n\n') });
  if (type === 'reponse') return texte('Réponse à votre question', ['\n'], 'Merci,');
  if (genre === 'soumission') {
    const valide = d.valide_jusqua ? ` Elle est valide jusqu’au ${dateEcrite(d.valide_jusqua)}.` : '';
    return type === 'relance'
      ? texte(`Votre soumission n° ${d.numero}`, [`Avez-vous eu le temps de regarder la soumission n° ${d.numero} ?${valide}`, 'Vous pouvez y poser une question ou l’accepter en ligne. Vous pouvez aussi répondre à ce courriel.'], 'Merci,')
      : texte(`Votre soumission n° ${d.numero}`, [`Voici votre soumission n° ${d.numero}, au montant de ${argentCents(total)}, taxes comprises.${valide}`, `Vous pouvez ${(d.lignes || []).some((l) => l.optionnel) ? 'choisir vos options, ' : ''}poser vos questions et l’accepter en ligne, sans rien imprimer.`]);
  }
  if (genre === 'extra') return type === 'relance'
    ? texte('Changement à approuver', [`Avez-vous vu le changement proposé pour votre chantier : « ${d.titre} », ${argentCents(total)} taxes comprises ?`, 'Nous attendons votre accord avant de commencer cette partie des travaux.'], 'Merci,')
    : texte('Changement à approuver', [`Voici un changement à approuver pour votre chantier${chantier ? ` (${chantier})` : ''} : « ${d.titre} », au prix de ${argentCents(total)}, taxes comprises.`, 'Vous pouvez le lire, poser vos questions et l’accepter en ligne. Nous commençons cette partie dès que c’est accepté.']);
  return type === 'relance'
    ? texte(`Rappel : facture n° ${d.numero}`, [`Sauf erreur de notre part, un solde de ${argentCents(solde)} reste à payer sur la facture n° ${d.numero}${retard ? `, échue depuis le ${dateEcrite(d.echeance)}` : ''}.`, 'Pouvez-vous me dire quand le paiement est prévu ? Si c’est déjà fait, ne tenez pas compte de ce message.'], 'Merci,')
    : texte(`Facture n° ${d.numero}`, [`Voici la facture n° ${d.numero}${chantier ? ` pour ${chantier}` : ''}, au montant de ${argentCents(total)}${d.echeance ? `, payable au plus tard le ${dateEcrite(d.echeance)}` : ''}.`]);
}

// Textos automatiques, modifiables dans les réglages
export const TEXTOS = {
  manque: '{compagnie} : désolé d’avoir manqué votre appel. Que pouvons-nous faire pour vous ? Répondez ici, ou nous vous rappelons dès que possible. ARRET pour ne plus recevoir de textos.',
  demande: '{compagnie} : merci {prenom}, votre demande est bien reçue. Nous vous rappelons bientôt. ARRET pour ne plus recevoir de textos.'
};
