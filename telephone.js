// Alertes sur cet appareil : la personne les active elle-même. Sur iPhone, il faut d'abord ajouter le CRM à l'écran d'accueil.
import { e, ico, dire, fenetre, enTete } from './outils.js';
import { S } from './donnees.js';

let base = null;
export const demarrer = (fournis) => { base = fournis.base; };
const appeler = (action, plus = {}) => base.appelClient({ action, compagnie: S.compagnie.id, ...plus });
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installe = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const capable = () => Boolean(navigator.serviceWorker && window.PushManager && window.Notification);
const abonnement = async () => (capable() ? (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) || null : null);
const octets = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
// Un abonnement fait avec une ancienne clé du serveur ne reçoit plus rien : l'appareil n'est pas vraiment activé
const bonneCle = (a) => { const cle = S.branchements?.telephone?.cle, sienne = a?.options?.applicationServerKey; return !cle || !sienne || [...new Uint8Array(sienne)].join() === [...octets(cle)].join(); };

async function etat() {
  if (!capable()) return iphone() && !installe() ? 'installer' : 'impossible';
  if (Notification.permission === 'denied') return 'bloque';
  const a = Notification.permission === 'granted' && (await abonnement());
  return a && bonneCle(a) ? 'actif' : 'inactif';
}
const MOTS = {
  installer: '<p>Sur un iPhone, le CRM doit d’abord être sur votre écran d’accueil :</p><ol class="etapes-simples"><li>Dans Safari, touchez <b>Partager</b> (le carré avec une flèche).</li><li>Choisissez <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.</li><li>Ouvrez le CRM avec sa nouvelle icône et connectez-vous.</li><li>Revenez ici et touchez <b>Activer</b>.</li></ol>',
  impossible: '<p>Ce navigateur ne peut pas recevoir d’alertes. Essayez avec Chrome, Edge ou Safari à jour.</p>',
  bloque: '<p>Les notifications du CRM sont bloquées sur cet appareil. Permettez-les dans les réglages de votre téléphone ou de votre navigateur, puis revenez ici.</p>',
  inactif: '<p>Soyez averti ici, même quand le CRM est fermé, dès qu’un client signe, paie, écrit ou demande un prix.</p>',
  actif: '<p><b>Les alertes sont actives sur cet appareil.</b> Faites la même chose sur vos autres appareils si vous le voulez.</p>'
};
export async function ouvrirTelephone() {
  const f = fenetre(`<div class="kx-pipe-fiche telephone">${enTete('Alertes sur cet appareil')}<div data-corps></div></div>`, 'petite'), zone = f.querySelector('[data-corps]');
  const montrer = async () => {
    if (S.branchements && !S.branchements.telephone?.offert) { zone.innerHTML = '<p>Les alertes ne sont pas disponibles en ce moment.</p>'; return; }
    const x = await etat();
    zone.innerHTML = `${MOTS[x]}${x === 'inactif' ? `<button type="button" class="ui-btn ui-btn-primary" data-geste="activer">${ico('cloche')}Activer</button>` : x === 'actif' ? '<button type="button" class="ui-btn ui-btn-primary" data-geste="essayer">M’envoyer une alerte d’essai</button><button type="button" class="ui-btn ui-btn-outline" data-geste="arreter">Désactiver</button>' : ''}`;
  };
  zone.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-geste]');
    if (!b || b.disabled) return;
    b.disabled = true;
    try { await GESTES[b.dataset.geste](); } catch (x) { console.warn(x); dire(x.message && x.clair ? x.message : 'Ça n’a pas fonctionné. Vérifiez votre connexion et réessayez.', 'error'); }
    if (f.open) await montrer();
  });
  await montrer();
}
const clair = (m) => Object.assign(new Error(m), { clair: true });
const reussi = (r) => { if (!r.ok) throw clair(r.erreur); return r; };
async function abonner(cle) {
  const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register('sw.js'));
  if (!reg.active) await navigator.serviceWorker.ready;
  const voulu = { userVisibleOnly: true, applicationServerKey: octets(cle) };
  let a;
  try { a = await reg.pushManager.subscribe(voulu); } catch (x) { if (x.name !== 'InvalidStateError') throw x; await (await reg.pushManager.getSubscription())?.unsubscribe(); a = await reg.pushManager.subscribe(voulu); }
  try { reussi(await appeler('telephone_ajouter', { abonnement: a.toJSON() })); } catch (x) { await a.unsubscribe(); throw x; }
}
const GESTES = {
  activer: async () => {
    // La demande de permission doit suivre le toucher, avant tout appel au serveur
    if ((await Notification.requestPermission()) !== 'granted') throw clair('Les alertes n’ont pas été permises.');
    const cle = S.branchements?.telephone?.cle || reussi(await appeler('branchements')).telephone?.cle;
    if (!cle) throw clair('Les alertes ne sont pas disponibles en ce moment.');
    await abonner(cle);
    dire('Les alertes sont actives sur cet appareil.');
  },
  essayer: async () => { reussi(await appeler('telephone_essai', { endpoint: (await abonnement())?.endpoint })); dire('Alerte envoyée : elle arrive dans quelques secondes.'); },
  arreter: async () => { await retirer(); dire('Les alertes sont désactivées sur cet appareil.'); }
};
async function retirer() {
  const a = await abonnement();
  if (!a) return;
  await a.unsubscribe();
  await appeler('telephone_retirer', { endpoint: a.endpoint });
}
// À la déconnexion : la prochaine personne sur cet appareil ne reçoit pas les alertes de celle-ci
export const quitter = async () => { try { await Promise.race([retirer(), new Promise((ok) => setTimeout(ok, 4000))]); } catch (x) { console.warn(x); } };
// À l'ouverture : l'appareil déjà activé reste relié à la bonne personne et à la bonne entreprise
export async function rappeler() {
  try {
    const { offert, cle } = S.branchements?.telephone || {}, a = offert && capable() && Notification.permission === 'granted' && (await abonnement());
    if (!a) return;
    if (bonneCle(a)) await appeler('telephone_ajouter', { abonnement: a.toJSON() }); else { await a.unsubscribe(); await abonner(cle); await appeler('telephone_retirer', { endpoint: a.endpoint }); }
  } catch (x) { console.warn(x); }
}
