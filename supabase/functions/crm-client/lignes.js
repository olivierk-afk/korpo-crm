// La ligne téléphonique de l'entreprise, chez le fournisseur qu'elle a déjà. Korpo n'a aucun numéro à attribuer.
//   twilio : textos et appels · justcall : textos et appels manqués (forfait Team et plus)
//   onoff : On/Off Business envoie ses avis ; son API n'envoie pas de texto · autre : Zapier ou Make fait le pont
// Chaque entreprise a une adresse secrète (branchement « ligne »). Ses clés sont chiffrées dans la base (branchement « textos »).
// Twilio : https://www.twilio.com/docs/phone-numbers/api/incomingphonenumber-resource
// JustCall : https://developer.justcall.io/reference/webhook_create_v21 · /docs/dynamic-webhook-signatures
// On/Off : https://docs.onoffbusiness.com/webhook/reference/send-call-log · /send-sms-log
import { verifie, AVANT } from './verification.js';
import { nombre } from '../../../calcul.js';
import { echapper as e } from '../../../doc/texte.js';
import { TEXTOS } from '../../../doc/messages.js';
import { abonne, garderBranchement, pareil, patron, signer } from './commun.js';
import { inscrireTexto, rattacherTextos, proposerVisite, reponseVisite, URGENT } from './suivi.js';
import { cocherStop } from './courriels.js';

const garnir = (t, c, nom, plus = {}) => Object.entries(plus).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), String(t)).replaceAll('{compagnie}', c.nom).replaceAll('{prenom}', String(nom || '').split(' ')[0]).replace(/ +([,.])/g, '$1');
const FOURNISSEURS = { twilio: 'Twilio', justcall: 'JustCall', onoff: 'On/Off Business', autre: 'Autre application' };
const e164 = (tel) => `+1${String(tel).replace(/\D/g, '').slice(-10)}`;
// Le serveur n'écrit qu'aux adresses de Zapier et de Make, jamais à une adresse quelconque
const crochetValide = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.port && (x.hostname === 'hooks.zapier.com' || /^hook\.[a-z0-9]+\.make\.com$/.test(x.hostname)); } catch { return false; } };
export const lignesOffertes = (x) => Boolean(x.deps.telephonie && x.deps.coffre);
const ouvrir = async (x, b) => (b?.donnees?.secret ? JSON.parse(await x.deps.coffre.ouvrir(b.donnees.secret)) : {});
const envoie = (b) => ['twilio', 'justcall'].includes(b?.donnees?.par) || b?.donnees?.envoi === true;
export const etatLigne = (x, b) => ({ offert: lignesOffertes(x), par: b?.actif ? b.donnees.par : '', chez: b?.actif ? FOURNISSEURS[b.donnees.par] : '', numero: b?.actif ? x.enTelephone(b.donnees.numero) : '', envoie: Boolean(b?.actif && envoie(b)), appels: b?.actif ? b.donnees.appels !== false : false, vers: b?.donnees?.vers || '' });

