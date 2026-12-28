// Graphiques : une série = une couleur, axe unique, valeurs écrites, détail au survol. Rien à télécharger.
import { argent, pourcent } from './calcul.js';
import { e } from './outils.js';

// ---------- Bulle au survol, au toucher et au clavier ----------
const bulle = document.createElement('div');
bulle.className = 'bulle-graphe'; bulle.hidden = true;
document.body.append(bulle);
function montrer(cible) {
  bulle.innerHTML = cible.dataset.bulle.split('|').map((t, i) => (i ? `<span>${e(t)}</span>` : `<b>${e(t)}</b>`)).join('');
  bulle.hidden = false;
  const r = cible.getBoundingClientRect(), l = bulle.offsetWidth;
  bulle.style.left = `${Math.max(8, Math.min(innerWidth - l - 8, r.left + r.width / 2 - l / 2))}px`;
  bulle.style.top = `${r.top - bulle.offsetHeight - 8 < 8 ? r.bottom + 8 : r.top - bulle.offsetHeight - 8}px`;
}
const cacher = () => { bulle.hidden = true; };
document.addEventListener('pointerover', (ev) => { const c = ev.target.closest?.('[data-bulle]'); if (c) montrer(c); else cacher(); });
document.addEventListener('focusin', (ev) => { const c = ev.target.closest?.('[data-bulle]'); if (c && c.matches(':focus-visible')) montrer(c); });
document.addEventListener('focusout', cacher);
addEventListener('scroll', cacher, true);

// Une graduation ronde juste au-dessus du maximum
export function plafond(max) {
  if (!(max > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((x) => x >= max * 1.0001) || 10 * p;
}
export const court = (n) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toLocaleString('fr-CA', { maximumFractionDigits: 1 })} M$` : Math.abs(n) >= 1e4 ? `${Math.round(n / 1e3).toLocaleString('fr-CA')} k$` : argent(n));

// Colonnes dans le temps, avec un trait pointillé pour l'objectif : points = [{ nom, valeur, bulle, fort }]
export function colonnes(points, { cible = 0, nomCible = 'Objectif', format = court, titre = '' } = {}) {
  const haut = plafond(Math.max(cible, ...points.map((p) => p.valeur))), pct = (v) => `${(v / haut) * 100}%`;
  return `<figure class="colonnes" aria-label="${e(titre)}"><div class="trace">${[1, 0.5, 0].map((k) => `<i class="grille" style="bottom:${k * 100}%"><em>${format(haut * k)}</em></i>`).join('')}${cible ? `<i class="cible" style="bottom:${pct(cible)}"><em>${e(nomCible)} ${format(cible)}</em></i>` : ''}
    <div class="cols">${points.map((p) => `<span tabindex="0" role="img" aria-label="${e(p.bulle.replace(/\|/g, ', '))}" data-bulle="${e(p.bulle)}"><b class="${p.fort ? 'fort' : ''}" style="height:${pct(p.valeur)}"></b></span>`).join('')}</div></div><div class="noms">${points.map((p) => `<small>${e(p.nom)}</small>`).join('')}</div></figure>`;
}
// Barres couchées, triées par l'appelant : lignes = [{ nom, valeur, texte, detail, bulle, id }]
export function barresCouchees(lignes, { attribut = '', max = Math.max(1, ...lignes.map((l) => Math.abs(l.valeur))) } = {}) {
  return `<div class="couchees">${lignes.map((l) => { const x = attribut && l.id ? `button type="button" ${attribut}="${e(l.id)}"` : 'div'; return `<${x} class="couchee"${l.bulle ? ` data-bulle="${e(l.bulle)}"` : ''}><span>${l.nom}</span><b>${l.texte}</b><i><u class="${l.valeur < 0 ? 'neg' : ''}" style="width:${(Math.abs(l.valeur) / max) * 100}%"></u></i>${l.detail ? `<small>${l.detail}</small>` : ''}</${x.split(' ')[0]}>`; }).join('')}</div>`;
}
// Où va chaque dollar : du revenu au profit, chaque coût retire sa part
export function cascade(revenu, couts, resultat, nomResultat) {
  let fait = 0; // chaque coût part où le précédent finit : l'escalier descend de gauche à droite, le profit reste au bout
  const p = (v) => `${revenu > 0 ? Math.max(0, Math.min(100, (v / revenu) * 100)) : 0}%`, part = (v) => (revenu > 0 ? pourcent((v / revenu) * 100) : '—');
  const rang = (nom, v, gauche, large, classe) => `<div class="etage ${classe}" data-bulle="${e(`${nom}|${argent(v)}|${part(v)} du revenu`)}"><span>${nom}</span><i><u style="left:${p(gauche)};width:${p(large)}"></u></i><b>${argent(v)}</b><small>${part(v)}</small></div>`;
  return `<div class="cascade">${rang('Revenu', revenu, 0, revenu, 'total')}${couts.filter(([, v]) => v > 0).map(([n, v]) => { const debut = fait; fait += v; return rang(n, v, debut, Math.min(v, Math.max(0, revenu - debut)), 'cout'); }).join('')}${rang(nomResultat, resultat, revenu - Math.max(0, resultat), Math.max(0, resultat), resultat < 0 ? 'total perte' : 'total gain')}</div>`;
}
export const legende = (series) => `<div class="legende">${series.map(([n, c]) => `<span><i class="point" style="--c:${c}"></i>${e(n)}</span>`).join('')}</div>`;
