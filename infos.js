// Ce qu'un client a écrit dans une conversation, pour préremplir sa fiche. Sans IA : on repère des formes connues,
// et la personne vérifie avant de créer.
const MOT = "[A-ZÀ-Ý][a-zà-ÿ'’-]+";
const premier = (textes, motif, n = 1) => { for (const t of textes) { const m = t.match(motif); if (m) return m[n].trim(); } return ''; };
export function lireInfos(messages) {
  // Le plus récent d'abord : un client qui se corrige a le dernier mot
  const textes = messages.filter((m) => m.sens === 'recu').map((m) => String(m.texte || '')).reverse();
  const telephone = premier(textes, /(?:^|[^\d])((?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4})(?!\d)/);
  const courriel = premier(textes, /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/);
  const coordonnees = textes.filter((t) => (telephone && t.includes(telephone)) || (courriel && t.includes(courriel)));
  const nom = premier(textes, new RegExp(`(?:[Jj]e m['’]appelle|[Mm]on nom (?:est|c['’]est)|[Mm]oi c['’]est)\\s+(${MOT}(?: ${MOT})?)`))
    || premier(coordonnees, new RegExp(`^\\s*(${MOT}(?: ${MOT}){0,2})\\s*(?:[-–,;|:\\n]|(?=\\(?\\d{3}))`));
  const entreprise = premier(textes, /(?:qui (?:se nomme|s['’]appelle)|(?:compagnie|entreprise) (?:se nomme|s['’]appelle|c['’]est))\s*:?\s*([^,.?!\n]{2,60})/i);
  const adresse = premier(textes, /(\d{1,5},?\s+(?:rue|boulevard|boul\.?|avenue|av\.?|chemin|ch\.|rang|route|place|croissant|montée|côte)\s+[^,\n?!]{2,50}(?:,\s*[A-ZÀ-Ý][^,\n?!.]{1,30})?(?:,?\s*[A-Z]\d[A-Z] ?\d[A-Z]\d)?)/i);
  // La phrase qui dit quand rappeler
  const moment = textes.flatMap((t) => t.split(/(?<=[.?!])\s+|\n/)).find((p) => /(appel|rejoindre|joindre|contacter|dispo)/i.test(p) && /(\d ?h|matin|après[- ]midi|apres[- ]midi|soir|midi|semaine|demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)/i.test(p)) || '';
  const h = moment.match(/(?:apr[eè]s|vers|[àa] partir de|[àa])\s*(\d{1,2})\s*h\s*(\d{2})?/i);
  const note = moment.replace(telephone || '\0', '').replace(courriel || '\0', '').replace(new RegExp(`^\\s*${nom || '\0'}`), '').replace(/^[\s\-–,;|:]+/, '').trim().slice(0, 300);
  return { nom, entreprise, telephone, courriel, adresse, note, heure: h && Number(h[1]) < 24 ? `${h[1].padStart(2, '0')}:${h[2] || '00'}` : '' };
}