// ---------- Envoyer ----------
async function expedier(x, c, b, tel, texte) {
  const s = await ouvrir(x, b), t = x.deps.telephonie, a = e164(tel), { par, numero } = b.donnees;
  if (par === 'twilio') return t.twilio('POST', 'Messages.json', { From: e164(numero), To: a, Body: texte }, s);
  if (par === 'justcall') return t.justcall('POST', 'texts/new', { justcall_number: e164(numero), contact_number: a, body: texte }, s);
  return t.crochet(s.envoi, { telephone: a, texte, entreprise: c.nom });
}
export async function envoyerTexto(x, c, tel, texte) {
  const { db, exiger, limiter, enTelephone, auj } = x, numero = enTelephone(tel), b = lignesOffertes(x) && (await db.un('branchements', { compagnie_id: c.id, genre: 'textos', actif: true }));
  exiger(verifie(x, c), AVANT, 403);
  exiger(b && envoie(b) && abonne(c, auj), 'Votre ligne n’est pas branchée pour envoyer des textos. Utilisez votre téléphone.');
  exiger(numero, 'Ce numéro de téléphone n’est pas valide.');
  exiger(!(await db.un('textos_refus', { compagnie_id: c.id, telephone: numero })), 'Cette personne ne veut plus recevoir de textos.');
  await limiter(`texto:${c.id}`, 200, 24, 'Limite de 200 textos par jour atteinte. Réessayez demain.');
  exiger(await x.essayer(async () => { await expedier(x, c, b, numero, texte); return true; }), `${FOURNISSEURS[b.donnees.par]} n’a pas accepté ce texto. Vérifiez votre compte chez eux, ou écrivez de votre téléphone.`, 502);
  await inscrireTexto(x, c, { tel: numero, sens: 'envoye', texte });
  return true;
}
// Un message automatique ne bloque jamais ce qui l'a déclenché
export async function textoAuto(x, c, genre, tel, nom, plus) {
  const t = (await x.db.un('reglages', { compagnie_id: c.id }))?.textos || {};
  if (t[genre] !== true) return '';
  // Le nom de l'entreprise et le moyen d'arrêter restent toujours là, même si le texte a été réécrit
  const ecrit = garnir(t[`${genre}_texte`] || TEXTOS[genre], c, nom, plus), corps = ecrit.toLowerCase().includes(c.nom.toLowerCase()) ? ecrit : `${c.nom} : ${ecrit}`, fin = ' ARRET pour ne plus recevoir de textos.';
  const texte = /\barr[eêÊ]t\b|\bstop\b/i.test(corps.slice(0, 480)) ? corps.slice(0, 480) : corps.slice(0, 480 - fin.length) + fin;
  try { await envoyerTexto(x, c, tel, texte); return texte; } catch (err) { console.warn(err.message); return ''; }
}

