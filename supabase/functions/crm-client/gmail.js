// Envoyer avec le Gmail de la personne. Le CRM demande seulement le droit d'envoyer : il ne peut pas lire la boîte.
// Chaque membre du bureau relie sa propre adresse (table crm_boites, fermée à tous sauf au serveur).
// https://developers.google.com/workspace/gmail/api/guides/sending
import { verifie, compterEnvoi } from './verification.js';
import { abonne, membreDe, pareil } from './commun.js';
import { adresseReponses, htmlPropre, inscrireCourriel, piecesValides } from './courriels.js';
import { joindreImages } from './courriel.js';
import { envoyerOutlook, outlookOffert } from './outlook.js';

const DROIT = 'https://www.googleapis.com/auth/gmail.send';
const offert = (x, compagnie_id) => { const essai = x.deps.config?.gmail_essai; return Boolean(x.deps.gmail && x.deps.coffre && (!essai || essai.includes(String(compagnie_id)))); };
const boiteDe = (x, compagnie_id, courriel) => x.db.un('boites', { compagnie_id, courriel });

// ---------- Le message ----------
const en64 = (t) => btoa(Array.from(new TextEncoder().encode(t), (o) => String.fromCharCode(o)).join(''));
const lignes = (t) => en64(t).replace(/.{76}/g, '$&\r\n');
// Un en-tête accentué se découpe en morceaux de 75 caractères au plus, sans couper une lettre en deux
function entete(t) {
  const propre = String(t || '').replace(/[\r\n\t\0]+/g, ' ').trim();
  if (/^[\x20-\x7e]*$/.test(propre) && propre.length < 60 && !propre.includes('=?')) return propre;
  const parts = [''];
  for (const l of propre) { if (new TextEncoder().encode(parts.at(-1) + l).length > 42) parts.push(''); parts[parts.length - 1] += l; }
  return parts.map((p) => `=?UTF-8?B?${en64(p)}?=`).join('\r\n ');
}
const nomEcrit = (n) => { const propre = String(n || '').replace(/["\\<>]/g, ''), c = entete(propre); return c.startsWith('=?') ? c : `"${c}"`; };
// Les pièces jointes enveloppent le message : d'abord le texte, puis chaque fichier
function avecPieces(message, pieces) {
  if (!pieces.length) return message;
  const coupe = `piece_${crypto.randomUUID()}`, i = message.indexOf('\r\nContent-Type: ');
  const fichiers = pieces.map((p) => `\r\n--${coupe}\r\nContent-Type: ${p.type}\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${p.nom.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(p.nom)}\r\n\r\n${p.base64.replace(/.{76}/g, '$&\r\n')}`).join('');
  return `${message.slice(0, i)}\r\nContent-Type: multipart/mixed; boundary="${coupe}"\r\n\r\n--${coupe}${message.slice(i)}${fichiers}\r\n--${coupe}--`;
}
export function ecrireMessage({ de, adresse, to, cc, subject, texte, html, repondreA, pieces = [] }) {
  const partie = (type, t) => `Content-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${lignes(t)}`, coupe = `crm_${crypto.randomUUID()}`;
  const tete = [`From: ${nomEcrit(de)} <${adresse}>`, `To: ${to}`, ...(cc ? [`Cc: ${cc}`] : []), `Subject: ${entete(subject)}`, ...(repondreA ? [`Reply-To: ${repondreA}`] : []), 'MIME-Version: 1.0'].join('\r\n');
  if (!html) return avecPieces(`${tete}\r\n${partie('text/plain', texte)}`, pieces);
  // Le logo voyage avec la page, dans la même enveloppe
  const p = joindreImages(html), lot = `lot_${coupe}`, page = partie('text/html', p.html);
  const riche = p.images.length ? `Content-Type: multipart/related; boundary="${lot}"\r\n\r\n--${lot}\r\n${page}${p.images.map((i) => `\r\n--${lot}\r\nContent-Type: ${i.type}; name="${i.nom}"\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <${i.cid}>\r\nContent-Disposition: inline; filename="${i.nom}"\r\n\r\n${i.base64.replace(/.{76}/g, '$&\r\n')}`).join('')}\r\n--${lot}--` : page;
  return avecPieces(`${tete}\r\nContent-Type: multipart/alternative; boundary="${coupe}"\r\n\r\n--${coupe}\r\n${partie('text/plain', texte)}\r\n--${coupe}\r\n${riche}\r\n--${coupe}--`, pieces);
}
const pourUrl = (t) => en64(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// ---------- L'accès ----------
class ARelier extends Error {}
const bientot = (s) => new Date(Date.now() + Number(s || 3600) * 1000).toISOString();
async function acces(x, b, neuf) {
  const { gmail, coffre } = x.deps, garde = !neuf && b.acces && new Date(b.acces_fin) - Date.now() > 12e4 && (await coffre.ouvrir(b.acces).catch(() => ''));
  if (garde) return garde;
  const jeton = await coffre.ouvrir(b.jeton).catch(() => { throw new ARelier(); });
  const r = await gmail('jeton', { grant_type: 'refresh_token', refresh_token: jeton }).catch((err) => { throw err.code === 'invalid_grant' ? new ARelier() : err; });
  Object.assign(b, await x.db.maj('boites', b.id, { acces: await coffre.fermer(r.access_token), acces_fin: bientot(r.expires_in) }));
  return r.access_token;
}
const droitPerdu = (err) => err.statut === 401 || (err.statut === 403 && /insufficient|permission|scope/i.test(`${err.code} ${err.message}`));

// La boîte d'où cette personne peut envoyer maintenant, sinon rien
export async function boitePrete(x, c, par) {
  if (!par || !(offert(x, c.id) || outlookOffert(x))) return null;
  const b = await boiteDe(x, c.id, par);
  if (!b?.actif || !(b.fournisseur === 'outlook' ? outlookOffert(x) : offert(x, c.id))) return null;
  // Un accès retiré ou réduit à l'équipe de chantier n'envoie plus rien
  const membre = await x.db.un('membres', { compagnie_id: c.id, courriel: par });
  return membre && membre.role !== 'equipe' ? b : null;
}

// Rend « gmail » si c'est parti, « perdu » si la personne doit relier son compte de nouveau, « panne » sinon, et null si rien n'est relié
export async function envoyerGmail(x, c, par, m) {
  const b = await boitePrete(x, c, par);
  if (!b) return null;
  const mime = ecrireMessage({ ...m, adresse: b.adresse });
  if (b.fournisseur === 'outlook') return envoyerOutlook(x, b, mime);
  const raw = pourUrl(mime);
  try {
    try { await x.deps.gmail('envoyer', { raw }, await acces(x, b)); } catch (err) {
      if (err.statut !== 401) throw err;
      await x.deps.gmail('envoyer', { raw }, await acces(x, b, true));
    }
    return 'gmail';
  } catch (err) {
    console.error('Gmail', err.statut, err.code, err.message);
    if (!(err instanceof ARelier) && !droitPerdu(err)) return 'panne';
    await x.db.maj('boites', b.id, { actif: false, acces: '', acces_fin: null, jeton: '' });
    return 'perdu';
  }
}
export async function etatGmail(x, c) {
  const g = offert(x, c.id), o = outlookOffert(x), b = g || o ? await boiteDe(x, c.id, x.membre) : null, fournisseur = b?.fournisseur || 'gmail';
  return { offert: g, outlook: o, fournisseur, tout: b?.tout === true, adresse: b?.adresse || '', actif: b?.actif === true && (fournisseur === 'outlook' ? o : g) };
}

export const ACTIONS_GMAIL = {
  gmail_relier: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie, true), { db } = x;
    x.exiger(offert(x, c.id), 'La connexion à Gmail n’est pas encore offerte.');
    const etat = `gm-${x.hasard(24)}`, b = await boiteDe(x, c.id, x.membre), champs = { etat, etat_le: x.le };
    if (b) await db.maj('boites', b.id, champs); else await db.inserer('boites', { compagnie_id: c.id, courriel: x.membre, adresse: '', jeton: '', acces: '', acces_fin: null, actif: false, ...champs });
    return x.bien({ url: `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: x.deps.config.gmail_app, response_type: 'code', scope: `openid email ${DROIT}`, redirect_uri: `${x.site}/`, access_type: 'offline', prompt: 'select_account consent', state: etat })}` });
  },
  gmail_finir: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie, true), { db, deps } = x, b = await boiteDe(x, c.id, x.membre);
    x.exiger(offert(x, c.id) && b?.etat && pareil(corps.etat, b.etat) && x.maintenant - new Date(b.etat_le) < 36e5, 'Cette connexion est expirée. Recommencez.', 409);
    await db.maj('boites', b.id, { etat: '', etat_le: null }); // une seule fois
    x.exiger(corps.code, 'Gmail n’est pas connecté. Vous pouvez recommencer quand vous voulez.');
    const r = await deps.gmail('jeton', { grant_type: 'authorization_code', code: String(corps.code), redirect_uri: `${x.site}/` }).catch((err) => { console.error('Gmail', err.statut, err.code); return null; });
    x.exiger(r, 'Google n’a pas terminé la connexion. Recommencez.', 502);
    x.exiger(String(r.scope || '').split(' ').includes(DROIT) && r.refresh_token, 'Il manque votre accord pour l’envoi. Recommencez et cochez la case « Envoyer des courriels en votre nom ».');
    // Le jeton d'identité vient directement de Google, par une connexion chiffrée
    let qui = {};
    try { qui = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(r.id_token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (o) => o.charCodeAt(0)))); } catch { /* illisible */ }
    const adresse = String(qui.email || '').toLowerCase();
    x.exiger(x.courrielValide(adresse) && qui.email_verified !== false, 'Google n’a pas donné votre adresse. Recommencez.');
    await db.maj('boites', b.id, { fournisseur: 'gmail', adresse, actif: true, jeton: await deps.coffre.fermer(r.refresh_token), acces: await deps.coffre.fermer(r.access_token), acces_fin: bientot(r.expires_in) });
    return x.bien({ adresse });
  },
  gmail_retirer: async (x, corps) => {
    const { c } = await membreDe(x, corps.compagnie, true), b = await boiteDe(x, c.id, x.membre);
    if (!b) return x.bien();
    if (b.jeton && b.fournisseur !== 'outlook' && x.deps.gmail && x.deps.coffre) await x.essayer(async () => x.deps.gmail('retirer', { token: await x.deps.coffre.ouvrir(b.jeton) }));
    await x.db.retirer('boites', { id: b.id });
    return x.bien();
  },
  // Un courriel à un client de la liste, ou depuis la boîte à une autre adresse (transfert, copie).
  // Sans Gmail, le CRM ouvre la messagerie de la personne : rien ne part de l'adresse de Korpo.
  courriel_lead: async (x, corps) => {
    const l = corps.lead ? await x.db.un('leads', { id: String(corps.lead) }) : null;
    const { c, m } = await membreDe(x, corps.lead ? l?.compagnie_id : corps.compagnie, true), objet = x.ligne(corps.objet, 200), message = x.texte(corps.texte, 3000);
    const liste = (v) => String(v || '').split(/[,;]/).map((y) => y.trim().toLowerCase()).filter(Boolean);
    const a = liste(corps.a || l?.courriel), cc = liste(corps.cc), tous = [...a, ...cc];
    // Un vendeur écrit à ses clients, pas à n'importe qui
    x.exiger(m.role !== 'vendeur' || (l && tous.every((y) => y === String(l.courriel || '').trim().toLowerCase())), 'Vous pouvez écrire seulement à vos clients.', 403);
    x.exiger(abonne(c, x.auj), 'Votre essai est terminé. Abonnez-vous pour envoyer des courriels.', 402);
    x.exiger(verifie(x, c), 'Votre entreprise doit être vérifiée avant d’écrire à des clients.', 403);
    x.exiger(a.length && tous.length <= 6 && tous.every((y) => x.courrielValide(y)), l && !corps.a ? 'Le courriel de ce client n’est pas valide.' : 'Vérifiez les adresses (6 au maximum).');
    const refus = l?.ne_pas_appeler || (await x.db.tous('leads', { compagnie_id: c.id })).some((y) => y.ne_pas_appeler && tous.includes(String(y.courriel || '').trim().toLowerCase()));
    x.exiger(!refus, 'Cette personne a demandé de ne plus être contactée.');
    x.exiger(objet && message, 'Écrivez un objet et un message.');
    x.exiger(!/\[[^\]]+\]/.test(`${objet} ${message}`), 'Remplissez les champs entre [crochets] avant d’envoyer.');
    const html = corps.html ? htmlPropre(String(corps.html).slice(0, 30000)) : '', pieces = piecesValides(x, corps.pieces);
    const nom = (await boiteDe(x, c.id, x.membre))?.fournisseur === 'outlook' ? 'Outlook' : 'Gmail';
    x.exiger(nom === 'Gmail' || pieces.reduce((n, p) => n + p.base64.length, 0) <= 3500000, 'Avec Outlook, les fichiers joints ne doivent pas dépasser 2,5 Mo.');
    await compterEnvoi(x, c);
    // La réponse du client revient dans le CRM quand la réception est offerte
    const retour = await adresseReponses(x, c);
    const r = await envoyerGmail(x, c, x.membre, { de: m.nom || c.nom, to: a.join(', '), ...(cc.length ? { cc: cc.join(', ') } : {}), subject: objet, texte: message, ...(html ? { html: `<div style="font-family:Arial,sans-serif;font-size:14px">${html}</div>` } : {}), pieces, ...(retour ? { repondreA: retour } : {}) });
    x.exiger(r === 'gmail', r === 'panne' ? `${nom} n’a pas confirmé l’envoi. Regardez vos messages envoyés avant de réessayer.` : `Votre ${nom} n’est plus connecté. Reconnectez-le dans la page Automatisations.`, 502);
    const modele = x.ligne(corps.modele, 40);
    await inscrireCourriel(x, { compagnie_id: c.id, lead_id: l?.id || null, sens: 'envoye', de: m.courriel, a: a.join(', '), cc: cc.join(', '), objet, texte: message, html, pieces: pieces.map((p) => ({ nom: p.nom, taille: Math.floor((p.base64.length * 3) / 4) })), par: m.nom || m.courriel, lu: true });
    if (l) await x.modifier('leads', l.id, (y) => ({ historique: [...(y.historique || []), { le: x.le, par: m.nom || m.courriel, type: 'courriel', texte: `${objet}\n${message}`, ...(modele ? { modele } : {}) }] }));
    return x.bien();
  }
};
