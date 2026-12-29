// Garde une copie de l'application sur l'appareil, pour pointer sans réseau.
// Le réseau passe toujours d'abord : la copie ne sert que s'il ne répond pas. Aucune donnée d'entreprise n'est gardée ici.
const COPIE = 'crm-79';
const FICHIERS = ['./', 'style.css', 'pipeline.css', 'pages.css', 'img/logo.png', 'securite.js',
  ...['app', 'base', 'donnees', 'calcul', 'outils', 'photo', 'pipeline', 'importer', 'soumissions', 'descriptions', 'envois', 'tableau', 'chantiers', 'calendrier', 'carte', 'heures', 'rentabilite', 'factures', 'courriels', 'infos', 'automatisations', 'mesure', 'depot', 'virements', 'comptable', 'quickbooks', 'equipe', 'reglages', 'metiers', 'depart', 'services', 'service', 'marque', 'forfaits', 'alertes', 'telephone', 'graphiques', 'doc/documents', 'doc/texte', 'doc/messages', 'doc/logo', 'doc/illustrations'].map((n) => `${n}.js`)];
const AILLEURS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const SUPABASE = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js';
const siens = new Set(FICHIERS.map((f) => new URL(f, self.registration.scope).href));
siens.add(new URL('index.html', self.registration.scope).href);

self.addEventListener('install', (ev) => ev.waitUntil((async () => {
  const c = await caches.open(COPIE);
  await Promise.all([...FICHIERS.map((f) => new URL(f, self.registration.scope).href), SUPABASE].map(async (u) => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${u} : ${r.status}`); await c.put(u, r); }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', (ev) => ev.waitUntil(caches.keys().then((l) => Promise.all(l.filter((n) => n.startsWith('crm-') && n !== COPIE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (ev) => {
  const u = new URL(ev.request.url), sien = siens.has(u.origin + u.pathname);
  if (ev.request.method !== 'GET' || !(sien || AILLEURS.includes(u.hostname))) return;
  ev.respondWith((async () => {
    const c = await caches.open(COPIE), cle = sien ? u.origin + u.pathname.replace(/index\.html$/, '') : ev.request, reseau = fetch(ev.request).then((r) => { if (r.ok) c.put(cle, r.clone()); return r; });
    const garde = await c.match(cle);
    if (!garde) return reseau;
    // Réseau trop lent sur un chantier : la copie après quatre secondes
    reseau.catch(() => {});
    return Promise.race([reseau.catch(() => garde), new Promise((ok) => setTimeout(() => ok(garde), 4000))]);
  })());
});

// ---------- Alertes, même quand le CRM est fermé ----------
self.addEventListener('push', (ev) => {
  let m = {};
  try { m = ev.data.json(); } catch { /* alerte vide */ }
  ev.waitUntil(self.registration.showNotification(m.titre || 'Korpo CRM', { body: m.texte || 'Du nouveau dans votre CRM.', icon: 'img/icone-192.png', lang: 'fr-CA', data: { chemin: m.chemin || '/', compagnie: m.compagnie || '' } }));
});
self.addEventListener('notificationclick', (ev) => {
  ev.notification.close();
  const alerte = ev.notification.data || {}, chemin = /^\/(#\/[\w\/-]*)?$/.test(alerte.chemin || '') ? alerte.chemin : '/';
  ev.waitUntil((async () => {
    // Les pages des clients sont sur le même site : seule celle du CRM compte
    const ouvert = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => ['/', '/index.html'].includes(new URL(c.url).pathname));
    if (!ouvert) return self.clients.openWindow(`/${alerte.compagnie ? `?entreprise=${encodeURIComponent(alerte.compagnie)}` : ''}${chemin.slice(1)}`);
    await ouvert.focus();
    ouvert.postMessage({ alerte: { chemin, compagnie: alerte.compagnie } });
  })());
});