// ---------- Brancher ----------
// Les numéros du compte ; une clé refusée se dit en mots simples
async function numeros(x, par, s) {
  const t = x.deps.telephonie, lire = async (f) => { try { return await f(); } catch (err) { console.error(par, err.message); x.exiger(false, err.statut === 403 && par === 'justcall' ? 'JustCall refuse l’accès. Il faut leur forfait Team ou plus élevé.' : [401, 403, 404].includes(err.statut) ? `${FOURNISSEURS[par]} ne reconnaît pas ces clés. Copiez-les de nouveau, sans espace.` : `${FOURNISSEURS[par]} ne répond pas. Réessayez dans un instant.`, 502); } };
  if (par === 'twilio') {
    x.exiger(/^AC[0-9a-f]{32}$/i.test(s.sid), 'Le « Account SID » commence par AC et compte 34 caractères.');
    x.exiger(/^[0-9a-f]{32}$/i.test(s.jeton), 'Le « Auth Token » compte 32 caractères.');
    const l = (await lire(() => t.twilio('GET', 'IncomingPhoneNumbers.json', { PageSize: 100 }, s))).incoming_phone_numbers || [], libre = (u) => !u || u.startsWith(x.deps.adresse) || /^https?:\/\/demo\.twilio\.com\//.test(u);
    return l.filter((n) => /^\+1\d{10}$/.test(n.phone_number)).map((n) => ({ id: n.sid, numero: x.enTelephone(n.phone_number), nom: '', texto: n.capabilities?.sms !== false, occupe: Boolean(n.sms_application_sid) || !libre(n.sms_url), bloque: Boolean(n.sms_application_sid), appels: !n.voice_application_sid && !n.trunk_sid && libre(n.voice_url), avant: Object.fromEntries([['SmsUrl', n.sms_url], ['VoiceUrl', n.voice_url]].map(([k, u]) => [k, u && !u.startsWith(x.deps.adresse) ? u : ''])) }));
  }
  x.exiger(s.cle && s.jeton, 'Copiez la clé et le secret de JustCall.');
  const l = (await lire(() => t.justcall('GET', 'phone-numbers', { per_page: 100 }, s))).data || [];
  return l.filter((n) => x.enTelephone(n.justcall_number)).map((n) => ({ id: String(n.id), numero: x.enTelephone(n.justcall_number), nom: String(n.justcall_line_name || ''), texto: !/^no$/i.test(n.capabilities?.sms || ''), occupe: false, appels: true }));
}
const clesDe = (x, corps) => (corps.par === 'twilio' ? { sid: x.ligne(corps.sid, 60), jeton: x.ligne(corps.jeton, 200) } : { cle: x.ligne(corps.cle, 300), jeton: x.ligne(corps.jeton, 300) });
const adresseSecrete = async (x, c) => { const cle = x.hasard(24); await garderBranchement(x, c.id, 'ligne', { cle: await x.sha256(cle), actif: true }); return `${x.deps.adresse}?canal=ligne&cle=${cle}`; };
async function debrancher(x, b) {
  if (!b?.actif) return;
  const s = await x.essayer(() => ouvrir(x, b)), t = x.deps.telephonie, d = b.donnees;
  // On remet chez le fournisseur ce qu'on y avait changé, sans toucher au reste
  if (s && d.par === 'twilio') await x.essayer(() => t.twilio('POST', `IncomingPhoneNumbers/${d.id}.json`, d.avant, s));
  if (s && d.par === 'justcall') await x.essayer(async () => {
    const ids = [], voir = (o) => { if (Array.isArray(o)) o.forEach(voir); else if (o && typeof o === 'object') { if (o.webhook_url === s.adresse && o.url_id) ids.push(o.url_id); Object.values(o).forEach(voir); } };
    voir(await t.justcall('GET', 'webhooks', null, s));
    for (const i of ids) await t.justcall('DELETE', `webhooks/url/${encodeURIComponent(i)}`, null, s);
  });
}
export const ACTIONS_LIGNE = {
  ligne_numeros: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie);
    x.exiger(lignesOffertes(x), 'Le branchement des lignes n’est pas encore offert.');
    x.exiger(['twilio', 'justcall'].includes(corps.par), 'Choisissez votre fournisseur.');
    await x.limiter(`ligne:${c.id}`, 30, 1, 'Trop d’essais. Réessayez dans une heure.');
    const l = (await numeros(x, corps.par, clesDe(x, corps))).filter((n) => n.texto && !n.bloque);
    x.exiger(l.length, `Aucun numéro canadien ou américain capable de recevoir des textos dans ce compte ${FOURNISSEURS[corps.par]}.`);
    return x.bien({ numeros: l.map(({ avant, bloque, texto, ...n }) => n) });
  },
  ligne_relier: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), { par } = corps, vers = x.enTelephone(corps.vers), t = x.deps.telephonie;
    x.exiger(lignesOffertes(x), 'Le branchement des lignes n’est pas encore offert.');
    x.exiger(Object.hasOwn(FOURNISSEURS, par), 'Choisissez votre fournisseur.');
    x.exiger(vers || !x.ligne(corps.vers), 'Le téléphone qui sonne doit avoir 10 chiffres.');
    await x.limiter(`ligne:${c.id}`, 30, 1, 'Trop d’essais. Réessayez dans une heure.');
    const deja = await x.db.un('branchements', { compagnie_id: c.id, genre: 'textos' });
    let secret = {}, n = { numero: x.enTelephone(corps.numero), appels: true };
    if (['twilio', 'justcall'].includes(par)) {
      secret = clesDe(x, corps);
      n = (await numeros(x, par, secret)).find((y) => y.id === String(corps.id) && y.texto && !y.bloque);
      x.exiger(n, 'Choisissez un numéro de la liste.');
      x.exiger(n.numero !== vers, 'Le téléphone qui sonne doit être différent du numéro branché.');
    } else {
      x.exiger(n.numero || par === 'autre', 'Inscrivez votre numéro On/Off, 10 chiffres.');
      const u = x.ligne(corps.envoi, 500);
      x.exiger(!u || crochetValide(u), 'L’adresse d’envoi doit venir de Zapier (hooks.zapier.com) ou de Make (hook….make.com).');
      if (u) secret = { envoi: u };
    }
    const cle = n.numero ? e164(n.numero) : `ligne:${c.id}`;
    x.exiger(!(await x.db.tous('branchements', { genre: 'textos', cle })).some((b) => b.compagnie_id !== c.id), 'Ce numéro est déjà branché à une autre entreprise.', 409);
    await debrancher(x, deja);
    const adresse = await adresseSecrete(x, c), appels = par === 'twilio' ? Boolean(vers) && n.appels : true;
    try {
      if (par === 'twilio') await t.twilio('POST', `IncomingPhoneNumbers/${n.id}.json`, { SmsUrl: `${adresse}&quoi=texto`, SmsMethod: 'POST', ...(appels ? { VoiceUrl: `${adresse}&quoi=appel`, VoiceMethod: 'POST' } : {}) }, secret);
      if (par === 'justcall') { secret.adresse = adresse; for (const type of ['call.missed', 'sms.received']) await t.justcall('POST', 'webhooks', { type, webhook_url: adresse }, secret); }
    } catch (err) {
      console.error(par, err.message);
      if (deja) await x.db.maj('branchements', deja.id, { actif: false });
      x.exiger(false, `${FOURNISSEURS[par]} a refusé le branchement. ${par === 'justcall' ? 'Il faut leur forfait Team ou plus élevé, et un accès administrateur.' : 'Vérifiez votre compte, puis recommencez.'}`, 502);
    }
    await garderBranchement(x, c.id, 'textos', { cle, actif: true, donnees: { par, numero: n.numero, id: n.id || '', vers: par === 'twilio' ? vers : '', appels, envoi: Boolean(secret.envoi), secret: Object.keys(secret).length ? await x.deps.coffre.fermer(JSON.stringify(secret)) : '', ...(par === 'twilio' ? { avant: { SmsUrl: n.avant.SmsUrl, ...(appels ? { VoiceUrl: n.avant.VoiceUrl } : {}) } } : {}) } });
    // L'adresse n'est montrée que si la personne doit la coller elle-même
    return x.bien({ numero: n.numero, appels, ...(['onoff', 'autre'].includes(par) ? { url: adresse } : {}) });
  },
  ligne_retirer: async (x, corps) => {
    const { c } = await patron(x, corps.compagnie), b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'textos' });
    if (!b) return x.bien();
    if (lignesOffertes(x)) await debrancher(x, b);
    await x.db.maj('branchements', b.id, { cle: `attente:${c.id}`, actif: false, donnees: {} });
    await x.db.retirer('branchements', { compagnie_id: c.id, genre: 'ligne' });
    return x.bien();
  }
};

