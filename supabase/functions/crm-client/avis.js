// Lire l'avis qu'Interac envoie à l'entreprise quand un virement arrive. Aucune dépendance : essayé dans tests/essai.html.
// Le client écrit lui-même une partie de l'avis (son message) : au moindre doute, « ambigu », et une personne confirme.
export const INTERAC = 'notify@payments.interac.ca';
const GMAIL = 'forwarding-noreply@google.com';
const SIGNES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç' };
const caractere = (n) => { try { return String.fromCodePoint(n); } catch { return ' '; } };
const enTexte = (html) => String(html || '').replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<br\b[^>]*>|<\/(p|div|td|tr|h\d|li|table)>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => caractere(Number(n))).replace(/&#x([\da-f]+);/gi, (_, n) => caractere(parseInt(n, 16))).replace(/&(\w+);/g, (tout, n) => SIGNES[n.toLowerCase()] ?? tout);
const propre = (t) => String(t || '').normalize('NFC').replace(/['’]/g, '’').split('\n').map((l) => l.replace(/[\s\u200b-\u200d\ufeff]+/g, ' ').trim()).filter(Boolean).join('\n');

// « $1,020.50 » ou « 1 020,50 $ », en cents
const MONTANT = /\$ ?(\d{1,3}(?:[ ,]\d{3})+|\d+)[.,](\d{2})(?!\d)|(?<![\d.,])(\d{1,3}(?:[ ,]\d{3})+|\d+)[.,](\d{2}) ?\$/g;
const montants = (t) => [...t.matchAll(MONTANT)].map((m) => Number((m[1] || m[3]).replace(/\D/g, '')) * 100 + Number(m[2] || m[4]));
const TITRES = { message: 'Message', date: 'Date', reference: 'Reference Number|Num[ée]ro de r[ée]f[ée]rence', nom: 'Sent From|Envoy[ée] par|Exp[ée]diteur', montant: 'Amount|Montant' };
const SUITE = Object.values(TITRES).join('|');
const lire = (texte, titre) => [...texte.matchAll(new RegExp(`(?:^|\\n)(?:${TITRES[titre]}) ?:([\\s\\S]*?)(?=\\n(?:${SUITE}) ?:|$)`, 'gi'))].map((m) => m[1].trim());

// Rend null si ce n'est pas un virement qui entre : argent envoyé, rappel, publicité…
export function lireAvis({ objet, texte, html }) {
  const o = propre(objet).replace(/\n/g, ' '), t = propre(String(texte || '').trim() ? texte : enTexte(html)), entree = /you(?:’ve| have)? received|vous avez reçu/i.test(o), attente = /sent you|vous a envoyé/i.test(o);
  if (!/interac/i.test(o) || !(entree || attente)) return null;
  const messages = lire(t, 'message'), references = lire(t, 'reference').map((x) => /^[A-Za-z0-9-]{6,40}/.exec(x)?.[0]).filter(Boolean), noms = lire(t, 'nom'), sommes = montants(o), toutes = new Set([...sommes, ...montants(t)]);
  const nom = noms[0]?.split('\n')[0] || /(?:received .*? from|reçu .*? de) (.+?) (?:and|et) /i.exec(o)?.[1] || /(?:^|: ?)([^:]+?) (?:sent you|vous a envoyé)/i.exec(o)?.[1] || '';
  // Déposé : dit par l'objet ou par l'en-tête, jamais par le message du client
  const depose = entree && !attente && /deposited|déposé/i.test(`${o}\n${t.split(/\n(?:Transfer Details|Détails du virement|Message ?:)/i)[0]}`);
  return { nom: nom.slice(0, 120), montant: (sommes[0] ?? [...toutes][0] ?? 0) / 100, message: (messages[0] || '').replace(/\n/g, ' ').slice(0, 400), reference: references[0] || '', depose, ambigu: sommes.length !== 1 || toutes.size !== 1 || messages.length > 1 || references.length > 1 || noms.length > 1 };
}
// Gmail demande un code avant de transférer : il arrive ici, et le CRM le montre au propriétaire
export function lireCodeGmail({ de, objet, texte, html }) {
  if (de !== GMAIL) return null;
  const t = propre(texte || enTexte(html)), code = /\(#(\d{6,12})\)/.exec(String(objet))?.[1] || /code[^:\n]*: ?(\d{6,12})/i.exec(t)?.[1];
  return code ? { code, compte: /[^\s@<>"()]+@[^\s@<>"()]+\.[a-z]{2,}/i.exec(t)?.[0]?.slice(0, 160) || '' } : null;
}
// Les nombres écrits par le client dans son message, sans les montants
export const nombresDe = (message) => (propre(message).replace(MONTANT, ' ').match(/\d+/g) || []).map((n) => String(Number(n)));
