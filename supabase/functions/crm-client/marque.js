// Lire le logo et les couleurs du site d'une entreprise. Seules des couleurs et de petites images reviennent, jamais la page.
// deps.lireWeb(adresse, sortes, max) vient d'index.ts : { url, type, octets } ou rien. Le serveur ne doit jamais ouvrir une adresse interne.
import { membreDe } from './commun.js';

const PRIVEES = [/^0\./, /^10\./, /^127\./, /^169\.254\./, /^192\.(168|0)\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^198\.1[89]\./, /^(22[4-9]|2[3-5]\d)\./];
export const ipPublique = (ip) => (/^\d+\.\d+\.\d+\.\d+$/.test(ip) ? !PRIVEES.some((r) => r.test(ip)) : /^[23][0-9a-f]{3}:/i.test(ip) && !/^2002:|^2001:0?:/i.test(ip));
// Une adresse web ordinaire : pas d'adresse IP, de port, de mot de passe ni de nom réservé
export function adressePublique(texte, base) {
  let u;
  try { u = new URL(base || /^https?:\/\//i.test(texte) ? texte : `https://${texte}`, base); } catch { return null; }
  if (u.protocol === 'http:') u.protocol = 'https:';
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  if (u.protocol !== 'https:' || u.port || u.username || u.password || !/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(h) || /\.(local|localhost|internal|intranet|lan|home|corp|test|invalid|example|onion|arpa)$/.test(h)) return null;
  u.hash = '';
  return u.href;
}

// ---------- Couleurs ----------
const hex = (r, v, b) => `#${[r, v, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
const rvb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const vif = (c) => { const l = rvb(c); return Math.max(...l) - Math.min(...l); };
const clarte = (c) => { const [r, v, b] = rvb(c); return 0.299 * r + 0.587 * v + 0.114 * b; };
const proches = (a, b) => rvb(a).reduce((n, x, i) => n + Math.abs(x - rvb(b)[i]), 0) < 40;
function tsl(t, s, l) { const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + t / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return hex(f(0), f(8), f(4)); }
export function enHex(t) {
  let m = /^#([0-9a-f]{3})$/i.exec(t);
  if (m) return `#${[...m[1]].map((x) => x + x).join('')}`.toLowerCase();
  if ((m = /^#([0-9a-f]{6})$/i.exec(t))) return t.toLowerCase();
  if ((m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/i.exec(t))) return m[4] && Number(m[4]) / (m[5] ? 100 : 1) < 0.9 ? '' : hex(...[m[1], m[2], m[3]].map((x) => Math.min(255, Number(x))));
  if ((m = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+([\d.]+)(%?))?\s*\)$/i.exec(t))) return m[4] && Number(m[4]) / (m[5] ? 100 : 1) < 0.9 ? '' : tsl(Number(m[1]) % 360, Math.min(1, m[2] / 100), Math.min(1, m[3] / 100));
  return '';
}
const COULEUR = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|(?:rgb|hsl)a?\([^)]{5,50}\)/gi;
// Les palettes livrées avec WordPress et Bootstrap, et les couleurs des réseaux sociaux, ne sont pas celles de l'entreprise
const FOURNIES = /^--(bs-|wp--preset--(color--(black|white|cyan-bluish-gray|pale-pink|vivid-|luminous-|light-green-cyan|pale-cyan-blue)|gradient|duotone|shadow)|swiper|fa-|(blue|indigo|purple|pink|red|orange|yellow|green|teal|cyan|success|info|warning|danger)$)/i;
const RESEAUX = ['#1877f2', '#3b5998', '#25d366', '#1da1f2', '#0077b5', '#0a66c2', '#ff0000', '#e4405f', '#c13584', '#bd081c', '#007aff', '#0000ee', '#007bff', '#0d6efd'];
export function couleursDe(css, themes = []) {
  const poids = new Map(), noter = (t, n) => { const c = enHex(t.trim()); if (c && !RESEAUX.includes(c)) poids.set(c, (poids.get(c) || 0) + n); };
  for (const t of themes) noter(t, 25);
  for (const [, nom, valeur] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([a-z-][\w-]{1,80})\s*:\s*([^;{}]{3,300})/gi)) {
    if (FOURNIES.test(nom)) continue;
    const n = nom.startsWith('--') ? (/primary|brand|accent|main|theme|principale/i.test(nom) ? 30 : /secondary|color|couleur/i.test(nom) ? 8 : 2) : /^background/i.test(nom) ? 3 : 1;
    for (const [c] of valeur.matchAll(COULEUR)) noter(c, n);
  }
  const l = [];
  for (const [c, n] of [...poids].sort((a, b) => b[1] - a[1])) { const p = l.find((x) => proches(x.c, c)); if (p) p.n += n; else l.push({ c, n }); }
  l.sort((a, b) => b.n - a.n);
  const vives = l.filter((x) => vif(x.c) >= 45 && clarte(x.c) < 240).slice(0, 7), sombre = l.find((x) => vif(x.c) < 45 && clarte(x.c) < 75 && clarte(x.c) > 8);
  return [...vives, ...(sombre ? [sombre] : [])].map((x) => x.c);
}