// ---------- Recevoir ----------
const xml = (corps = '') => ({ statut: 200, type: 'text/xml; charset=utf-8', texte: `<?xml version="1.0" encoding="UTF-8"?><Response>${corps}</Response>` });
const rep = (statut, texte = '') => ({ statut, type: 'text/plain; charset=utf-8', texte });
const ARRET = /^\s*(arr[eêÊ]t(er)?|stop|stopall|unsubscribe|cancel|end|quit|revoke|optout|d[eé]sabonner)\s*[.!]?\s*$/i, REPRISE = /^\s*(start|unstop|reprendre)\s*[.!]?\s*$/i;

// Rend la réponse à donner à la personne, ou rien
async function texteRecu(x, c, { de, texte, images, nom }) {
  const { db } = x, tel = x.enTelephone(de), mots = x.texte(texte, 1600);
  if (!tel) return '';
  const refus = await db.un('textos_refus', { compagnie_id: c.id, telephone: tel });
  if (ARRET.test(mots)) {
    if (!refus) await db.inserer('textos_refus', { compagnie_id: c.id, telephone: tel });
    await x.essayer(async () => cocherStop(x, (await db.tous('leads', { compagnie_id: c.id })).filter((y) => String(y.telephone || '').replace(/\D/g, '').slice(-10) === tel.replace(/\D/g, '').slice(-10)), nom || tel));
    // « STOP » reçoit déjà la réponse du fournisseur ; « ARRET », la nôtre
    return /^\s*(arr|d)/i.test(mots) ? `${c.nom} : vous ne recevrez plus de textos. Répondez REPRENDRE pour changer d’avis.` : '';
  }
  if (refus && REPRISE.test(mots)) { await db.retirer('textos_refus', { compagnie_id: c.id, telephone: tel }); return `${c.nom} : c’est noté, vous recevrez de nouveau nos textos.`; }
  if ((!mots && !images) || !(await x.place(`recu:${c.id}`, 500, 24))) return '';
  await inscrireTexto(x, c, { tel, sens: 'recu', texte: mots || '(Image reçue par texto)', nom });
  const visite = await x.essayer(() => reponseVisite(x, c, tel, mots));
  if (visite) { await inscrireTexto(x, c, { tel, sens: 'envoye', texte: visite }); return visite; }
  await rattacherTextos(x, c, tel, await x.creerLead(c, { nom: x.ligne(nom, 120) || tel, tel, source: 'Texto', creation: 'Client ajouté par un texto reçu', garderFiche: true, ajout: { type: 'texto', recu: true, texte: [mots, images && '(Une image était jointe : elle est visible dans votre application de téléphone.)'].filter(Boolean).join('\n') }, objet: 'Texto de {nom}', intro: '{nom} vous a écrit par texto.' }));
  if (!URGENT.test(mots)) await x.essayer(() => proposerVisite(x, c, tel));
  return '';
}
// Si le traitement échoue, le fournisseur qui renvoie l'avis ne doit pas être ignoré comme un doublon
async function libererSiEchec(x, cle, travail) {
  try { return await travail(); } catch (err) { if (cle) await x.db.retirer('essais', { cle }); throw err; }
}
// Une fiche et un texto au plus par personne, par 12 heures
async function appelManque(x, c, { de, nom, note }) {
  const tel = x.enTelephone(de);
  const cle = tel && `manque:${(await x.sha256(`${c.id} ${tel}`)).slice(0, 32)}`;
  if (!cle || !(await x.place(cle, 1, 12))) return '';
  return libererSiEchec(x, cle, async () => {
  await inscrireTexto(x, c, { tel, sens: 'recu', texte: 'Appel manqué', nom });
  // Un renvoi après une panne ne doit pas envoyer un deuxième texto
  const texto = (await x.place(`texto-${cle}`, 1, 12)) ? await textoAuto(x, c, 'manque', tel, nom) : '';
  await rattacherTextos(x, c, tel, await x.creerLead(c, { nom: x.ligne(nom, 120) || tel, tel, source: 'Appel manqué', creation: 'Client ajouté par un appel manqué', garderFiche: true, ajout: { type: 'note', texte: `${note || 'Appel manqué.'}${texto ? `\nTexto envoyé : ${texto}` : ''}` }, objet: 'Appel manqué : {nom}', intro: '{nom} a appelé et personne n’a répondu.' }));
  await x.essayer(() => proposerVisite(x, c, tel));
  return texto;
  });
}
async function twilioRecu(x, req, c, b) {
  const s = await ouvrir(x, b), p = Object.fromEntries(new URLSearchParams(req.brut)), quoi = String(req.query.get('quoi') || ''), base = `${x.deps.adresse}?canal=ligne&cle=${req.query.get('cle')}`, suite = Object.keys(p).sort().map((k) => k + p[k]).join('');
  if (!s.jeton || !pareil(req.entetes('x-twilio-signature'), await signer(s.jeton, `${base}&quoi=${quoi}${suite}`, 'SHA-1', 'base64'))) return rep(403, 'signature');
  if (quoi === 'texto') { const r = await texteRecu(x, c, { de: p.From, texte: p.Body, images: nombre(p.NumMedia) > 0 }); return xml(r ? `<Message>${e(r)}</Message>` : ''); }
  // 18 secondes : assez pour répondre, trop court pour la plupart des boîtes vocales
  if (quoi === 'appel') return b.donnees.vers ? xml(`<Dial timeout="18" answerOnBridge="true" action="${e(`${base}&quoi=appel_fin`)}"><Number>${e164(b.donnees.vers)}</Number></Dial>`) : xml('<Say language="fr-CA">Ce numéro n’est pas en service.</Say>');
  if (quoi !== 'appel_fin' || ['completed', 'answered'].includes(p.DialCallStatus)) return xml();
  const texto = await appelManque(x, c, { de: p.From });
  return xml(`<Say language="fr-CA">Nous ne pouvons pas répondre en ce moment.${texto ? ' Un texto vient de vous être envoyé : vous pouvez y répondre.' : ' Nous vous rappelons dès que possible.'} Merci.</Say>`);
}
// Traduit l'avis de chaque application en { quoi, id, de, chez, nom, texte }
const LIRE = {
  justcall: (v) => { const d = v.data || {}, quoi = { 'call.missed': 'appel', 'sms.received': 'texto' }[v.type]; return quoi && v.data ? { quoi, id: d.id || d.call_sid || v.request_id, de: d.contact_number, chez: d.justcall_number, nom: d.contact_name, texte: d.sms_info?.body } : null; },
  onoff: (v) => (v.eventName === 'SMS' ? v.smsDirection === 'RECEIVED' && { quoi: 'texto', id: v.id, de: v.externalNumber, chez: v.onoffUserNumber, nom: v.externalName, texte: v.body } : v.eventName === 'CDR' && v.callDirection === 'INBOUND' && ['MISSED_CALL', 'VMS'].includes(v.callStatus) && { quoi: 'appel', id: v.id, de: v.externalNumber, chez: v.onoffUserNumber, nom: v.externalName, note: v.callStatus === 'VMS' ? 'Appel manqué : la personne a laissé un message vocal.' : '' }) || null,
  autre: (v) => { const texte = v.texte ?? v.text ?? v.message ?? v.body, de = v.telephone ?? v.phone ?? v.numero ?? v.from; return de ? { quoi: texte ? 'texto' : 'appel', id: v.id, de, nom: v.nom ?? v.name, texte } : null; }
};
export async function ligneRecue(x, req) {
  const cle = String(req.query.get('cle') || ''), l = lignesOffertes(x) && /^[0-9a-f]{48}$/.test(cle) && (await x.db.un('branchements', { genre: 'ligne', cle: await x.sha256(cle), actif: true })), c = l && (await x.db.un('compagnies', { id: l.compagnie_id }));
  if (!c || c.actif === false) return rep(404, 'adresse inconnue');
  const b = await x.db.un('branchements', { compagnie_id: c.id, genre: 'textos', actif: true });
  if (b?.donnees.par === 'twilio') return twilioRecu(x, req, c, b);
  let v; try { v = JSON.parse(req.brut); } catch { v = Object.fromEntries(new URLSearchParams(req.brut)); }
  // JustCall vérifie l'adresse pendant le branchement, avant que la ligne soit inscrite
  if (!b || !v || typeof v !== 'object') return rep(200, 'ok');
  if (b.donnees.par === 'justcall' && v.data) {
    const s = await ouvrir(x, b), attendu = await signer(s.jeton, `${s.jeton}|${encodeURIComponent(s.adresse)}|${v.type}|${req.entetes('x-justcall-request-timestamp')}`);
    if (!pareil(req.entetes('x-justcall-signature'), attendu)) return rep(403, 'signature');
  }
  const a = LIRE[b.donnees.par](v), chez = x.enTelephone(a?.chez);
  // Un compte peut avoir plusieurs lignes : seule celle qui est branchée compte
  if (!a || (b.donnees.numero && chez && chez !== x.enTelephone(b.donnees.numero))) return rep(200, 'ok');
  // Ces applications renvoient parfois deux fois le même avis
  const cleAvis = a.id && `avis:${(await x.sha256(`${c.id} ${a.quoi} ${a.id}`)).slice(0, 40)}`;
  if (cleAvis && !(await x.place(cleAvis, 1, 72))) return rep(200, 'ok');
  await libererSiEchec(x, cleAvis, async () => {
    if (a.quoi === 'appel') await appelManque(x, c, a);
    else { const r = await texteRecu(x, c, a); if (r && envoie(b)) await x.essayer(() => expedier(x, c, b, a.de, r)); }
  });
  return rep(200, 'ok');
}
