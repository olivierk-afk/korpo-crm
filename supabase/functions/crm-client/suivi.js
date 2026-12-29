// Le suivi automatique, sans IA : les textos entrent dans la boîte « Messages », deux heures de visite sont proposées,
// la visite est rappelée la veille, et un client qui a un problème est signalé : rien d'automatique ne lui répond.
import { textoAuto } from './lignes.js';
import { SUR_PLACE } from '../../../doc/messages.js';

export const URGENT = /(plainte|f[âa]ch[ée]|pas content|insatisf|m[ée]content|inacceptable|fissure|fuite|coule|brisé|endommag|urgen|avocat|rembours|probl[èe]me)/i;
const dix = (t) => String(t || '').replace(/\D/g, '').slice(-10);
const fichePar = async (x, c, tel) => (await x.db.tous('leads', { compagnie_id: c.id })).filter((l) => dix(l.telephone) === dix(tel)).sort((a, b) => String(b.maj_le || '').localeCompare(String(a.maj_le || '')))[0];

// Ne bloque jamais l'envoi ni la réception : la boîte n'est qu'une copie, la fiche du client garde l'original
export const inscrireTexto = (x, c, { tel, sens, texte, nom = '' }) => x.essayer(async () => {
  const l = await fichePar(x, c, tel), qui = l?.entreprise || l?.contact || nom || tel;
  await x.db.inserer('courriels', { cree_le: x.le, archive: false, cc: '', html: '', pieces: [], compagnie_id: c.id, lead_id: l?.id || null, sens, canal: 'texto', contact: dix(tel), de: sens === 'recu' ? qui : c.nom, a: sens === 'recu' ? c.nom : qui, objet: 'Texto', texte: String(texte).slice(0, 8000), lu: sens !== 'recu', par: '', urgent: sens === 'recu' && URGENT.test(texte) });
});

// ---------- Visites : activité « Rencontre » de la fiche ----------
const jourApres = (d, n) => new Date(new Date(`${d}T12:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10);
const nomJour = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const heureDite = (h) => h.replace(/^0/, '').replace(':00', ' h').replace(':', ' h ');
const minutes = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
// Deux moments libres, dans deux journées ouvrables différentes, sans visite à moins de deux heures
async function deuxMoments(x, c) {
  const prises = (await x.db.tous('leads', { compagnie_id: c.id })).filter((l) => SUR_PLACE.includes(l.activite) && l.etape !== 'perdu' && l.relance_heure), libres = [];
  for (let n = 1; n <= 14 && libres.length < 2; n += 1) {
    const d = jourApres(x.auj, n);
    if ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) continue;
    const h = (libres.length ? ['14:00', '09:00', '11:00'] : ['09:00', '14:00', '11:00']).find((y) => !prises.some((l) => l.relance_le === d && Math.abs(minutes(l.relance_heure) - minutes(y)) < 120));
    if (h) libres.push({ date: d, heure: h });
  }
  return libres;
}
// Une seule proposition par fiche, et seulement si aucune visite n'est prévue
export async function proposerVisite(x, c, tel) {
  if ((await x.db.un('reglages', { compagnie_id: c.id }))?.textos?.creneaux !== true) return;
  const l = await fichePar(x, c, tel);
  if (!l || l.ne_pas_appeler || (SUR_PLACE.includes(l.activite) && l.relance_le >= x.auj) || !(await x.place(`creneaux:${l.id}`, 1, 24 * 14))) return;
  const m = await deuxMoments(x, c);
  if (m.length < 2) return;
  const dit = (y) => `${nomJour(y.date)} à ${heureDite(y.heure)}`;
  if (await textoAuto(x, c, 'creneaux', tel, l.contact, { choix1: dit(m[0]), choix2: dit(m[1]) })) await x.modifier('leads', l.id, () => ({ creneaux: m }));
}
// « 1 », « 2 » ou « C » : rend la réponse à envoyer, sinon rien et le texto suit son cours normal
export async function reponseVisite(x, c, tel, mots) {
  const r = mots.trim().toLowerCase().replace(/[.! ]+$/, '');
  if (!['1', '2', 'c'].includes(r)) return '';
  const l = await fichePar(x, c, tel);
  if (!l) return '';
  const nom = l.entreprise || l.contact;
  if (r === 'c') {
    if (!(SUR_PLACE.includes(l.activite) && l.relance_le >= x.auj) || l.rdv_confirme === l.relance_le) return '';
    await x.modifier('leads', l.id, (y) => ({ rdv_confirme: y.relance_le, historique: [...(y.historique || []), { le: x.le, par: nom, type: 'texto', recu: true, texte: 'Visite confirmée par texto.' }] }));
    return `${c.nom} : c’est confirmé. À bientôt !`;
  }
  const m = l.creneaux?.[Number(r) - 1];
  if (!m || m.date <= x.auj) return '';
  // Le moment a pu être pris depuis la proposition
  const prise = (await x.db.tous('leads', { compagnie_id: c.id })).some((y) => y.id !== l.id && SUR_PLACE.includes(y.activite) && y.relance_le === m.date && y.relance_heure && Math.abs(minutes(y.relance_heure) - minutes(m.heure)) < 120);
  if (prise) return `${c.nom} : ce moment vient d’être pris. Nous vous appelons pour en fixer un autre.`;
  await x.modifier('leads', l.id, (y) => ({ activite: 'Rencontre', relance_le: m.date, relance_heure: m.heure, creneaux: null, rdv_confirme: m.date, historique: [...(y.historique || []), { le: x.le, par: nom, type: 'texto', recu: true, texte: `Visite choisie par texto : ${nomJour(m.date)} à ${heureDite(m.heure)}.` }] }));
  await x.prevenir(c, null, `Visite réservée : ${nom}`, `${nom} a choisi ${nomJour(m.date)} à ${heureDite(m.heure)}.`, '#/calendrier');
  return `${c.nom} : c’est noté pour ${nomJour(m.date)} à ${heureDite(m.heure)}. À bientôt !`;
}
// La veille, en après-midi : un seul rappel par visite
export async function rappelsVeille(x, heure) {
  if (heure < 12 || heure >= 19) return;
  const demain = jourApres(x.auj, 1);
  for (const r of await x.db.tous('reglages', {})) {
    if (r.textos?.rappel !== true) continue;
    const c = await x.db.un('compagnies', { id: r.compagnie_id });
    if (!c || c.actif === false) continue;
    for (const l of (await x.db.tous('leads', { compagnie_id: c.id, relance_le: demain })).filter((y) => SUR_PLACE.includes(y.activite))) await x.essayer(async () => {
      if (l.etape === 'perdu' || l.ne_pas_appeler || !l.telephone || !(await x.place(`rappel:${l.id}:${demain}`, 1, 72))) return;
      await textoAuto(x, c, 'rappel', l.telephone, l.contact, { heure: l.relance_heure ? ` à ${heureDite(l.relance_heure)}` : '' });
    });
  }
}
// Le premier texto ou appel d'un numéro arrive avant sa fiche : on le rattache dès qu'elle existe
export const rattacherTextos = (x, c, tel, lead) => x.essayer(async () => {
  if (!lead) return;
  for (const y of await x.db.tous('courriels', { compagnie_id: c.id, canal: 'texto', contact: dix(tel) })) if (!y.lead_id) await x.db.maj('courriels', y.id, { lead_id: lead.id });
});