// ---------- Logo ----------
const decoder = (t) => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").trim();
const attribut = (balise, nom) => { const m = new RegExp(`\\s${nom}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(balise); return m ? decoder(m[1] ?? m[2] ?? m[3] ?? '') : ''; };
export function logosDe(html, base) {
  const l = [], ajouter = (t) => { const u = t && !/^data:/i.test(t) && adressePublique(t, base); if (u && !l.includes(u)) l.push(u); };
  const images = [...html.matchAll(/<img\b[^>]{0,3000}>/gi)].map((m) => m[0]);
  for (const b of images.filter((x) => /logo/i.test(x)).slice(0, 3)) ajouter([attribut(b, 'data-src'), attribut(b, 'data-lazy-src'), attribut(b, 'src'), attribut(b, 'srcset').split(/[\s,]+/)[0]].find((x) => x && !/^data:/i.test(x)));
  const donnees = /"logo"\s*:\s*(?:"([^"]{5,500})"|\{[^{}]{0,500}?"(?:url|contentUrl)"\s*:\s*"([^"]{5,500})")/i.exec(html);
  if (donnees) ajouter((donnees[1] || donnees[2]).replace(/\\\//g, '/'));
  const liens = [...html.matchAll(/<link\b[^>]{0,1500}>/gi)].map((m) => m[0]);
  for (const sorte of [/apple-touch-icon/i, /^(shortcut )?icon$/i]) ajouter(attribut(liens.findLast((b) => sorte.test(attribut(b, 'rel'))) || '', 'href'));
  return l.slice(0, 5);
}
const texteDe = (o) => new TextDecoder().decode(o);
const enBase64 = (o) => { let t = ''; for (let i = 0; i < o.length; i += 8192) t += String.fromCharCode(...o.subarray(i, i + 8192)); return btoa(t); };

export async function lireMarque(lire, adresse) {
  const page = await lire(adresse, /html/i, 2500000);
  if (!page) return null;
  const html = texteDe(page.octets), liens = [...html.matchAll(/<link\b[^>]{0,1500}>/gi)].map((m) => m[0]);
  const feuilles = [...new Set(liens.filter((b) => /stylesheet/i.test(attribut(b, 'rel'))).map((b) => adressePublique(attribut(b, 'href'), page.url)).filter((u) => u && !/fonts\.googleapis|font-?awesome|bootstrap|swiper/i.test(u)))].slice(0, 6);
  const [css, images] = await Promise.all([
    Promise.all(feuilles.map((u) => lire(u, /css/i, 1200000).catch(() => null))),
    Promise.all(logosDe(html, page.url).map((u) => lire(u, /^image\/(png|jpe?g|webp|gif|svg\+xml)/i, 600000).catch(() => null)))
  ]);
  const styles = [...[...html.slice(0, 500000).matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]), ...css.filter(Boolean).map((x) => texteDe(x.octets)), ...[...html.matchAll(/\sstyle\s*=\s*"([^"]{5,1000})"/gi)].map((m) => decoder(m[1]))].join(';\n').slice(0, 6000000);
  const themes = [...html.matchAll(/<meta\b[^>]{0,500}>/gi)].map((m) => m[0]).filter((b) => /theme-color/i.test(attribut(b, 'name'))).map((b) => attribut(b, 'content'));
  return { couleurs: couleursDe(styles, themes), logos: images.filter((x) => x?.octets.length).slice(0, 4).map((x) => `data:${x.type.split(';')[0].toLowerCase()};base64,${enBase64(x.octets)}`) };
}

export const ACTIONS_MARQUE = {
  marque_lire: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie), adresse = adressePublique(String(corps.adresse || '').trim().slice(0, 300));
    x.exiger(adresse, 'Cette adresse ne ressemble pas à un site web. Exemple : monentreprise.ca');
    await x.limiter(`marque:${c.id}`, 20, 24, 'Vous avez lu plusieurs sites aujourd’hui. Réessayez demain.');
    const r = await lireMarque(x.deps.lireWeb, adresse).catch((err) => { console.error('Site', err?.message); return null; });
    x.exiger(r, 'Ce site ne se laisse pas lire. Vérifiez l’adresse, ou choisissez votre logo et vos couleurs plus bas.', 502);
    x.exiger(r.couleurs.length || r.logos.length, 'Aucun logo ni couleur claire trouvés sur ce site. Choisissez-les plus bas.', 404);
    return x.bien(r);
  }
};
