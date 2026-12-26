// Le pourcentage de rentabilité d'une soumission, pour un vendeur : le calcul se fait ici, aucun coût ne sort.
import { coutantPrevu, coutantSoumission, margeDe, nombre, totauxSoumission } from '../../../calcul.js';
import { membreDe } from './commun.js';

// « src » dit où retrouver le coût d'une ligne : un article, un modèle ou une soumission de la même entreprise
const INTERNE = ['cout', 'heures', 'cout_st', 'majoration', 'qui', 'st_id'];
async function avecCouts(x, c, r, lignes) {
  const lues = new Map(), lire = (table, id) => { const k = `${table}:${id}`; if (!lues.has(k)) lues.set(k, x.db.un(table, { id, compagnie_id: c.id }).catch(() => null)); return lues.get(k); };
  return Promise.all(lignes.map(async (l) => {
    const [genre, id, i] = String(l.src || '').split(':'), rang = Number(i);
    const vu = genre === 'a' ? await lire('articles', id) : genre === 'm' ? (r.modeles || []).find((m) => m.cle === id)?.lignes?.[rang] : genre === 's' ? (await lire('soumissions', id))?.lignes?.[rang] : null;
    return { nom: x.ligne(l.nom, 160), quantite: nombre(l.quantite), prix: nombre(l.prix), ...Object.fromEntries(INTERNE.filter((k) => vu?.[k] !== undefined).map((k) => [k, vu[k]])) };
  }));
}
export const ACTIONS_VENTES = {
  rentabilite_vente: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie, true), r = (await x.db.un('reglages', { compagnie_id: c.id })) || {}, brutes = Array.isArray(corps.lignes) ? corps.lignes.slice(0, 200) : [];
    const [lignes, employes, taux] = await Promise.all([avecCouts(x, c, r, brutes), x.db.tous('employes', { compagnie_id: c.id }), x.db.tous('taux', { compagnie_id: c.id })]);
    const s = { lignes, rabais: Math.max(0, nombre(corps.rabais)), depot_pct: 0, equipe_id: corps.equipe_id || null, jours: Math.min(260, nombre(corps.jours)), debut_prevu: /^\d{4}-\d\d-\d\d$/.test(corps.debut_prevu || '') ? corps.debut_prevu : null };
    const p = coutantPrevu(s, lignes, employes, taux), net = totauxSoumission(s, lignes).net, marge = p.total ? margeDe(net, p.total + net * nombre(r.commission) / 100) : null, minimum = nombre(r.marge_minimum);
    return x.bien({
      pct: marge === null ? null : Math.round(marge * 10) / 10, minimum, sous: marge !== null && minimum > 0 && marge < minimum - 1e-9,
      inconnues: lignes.filter((l) => l.prix * l.quantite > 0 && !coutantSoumission([l], 1).total).map((l) => l.nom || 'ligne sans nom'), salaires: p.heures > 0 && (!p.taux || p.manque.length > 0)
    });
  }
};
