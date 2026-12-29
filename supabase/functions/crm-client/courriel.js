// Le courriel que reçoit un client : tableaux et styles en ligne, pour s'afficher pareil dans Gmail, Outlook et sur un téléphone.
import { encre } from '../../../calcul.js';
import { echapper as e } from '../../../doc/texte.js';

const POLICE = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const IMAGE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;
const logoPermis = (l) => /^https:\/\/[^\s"<>]+$/.test(l) || (l.length < 500000 && IMAGE.test(l));
const paragraphes = (t) => e(t).split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>')}</p>`).join('');
const table = (style, contenu, plus = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${style}"${plus}>${contenu}</table>`;

// fiche : { titre, etiquette, montant, sous, lignes: [[nom, valeur]] } ; repondre : les réponses arrivent à une personne
export function courrielHtml(v, message, lien, bouton, { fiche = null, repondre = false, personnel = true } = {}) {
  const sur = encre(v.couleur), nom = `font-size:20px;line-height:26px;font-weight:700;color:${sur}`, numero = String(v.telephone || '').replace(/[^\d+]/g, '');
  const site = /^https?:\/\/[^\s"<>]+$/i.test(v.site) ? v.site : /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(v.site) ? `https://${v.site}` : '';
  const discret = 'color:#5f5c55;text-decoration:underline';
  const pied = [numero.length >= 10 && `<a href="tel:${e(numero)}" style="${discret}">${e(v.telephone)}</a>`, v.adresse && e(v.adresse), site && `<a href="${e(site)}" style="${discret}">${e(site.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''))}</a>`, v.rbq && `RBQ ${e(v.rbq)}`].filter(Boolean).join(' &nbsp;·&nbsp; ');
  const carte = fiche && `<tr><td style="padding:4px 28px 0">${table('background:#f7f6f1;border:1px solid #e6e3d9;border-radius:16px', `<tr><td style="padding:20px 22px;${POLICE}">
      <div style="font-size:14px;line-height:20px;font-weight:700;color:#5f5c55">${e(fiche.titre)}</div>
      <div style="padding-top:10px;font-size:13px;line-height:18px;color:#5f5c55">${e(fiche.etiquette)}</div>
      <div style="font-size:32px;line-height:40px;font-weight:800;color:#242426">${e(fiche.montant)}</div>${fiche.sous ? `<div style="font-size:13px;line-height:18px;color:#5f5c55">${e(fiche.sous)}</div>` : ''}
      ${fiche.lignes.length ? table('margin-top:14px;border-top:1px solid #e6e3d9', fiche.lignes.map(([n, x], k) => `<tr><td valign="top" style="padding:${k ? 4 : 12}px 12px 4px 0;font-size:14px;line-height:20px;color:#5f5c55;${POLICE}">${e(n)}</td><td valign="top" align="right" style="padding:${k ? 4 : 12}px 0 4px;font-size:14px;line-height:20px;font-weight:700;color:#242426;${POLICE}">${e(x)}</td></tr>`).join('')) : ''}</td></tr>`)}</td></tr>`;
  const apercu = fiche ? `${fiche.titre} · ${fiche.etiquette} : ${fiche.montant}${fiche.lignes[0] ? ` · ${fiche.lignes[0].join(' ')}` : ''}` : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#f1f0ea">
  ${apercu ? `<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#f1f0ea">${e(apercu)}${'&nbsp;&zwnj;'.repeat(60)}</div>` : ''}
  ${table('background:#f1f0ea', `<tr><td align="center" style="padding:24px 12px">${table('max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden', `
    <tr><td style="background:${v.couleur};padding:22px 28px;${POLICE}">${logoPermis(v.logo) ? `<img src="${e(v.logo)}" alt="${e(v.nom)}" height="52" style="display:block;height:52px;width:auto;max-width:240px;border:0;${nom}">` : `<div style="${nom}">${e(v.nom)}</div>`}</td></tr>
    <tr><td height="4" style="height:4px;line-height:4px;font-size:0;background:${v.accent}">&nbsp;</td></tr>
    <tr><td style="padding:26px 28px 8px;font-size:16px;line-height:25px;color:#242426;${POLICE}">${paragraphes(message)}</td></tr>
    ${carte || ''}
    ${lien ? `<tr><td style="padding:20px 28px 0">${table('', `<tr><td align="center" bgcolor="${v.accent}" style="background:${v.accent};border-radius:14px"><a href="${e(lien)}" style="display:block;padding:16px 20px;font-size:17px;line-height:22px;font-weight:700;color:${encre(v.accent)};text-decoration:none;${POLICE}">${e(bouton)}</a></td></tr>`)}</td></tr>
${personnel ? `    <tr><td style="padding:12px 28px 0;font-size:13px;line-height:19px;color:#5f5c55;${POLICE}">Ce lien vous est personnel : ne le transférez qu’à une personne autorisée à décider avec vous.</td></tr>` : ''}` : ''}
    <tr><td height="26" style="height:26px;line-height:26px;font-size:0">&nbsp;</td></tr>
    <tr><td style="background:#faf9f5;border-top:1px solid #eceae2;padding:18px 28px;font-size:13px;line-height:20px;color:#5f5c55;${POLICE}">${repondre ? `<div style="padding-bottom:6px;color:#242426"><b>Une question ?</b> Répondez simplement à ce courriel${numero.length >= 10 ? ' ou appelez-nous' : ''}.</div>` : ''}<b>${e(v.nom)}</b>${pied ? `<br>${pied}` : ''}</td></tr>`)}</td></tr>`)}
</body></html>`;
}
// La version texte, pour les boîtes qui n'affichent pas les courriels mis en page
export const courrielTexte = (message, lien, bouton, fiche) => [message, fiche && [fiche.titre, `${fiche.etiquette} : ${fiche.montant}${fiche.sous ? ` (${fiche.sous})` : ''}`, ...fiche.lignes.map(([n, x]) => `${n} : ${x}`)].join('\n'), lien && `${bouton} : ${lien}`].filter(Boolean).join('\n\n');

// Gmail et Outlook bloquent une image écrite dans la page : elle part jointe, et la page y renvoie
export function joindreImages(html) {
  const images = [];
  const sortie = String(html).replace(/ src="(data:image\/[^"]+)"/g, (tout, src) => {
    const m = IMAGE.exec(src);
    if (!m) return '';
    let k = images.findIndex((x) => x.base64 === m[2]);
    if (k < 0) k = images.push({ cid: `image${images.length + 1}@crm`, type: m[1], nom: `logo.${m[1].split('/')[1]}`, base64: m[2] }) - 1;
    return ` src="cid:${images[k].cid}"`;
  });
  return { html: sortie, images };
}
