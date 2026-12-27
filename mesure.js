// Compte les visites et les inscriptions des pages publiques : aucun nom, témoin ni identifiant de visiteur.
import { URL_BASE, CLE } from './base.js';

// D'où vient la personne : la publicité (adresse de la page) d'abord, sinon le site qui l'a envoyée
export function provenance(adresse, referent) {
  const q = new URL(adresse).searchParams, source = (q.get('utm_source') || '').toLowerCase();
  if (q.has('gclid') || source === 'google') return 'google';
  if (q.has('fbclid') || ['facebook', 'meta', 'fb', 'instagram', 'ig'].includes(source)) return 'facebook';
  if (source) return source;
  let hote = '';
  try { hote = new URL(referent).hostname.replace(/^www\./, ''); } catch { /* arrivée directe */ }
  if (/(^|\.)google\./.test(hote)) return 'google';
  if (/(^|\.)(facebook|instagram)\.com$/.test(hote)) return 'facebook';
  return hote || 'direct';
}
// La source suit la personne d'une page à l'autre, jusqu'à l'ouverture du compte par le lien reçu
function source() {
  const ici = provenance(location.href, document.referrer);
  try {
    if (ici !== 'direct' && !ici.endsWith('korposolutions.com')) { localStorage.setItem('crm_source', ici); return ici; }
    return localStorage.getItem('crm_source') || ici;
  } catch { return ici; }
}
export function noter(evenement, page) {
  // Seulement en ligne, et jamais si le navigateur demande de ne pas être suivi
  if (location.hostname !== 'crm.korposolutions.com' || navigator.doNotTrack === '1' || navigator.globalPrivacyControl) return;
  fetch(`${URL_BASE}/rest/v1/rpc/noter_visite_site`, { method: 'POST', keepalive: true, headers: { apikey: CLE, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_page: page, p_evenement: evenement, p_provenance: source() }) }).catch(() => {});
}
