// Importer une liste de clients : Excel (.xlsx), CSV ou copier-coller.
// Le fichier est lu sur l'appareil ; seuls les clients choisis partent vers la base.
import { e, dire, essayer, enTete, fenetre } from './outils.js';
import { S, relire } from './donnees.js';
import { ouvrable, ymd } from './calcul.js';

const MAX_LIGNES = 5000, MAX_OCTETS = 15e6, LOT = 200, PAR_JOUR = 10;
let outils = {};
export const demarrer = (o) => { outils = o; };

// ---------- Lire le fichier ----------
export function lireTexte(texte) {
  const t = texte.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), debut = t.slice(0, 5000).replace(/"[^"]*"/g, '');
  const sep = ['\t', ';', ','].map((s) => [s, debut.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const lignes = [];
  let ligne = [], c = '', cite = false;
  for (let i = 0; i < t.length; i += 1) {
    const x = t[i];
    if (cite) { if (x === '"' && t[i + 1] === '"') { c += '"'; i += 1; } else if (x === '"') cite = false; else c += x; }
    else if (x === '"' && !c) cite = true;
    else if (x === sep) { ligne.push(c); c = ''; }
    else if (x === '\n') { lignes.push([...ligne, c]); ligne = []; c = ''; }
    else c += x;
  }
  if (c || ligne.length) lignes.push([...ligne, c]);
  return lignes;
}
function decoder(octets) {
  if (octets[0] === 0xFF && octets[1] === 0xFE) return new TextDecoder('utf-16le').decode(octets);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(octets); } catch { return new TextDecoder('windows-1252').decode(octets); } // l'Excel français enregistre souvent ainsi
}
// Un .xlsx est une archive ZIP de fichiers XML : on n'ouvre que les textes et la première feuille
async function lireXlsx(octets) {
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength), entrees = new Map();
  let fin = octets.length - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin -= 1;
  if (fin < 0) throw new Error('Archive illisible');
  for (let i = 0, p = v.getUint32(fin + 16, true); i < v.getUint16(fin + 10, true); i += 1) {
    const n = v.getUint16(p + 28, true);
    entrees.set(new TextDecoder().decode(octets.subarray(p + 46, p + 46 + n)), { genre: v.getUint16(p + 10, true), taille: v.getUint32(p + 20, true), pleine: v.getUint32(p + 24, true), ou: v.getUint32(p + 42, true) });
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  // La taille annoncée par l'archive peut mentir : on compte en décompressant
  const gonfler = async (brut) => {
    const morceaux = []; let n = 0;
    for (const lecteur = new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(); ;) {
      const { done, value } = await lecteur.read();
      if (done) return new Blob(morceaux).text();
      if ((n += value.length) > 80e6) throw new Error('Fichier trop gros');
      morceaux.push(value);
    }
  };
  const ouvrir = async (nom) => {
    const x = entrees.get(nom);
    if (!x) return null;
    if (x.pleine > 80e6) throw new Error('Fichier trop gros');
    const de = x.ou + 30 + v.getUint16(x.ou + 26, true) + v.getUint16(x.ou + 28, true), brut = octets.slice(de, de + x.taille);
    const texte = x.genre ? await gonfler(brut) : new TextDecoder().decode(brut);
    return new DOMParser().parseFromString(texte, 'application/xml');
  };
  const tous = (d, nom) => (d ? [...d.getElementsByTagNameNS('*', nom)] : []);
  // La première feuille visible, dans l'ordre des onglets
  const feuille = tous(await ouvrir('xl/workbook.xml'), 'sheet').find((s) => !/hidden/i.test(s.getAttribute('state') || '')), lien = [...(feuille?.attributes || [])].find((a) => a.localName === 'id')?.value;
  const cible = tous(await ouvrir('xl/_rels/workbook.xml.rels'), 'Relationship').find((r) => r.getAttribute('Id') === lien)?.getAttribute('Target');
  const nom = cible ? (cible.startsWith('/') ? cible.slice(1) : `xl/${cible}`) : [...entrees.keys()].filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort()[0];
  const textes = tous(await ouvrir('xl/sharedStrings.xml'), 'si').map((s) => tous(s, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join(''));
  return tous(await ouvrir(nom), 'row').slice(0, MAX_LIGNES + 50).map((r) => {
    const l = [];
    for (const c of r.children) {
      const col = (c.getAttribute('r') || '').replace(/\d/g, ''), i = col ? [...col].reduce((t, x) => t * 26 + x.charCodeAt(0) - 64, 0) - 1 : l.length, genre = c.getAttribute('t'), val = tous(c, 'v')[0]?.textContent ?? '';
      // Un téléphone tapé comme un nombre peut être écrit 4.505550101E9
      if (i < 200) l[i] = genre === 's' ? textes[Number(val)] ?? '' : genre === 'inlineStr' ? tous(c, 't').map((t) => t.textContent).join('') : genre === 'e' ? '' : /^\d[\d.]*E\+?\d+$/i.test(val) ? String(Number(val)) : val;
    }
    return Array.from(l, (x) => x ?? '');
  });
}
export async function lireFichier(fichier) {
  if (fichier.size > MAX_OCTETS) throw new Error('Ce fichier est trop gros. Gardez seulement la liste de vos clients.');
  const octets = new Uint8Array(await fichier.arrayBuffer());
  if (octets[0] === 0xD0 && octets[1] === 0xCF) throw new Error('C’est un ancien format d’Excel, ou un fichier protégé par un mot de passe. Dans Excel, choisissez « Enregistrer sous », puis « Classeur Excel (.xlsx) », sans mot de passe.');
  if (octets[0] === 0x50 && octets[1] === 0x4B) { try { return await lireXlsx(octets); } catch (x) { console.error(x); throw new Error('Ce fichier Excel ne se lit pas. Enregistrez-le de nouveau dans Excel, ou copiez vos lignes et collez-les ici.'); } }
  if (octets.subarray(0, 4000).includes(0) && octets[0] !== 0xFF) throw new Error('Ce genre de fichier ne se lit pas. Choisissez un fichier Excel (.xlsx) ou CSV.');
  return lireTexte(decoder(octets));
}

// ---------- Reconnaître les colonnes ----------
export const CHAMPS = [['nom', 'Nom'], ['prenom', 'Prénom'], ['entreprise', 'Entreprise'], ['telephone', 'Téléphone'], ['courriel', 'Courriel'], ['adresse', 'Adresse'], ['ville', 'Ville'], ['code', 'Code postal'], ['note', 'Note']];
const plat = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const chiffres = (t) => String(t ?? '').replace(/\D/g, ''), COURRIEL = /[^\s@<>"',;()]+@[^\s@<>"',;()]+\.[^\s@<>"',;()]{2,}/;
function champDe(titre) {
  const t = plat(titre), a = (...m) => m.some((x) => ` ${t} `.includes(` ${x} `));
  if (!t || t.length > 60 || a('type', 'label', 'etiquette', 'fax', 'telecopieur', 'site', 'web', 'date', 'solde', 'balance')) return '';
  if (a('courriel', 'courriels', 'email', 'e mail', 'mail')) return 'courriel';
  if (a('telephone', 'tel', 'phone', 'cell', 'cellulaire', 'mobile', 'portable')) return 'telephone';
  if (a('ville', 'city', 'municipalite')) return 'ville';
  if (a('code postal', 'postal code', 'zip')) return 'code';
  if (a('province', 'state', 'pays', 'country', 'region')) return '';
  if (a('adresse', 'address', 'rue', 'street')) return 'adresse';
  if (a('entreprise', 'compagnie', 'societe', 'company', 'business', 'organisation', 'organization', 'raison sociale')) return 'entreprise';
  if (a('prenom', 'first name', 'given name')) return 'prenom';
  if (a('note', 'notes', 'commentaire', 'commentaires', 'remarque', 'remarques', 'comments', 'memo')) return 'note';
  return a('nom', 'name', 'client', 'clients', 'customer', 'contact') && !a('numero', 'number', 'no', 'id', 'middle', 'nickname', 'depuis', 'since') ? 'nom' : '';
}
// Sans titres, le contenu parle : un @, dix chiffres, un numéro de porte
function deviner(lignes, nb) {
  const cols = Array(nb).fill(''), vus = lignes.slice(0, 60), part = (i, f) => { const l = vus.map((r) => String(r[i] ?? '').trim()).filter(Boolean); return l.length ? l.filter(f).length / l.length : 0; };
  for (let i = 0; i < nb; i += 1) cols[i] = part(i, (x) => COURRIEL.test(x)) > 0.5 ? 'courriel' : part(i, (x) => /^[+\d][\d\s().+-]*(?:(?:p|poste|ext)\D{0,3}\d+)?$/i.test(x) && [10, 11].includes(chiffres(x).slice(0, 11).length)) > 0.5 ? 'telephone' : part(i, (x) => /^\d+[a-z]?[\s,-]+\D{3}/i.test(x)) > 0.5 ? 'adresse' : '';
  const nom = cols.findIndex((c, i) => !c && part(i, (x) => /[a-zà-ÿ]{2}/i.test(x)) > 0.5);
  if (nom >= 0) cols[nom] = 'nom';
  return cols;
}
// { titres, cols, donnees } : les titres peuvent venir après un en-tête de rapport, comme dans les exportations comptables
export function reconnaitre(lignes) {
  const pleines = lignes.map((r) => r.map((c) => String(c ?? '').trim())).filter((r) => r.some(Boolean)), nb = Math.min(60, Math.max(0, ...pleines.slice(0, 200).map((r) => r.length)));
  const notes = pleines.slice(0, 12).map((r) => new Set(r.map(champDe).filter(Boolean)).size), mieux = notes.indexOf(Math.max(0, ...notes));
  const seul = notes[mieux] === 1 && mieux === 0 && !pleines[0].some((c) => COURRIEL.test(c) || chiffres(c).length >= 7) && pleines[0].filter(Boolean).every((c) => plat(c).split(' ').length < 4) && pleines[0].some((c) => ['nom', 'noms', 'client', 'clients', 'name', 'customer', 'telephone', 'courriel'].includes(plat(c)));
  if (!pleines.length || (notes[mieux] < 2 && !seul)) return { titres: null, cols: deviner(pleines, nb), donnees: pleines };
  const titres = Array.from({ length: nb }, (_, i) => pleines[mieux][i] || '');
  return { titres, cols: titres.map(champDe), donnees: pleines.slice(mieux + 1) };
}

// ---------- Des lignes aux clients ----------
export function beauTelephone(t) {
  const brut = String(t ?? '').trim(), n = chiffres(brut), d = n.length === 11 && n[0] === '1' ? n.slice(1) : n;
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6)}` : brut.slice(0, 40);
}
const cles = (x) => { const t = chiffres(x.telephone).replace(/^1(?=\d{10})/, '').slice(0, 10), c = String(x.courriel || '').toLowerCase(), l = [t.length === 10 && `t${t}`, c && `c${c}`].filter(Boolean); return l.length ? l : [`n${plat(x.entreprise)}|${plat(x.adresse)}`]; };
export function preparer({ cols, donnees }, connus = []) {
  const pris = new Set(connus.flatMap(cles)), bons = [], doubles = [];
  let vides = 0;
  for (const r of donnees) {
    const tous = (c) => cols.flatMap((x, i) => (x === c && String(r[i] ?? '').trim() ? [String(r[i]).replace(/\s+/g, ' ').trim()] : [])), un = (c) => tous(c)[0] || '';
    // « Prénom » et « Nom » séparés se rejoignent ; sinon le premier nom trouvé suffit
    const personne = un('prenom') ? [un('prenom'), un('nom') === un('prenom') ? '' : un('nom').startsWith(`${un('prenom')} `) ? un('nom').slice(un('prenom').length + 1) : un('nom')].filter(Boolean).join(' ') : un('nom');
    const courriel = (tous('courriel').join(' ').match(COURRIEL) || [''])[0].toLowerCase().slice(0, 160), telephone = beauTelephone(tous('telephone').find((t) => chiffres(t).length >= 7) || ''), societe = un('entreprise');
    const rue = un('adresse'), ville = un('ville'), code = un('code'), dedans = (x) => plat(rue).includes(plat(x)), adresse = [rue, [ville, code].filter((x) => x && !dedans(x)).join(' ')].filter(Boolean).join(', ').slice(0, 200);
    const entreprise = (societe || personne || courriel || telephone).slice(0, 160);
    if (!entreprise || (/^(total|grand total)\b/i.test(entreprise) && !telephone && !courriel)) { vides += 1; continue; }
    const x = { entreprise, contact: societe && personne !== societe ? personne.slice(0, 120) : '', telephone, courriel, adresse, note: tous('note').join('\n').slice(0, 1000) }, k = cles(x);
    if (k.some((c) => pris.has(c))) doubles.push(x); else { for (const c of k) pris.add(c); bons.push(x); }
  }
  return { bons, doubles, vides };
}
// Un ancien client n'est ni une vente du mois ni un rappel à faire ; les gens à rappeler sont étalés sur les jours ouvrables
export function enFiches(clients, genre, compagnie, par, auj = ymd()) {
  const le = new Date().toISOString(), appeler = genre === 'appeler', jours = [];
  return clients.map((x, i) => {
    const n = Math.floor(i / PAR_JOUR);
    if (appeler && !jours[n]) jours[n] = ouvrable(n ? jours[n - 1] : auj, 1);
    return { id: crypto.randomUUID(), compagnie_id: compagnie, entreprise: x.entreprise, contact: x.contact, telephone: x.telephone, courriel: x.courriel, adresse: x.adresse, etape: appeler ? 'nouveau' : 'service', etape_depuis: le, activite: appeler ? 'Appel' : '', relance_le: appeler ? jours[n] : null, responsable: appeler ? par : '',
      historique: [{ le, par, type: 'creation', importe: true, texte: 'Importé de votre liste', ...(appeler ? { etape: 'nouveau' } : {}) }, ...(x.note ? [{ le, par, type: 'note', texte: x.note }] : [])] };
  });
}

// ---------- La fenêtre, en trois temps ----------
const s = (n, un, des = `${un}s`) => `${n.toLocaleString('fr-CA')} ${n > 1 ? des : un}`;
export function importerClients() {
  const f = fenetre('', 'importer'), base = outils.base;
  let table = null, genre = 'anciens', occupe = false;
  f.addEventListener('cancel', (ev) => { if (occupe) ev.preventDefault(); });
  const choisir = (faute = '') => {
    f.innerHTML = `<form class="kx-pipe-fiche" autocomplete="off">${enTete('Importer mes clients')}<p>Prenez votre liste Excel ou CSV. QuickBooks, Google Contacts et la plupart des logiciels ont un bouton « Exporter ».</p>
      <label class="imp-fichier"><b>Choisir mon fichier</b><small>Excel (.xlsx) ou CSV</small><input type="file" accept=".xlsx,.csv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
      <label>Ou collez vos lignes copiées d’Excel<textarea name="colle" rows="4" placeholder="Nom, téléphone, courriel, adresse"></textarea></label><p class="mal" role="alert">${e(faute)}</p><button type="submit">Continuer</button></form>`;
    const prendre = async (lire) => {
      try {
        const lignes = await lire();
        if (lignes.length > MAX_LIGNES + 20) return choisir(`Cette liste dépasse ${MAX_LIGNES.toLocaleString('fr-CA')} lignes. Séparez-la en deux fichiers.`);
        table = reconnaitre(lignes);
        if (!table.donnees.length) return choisir('Aucune ligne trouvée. Vérifiez que vos clients sont dans la première feuille.');
        return verifier();
      } catch (x) { console.error(x); return choisir(x.message); }
    };
    f.querySelector('[type=file]').onchange = (ev) => ev.target.files[0] && prendre(() => lireFichier(ev.target.files[0]));
    f.querySelector('form').onsubmit = (ev) => { ev.preventDefault(); const t = ev.target.elements.colle.value; if (t.trim()) prendre(async () => lireTexte(t)); else choisir('Choisissez un fichier, ou collez vos lignes.'); };
  };
  const verifier = (ouvert = false) => {
    const { bons, doubles, vides } = preparer(table, S.leads), fiche = (x) => `<li><b>${e(x.entreprise)}</b><small>${e([x.contact, x.telephone, x.courriel, x.adresse].filter(Boolean).join(' · ') || 'Nom seulement')}</small></li>`;
    const exemple = (i) => table.donnees.map((r) => r[i]).find(Boolean) || '';
    f.innerHTML = `<form class="kx-pipe-fiche" autocomplete="off">${enTete(bons.length ? `${s(bons.length, 'client')} à ajouter` : 'Aucun nouveau client')}<p>${bons.length ? 'Vérifiez que tout est au bon endroit.' : 'Tous ces clients sont déjà dans le CRM, ou les colonnes n’ont pas été reconnues.'}</p>
      ${bons.length ? `<ul class="imp-liste">${bons.slice(0, 4).map(fiche).join('')}</ul>` : ''}
      <details class="plus-loin" data-cols${ouvert || !bons.length ? ' open' : ''}><summary>Corriger les colonnes</summary><div class="imp-cols">${table.cols.map((c, i) => (exemple(i) ? `<label><span>${e(table.titres?.[i] || `Colonne ${i + 1}`)}<small>${e(String(exemple(i)).slice(0, 40))}</small></span><select data-col="${i}"><option value="">Ne pas importer</option>${CHAMPS.map(([k, n]) => `<option value="${k}"${k === c ? ' selected' : ''}>${n}</option>`).join('')}</select></label>` : '')).join('')}</div></details>
      ${doubles.length ? `<details class="plus-loin"><summary>${s(doubles.length, 'ligne laissée', 'lignes laissées')} de côté : même téléphone ou même courriel</summary><ul class="imp-liste">${doubles.slice(0, 200).map(fiche).join('')}</ul></details>` : ''}${vides ? `<p>${s(vides, 'ligne sans nom ignorée', 'lignes sans nom ignorées')}.</p>` : ''}
      ${bons.length ? `<fieldset class="imp-genre"><legend>Ces personnes sont…</legend>${[['anciens', 'Mes anciens clients', 'Rangés à part. Ils ne comptent pas dans vos ventes et ne créent aucun rappel.'], ['appeler', 'Des gens à rappeler', `Placés dans « Nouveau », ${PAR_JOUR} appels par jour ouvrable à partir du prochain.`]].map(([k, n, d]) => `<label><input type="radio" name="genre" value="${k}"${k === genre ? ' checked' : ''}><span><b>${n}</b><small>${d}</small></span></label>`).join('')}</fieldset><button type="submit">Ajouter ${s(bons.length, 'client')}</button>` : ''}
      <button type="button" class="plus-tard" data-autre>Choisir un autre fichier</button></form>`;
    f.querySelector('[data-autre]').onclick = () => choisir();
    f.querySelectorAll('[data-col]').forEach((x) => { x.onchange = () => { table.cols[x.dataset.col] = x.value; verifier(true); }; });
    f.querySelectorAll('[name=genre]').forEach((x) => { x.onchange = () => { genre = x.value; }; });
    f.querySelector('form').onsubmit = (ev) => { ev.preventDefault(); ajouter(enFiches(bons, genre, S.compagnie.id, S.profil.nom)); };
  };
  // Mêmes numéros au deuxième essai : après une coupure, rien n'est ajouté deux fois
  const ajouter = async (fiches) => {
    if (occupe) return;
    occupe = true;
    const boutons = f.querySelectorAll('button, input, select'), bouton = f.querySelector('[type=submit]');
    boutons.forEach((x) => { x.disabled = true; });
    const fait = await essayer(async () => {
      for (let i = 0; i < fiches.length; i += LOT) { bouton.textContent = `${Math.min(i + LOT, fiches.length)} sur ${fiches.length}…`; await base.insererTous('leads', fiches.slice(i, i + LOT)); }
    }, 'L’ajout s’est arrêté. Vérifiez votre connexion, puis recommencez : rien ne sera en double.');
    occupe = false;
    if (!fait) { boutons.forEach((x) => { x.disabled = false; }); bouton.textContent = 'Recommencer'; f.querySelector('form').onsubmit = (ev) => { ev.preventDefault(); ajouter(fiches); }; return; }
    await relire('leads').catch(console.error);
    outils.rafraichir();
    fini(fiches);
  };
  const fini = (fiches) => {
    f.innerHTML = `<form class="kx-pipe-fiche">${enTete(`${s(fiches.length, 'client ajouté', 'clients ajoutés')}`)}<p>${fiches[0].etape === 'service' ? 'Ils sont dans « Anciens clients ». La recherche les trouve aussi.' : 'Ils sont dans « Nouveau », avec leur date d’appel.'}</p><button type="submit">Voir mes clients</button><button type="button" class="plus-tard retirer">Annuler cet import</button></form>`;
    f.querySelector('form').onsubmit = (ev) => { ev.preventDefault(); f.close(); outils.voirClients(fiches[0].etape === 'service'); };
    f.querySelector('.retirer').onclick = async (ev) => {
      if (occupe) return;
      occupe = true; ev.target.disabled = true;
      const fait = await essayer(async () => { for (let i = 0; i < fiches.length; i += 100) await base.retirerTous('leads', fiches.slice(i, i + 100).map((x) => x.id)); }, 'L’import n’a pas été annulé au complet. Réessayez.');
      occupe = false; ev.target.disabled = false;
      await relire('leads').catch(console.error);
      outils.rafraichir();
      if (fait) { f.close(); dire('Import annulé : ces clients sont retirés.'); }
    };
  };
  choisir();
}
