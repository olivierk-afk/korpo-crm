import { documentHtml, STYLE_DOC } from './doc/texte.js';
import { baseSupabase } from './base.js';

// La page d'essai (tests/essai.html) fournit une fausse base : rien n'est envoyé.
const base = (window.parent !== window && window.parent.CRM_ESSAI) || baseSupabase();
const $ = (id) => document.getElementById(id);
const sur = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cent = (x) => Math.round(x * 100) / 100;
const argent = (x) => x.toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $';
const nombre = (v) => Math.max(0, Number(v) || 0);
const image = (u) => (/^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/.test(u || '') ? u : '');
const couleur = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);
const dansJours = (j) => new Date(Date.now() + j * 864e5).toISOString().slice(0, 10);
const STATUTS = { brouillon: 'Brouillon', envoyee: 'Envoyée', ouverte: 'Ouverte', lue: 'Lue', acceptee: 'Acceptée', annulee: 'Annulée' };

let compagnie, articles = [], liste = [], s = null, cochees = new Set(), modifie = false;

let minuterie;
function dire(texte) {
  $('message').textContent = texte;
  $('message').hidden = false;
  clearTimeout(minuterie);
  minuterie = setTimeout(() => { $('message').hidden = true; }, 5000);
}
const essayer = async (quoi) => { try { await quoi(); } catch (e) { console.error(e); dire('Impossible pour le moment. Vérifiez votre connexion et réessayez.'); } };

const incluses = () => s.lignes.filter((l) => !l.optionnel || cochees.has(l));
const avecTaxes = (x) => cent(x + cent(x * 0.05) + cent(x * 0.09975));
function totaux() {
  const sous = cent(incluses().reduce((t, l) => t + l.quantite * l.prix, 0));
  const rabais = Math.min(sous, nombre(s.rabais)), net = cent(sous - rabais);
  const tps = cent(net * 0.05), tvq = cent(net * 0.09975), total = cent(net + tps + tvq);
  return { sous, rabais, tps, tvq, total, depot: cent(total * Math.min(100, nombre(s.depot_pct)) / 100) };
}

function voir(vue) {
  if (vue !== 'liste' && !s) { dire('Ouvrez ou créez d’abord une soumission.'); return; }
  for (const id of ['liste', 'editeur', 'apercu']) $(id).hidden = id !== vue;
  document.querySelectorAll('[data-vue]').forEach((b) => b.classList.toggle('ici', b.dataset.vue === vue));
  $('titre').textContent = vue === 'liste' ? 'Soumissions' : `Soumission n° ${s.numero}`;
  if (vue === 'apercu') dessinerDocument();
}

function dessinerListe() {
  $('soumissions').innerHTML = liste.map((x) => `<div class="rangee"><div><b>N° ${x.numero} · ${sur(x.client.nom || 'Sans nom')}</b><small>${STATUTS[x.statut] || sur(x.statut)}</small></div><button type="button" data-ouvrir="${sur(x.id)}">${x.statut === 'brouillon' ? 'Modifier' : 'Voir'}</button></div>`).join('') || '<p>Aucune soumission pour le moment.</p>';
}

const CHAMPS = { nom: 'nom', courriel: 'courriel', adresse: 'adresse', telephone: 'telephone' };
const CONDITIONS = { rabais: 'rabais', depot: 'depot_pct', valide: 'valide_jusqua', debut: 'debut_prevu', note: 'note' };
function ouvrir(soumission) {
  s = structuredClone(soumission);
  cochees = new Set(); modifie = false;
  for (const [id, k] of Object.entries(CHAMPS)) $(id).value = s.client[k] || '';
  for (const [id, k] of Object.entries(CONDITIONS)) $(id).value = s[k] ?? '';
  const fige = s.statut !== 'brouillon';
  $('enregistrer').hidden = fige;
  document.querySelectorAll('#editeur input:not(#chercher), #editeur textarea, #vierge').forEach((el) => { el.disabled = fige; });
  dessinerLignes(); dessinerArticles();
  voir(fige ? 'apercu' : 'editeur');
}
const nouvelle = () => ouvrir({ compagnie_id: compagnie.id, numero: Math.max(1000, ...liste.map((x) => x.numero)) + 1, client: {}, lignes: [], rabais: 0, depot_pct: 15, valide_jusqua: dansJours(30), debut_prevu: null, note: '', statut: 'brouillon' });

function dessinerLignes() {
  const fige = s.statut !== 'brouillon' ? ' disabled' : '';
  $('lignes').innerHTML = s.lignes.map((l, k) => `<div class="ligne" data-k="${k}">
    <input aria-label="Nom de l’article" data-c="nom" value="${sur(l.nom)}"${fige}><input aria-label="Quantité" data-c="quantite" type="number" min="0" step="any" value="${l.quantite}"${fige}><input aria-label="Prix unitaire" data-c="prix" type="number" min="0" step="any" value="${l.prix}"${fige}><b></b><button type="button" class="x" aria-label="Retirer la ligne"${fige}>✕</button>
    <textarea aria-label="Description" data-c="description" rows="3" placeholder="Description visible par le client"${fige}>${sur(l.description)}</textarea>
    <button type="button" class="garde"${fige}>☆ Enregistrer cet article</button>
    <div class="choix-ligne"><label><input type="checkbox" data-c="optionnel"${l.optionnel ? ' checked' : ''}${fige}> Optionnel : le client coche s’il le veut</label></div></div>`).join('');
  calculer();
}
function calculer() {
  [...$('lignes').children].forEach((el, k) => { el.querySelector('b').textContent = argent(cent(s.lignes[k].quantite * s.lignes[k].prix)); });
  const t = totaux();
  const rang = (a, b, c = '') => `<div class="rang ${c}"><span>${a}</span><b>${b}</b></div>`;
  $('totaux').innerHTML = (s.lignes.some((l) => l.optionnel) ? '<p style="font-size:13px;color:var(--doux)">Sans les options non cochées</p>' : '')
    + rang('Sous-total', argent(t.sous)) + (t.rabais ? rang('Rabais', '− ' + argent(t.rabais)) : '') + rang('TPS (5 %)', argent(t.tps)) + rang('TVQ (9,975 %)', argent(t.tvq)) + rang('Total', argent(t.total), 'gros') + rang('Dépôt à la signature', argent(t.depot));
}

function dessinerArticles() {
  const q = $('chercher').value.trim().toLowerCase();
  $('articles').innerHTML = articles.filter((a) => !q || `${a.nom} ${a.description}`.toLowerCase().includes(q))
    .map((a) => `<div class="article" data-id="${sur(a.id)}"><div><b>${sur(a.nom)}</b><small>${sur(a.description)}</small><em>${argent(Number(a.prix))}</em></div><button type="button" class="plus" aria-label="Ajouter à la soumission">+</button><button type="button" class="x" aria-label="Supprimer l’article enregistré">✕</button></div>`).join('')
    || '<p style="padding:10px 0">Aucun article. Remplissez une ligne, puis « Enregistrer cet article ».</p>';
}

const dateLongue = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' }) : 'à convenir');
function dessinerDocument() {
  const t = totaux(), c = compagnie, dans = incluses(), options = s.lignes.filter((l) => l.optionnel);
  const prix = dans.map((l) => ({ desc: l.nom, qte: l.quantite, prix: l.prix }));
  if (t.rabais) prix.push({ desc: 'Rabais', qte: 1, prix: -t.rabais });
  $('document').innerHTML = documentHtml({ blocs: [
    { type: 'couverture', titre: 'Votre projet,', accent: 'clair et chiffré.', sousTitre: `Soumission n° ${s.numero}`, pour: `Préparé pour : ${s.client.nom || ''}`,
      contact: [c.adresse, [c.telephone, c.site].filter(Boolean).join(' · '), c.rbq && `RBQ ${c.rbq}`].filter(Boolean).join('\n') },
    ...(options.length ? [{ type: 'choix', titre: 'Ajoutez', accent: 'des options.', plusieurs: true, options: options.map((l) => ({ nom: l.nom, desc: l.description, prix: '+ ' + argent(avecTaxes(cent(l.quantite * l.prix))) })) }] : []),
    { type: 'prix', titre: 'Vos', accent: 'travaux.', taxes: true, lignes: prix, note: s.note },
    { type: 'infos', titre: 'Conditions', accent: 'à retenir.', texte: `## Validité\nJusqu’au ${dateLongue(s.valide_jusqua)}.\n## Paiement\nDépôt de ${nombre(s.depot_pct)} % à la signature, solde à la fin des travaux.\n## Début des travaux\n${dateLongue(s.debut_prevu)}${s.client.adresse ? `, au ${s.client.adresse}` : ''}.` },
  ] });
  // La couverture reprise de l'entente porte la marque Korpo : ici, celle de l'entreprise.
  document.querySelector('#document .d-marque').innerHTML = marque();
  if (image(c.photo)) document.querySelector('#document .d-couv > div:last-child').insertAdjacentHTML('afterbegin', `<div class="d-image"><img src="${sur(c.photo)}" alt=""></div>`);
  document.querySelectorAll('#document .d-prix > div').forEach((carte, k) => { if (dans[k]?.description) carte.querySelector('b').insertAdjacentHTML('afterend', `<p>${sur(dans[k].description)}</p>`); });
  const pied = document.querySelector('#document .d-totaux');
  if (pied && t.depot) pied.insertAdjacentHTML('beforeend', `<div class="d-depot"><span>Dépôt à la signature</span><span>${argent(t.depot)}</span></div>`);
  document.querySelectorAll('#document .d-choix input').forEach((case_) => {
    const l = options[case_.value];
    case_.checked = cochees.has(l);
    case_.addEventListener('change', () => { case_.checked ? cochees.add(l) : cochees.delete(l); const haut = scrollY; calculer(); dessinerDocument(); scrollTo(0, haut); });
  });
}
const marque = () => (image(compagnie.logo) ? `<img src="${sur(compagnie.logo)}" alt="${sur(compagnie.nom)}">` : `<b>${sur(compagnie.nom)}</b>`);

function habiller() {
  const fonce = couleur(compagnie.couleur, '#242426'), accent = couleur(compagnie.accent, '#ffd65a');
  const peindre = (t) => t.replace(/#ffd65a|#ffe07a|#f7c733/gi, accent).replace(/#242426|#343437/gi, fonce);
  document.head.insertAdjacentHTML('beforeend', `<style>${peindre(STYLE_DOC)}.doc .d-prix{grid-template-columns:1fr}.doc .d-prix>div{text-align:left;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 16px}.doc .d-prix>div>*{grid-column:1}.doc .d-prix b{min-height:0}.doc .d-prix p{margin:0;font-size:.82rem}.doc .d-prix span{grid-column:2;grid-row:1;justify-self:end;align-self:start;margin:0}.doc .d-soleil{background:${fonce};color:#fff}.doc .d-soleil .d-grand em{background:none;color:${accent}}.doc .d-soleil .d-pastille{background:${accent};color:#fff}.doc .d-soleil .d-trait{background:${accent}}.doc .d-marque img{width:150px;height:auto}
  :root{--or:${accent}}.barre{background:${fonce};border-color:${fonce};color:#fff}.barre img{height:34px;display:block}.onglets button.ici,.suivi span.ok{background:${fonce};color:#fff}</style>`);
  $('b-nom').innerHTML = marque();
}

async function demarrer() {
  const session = await base.session();
  $('connexion').hidden = !!session;
  if (!session) return;
  compagnie = await base.compagnie();
  if (!compagnie) { await base.deconnecter(); $('connexion').hidden = false; dire('Ce compte n’est relié à aucune entreprise.'); return; }
  habiller();
  [articles, liste] = await Promise.all([base.articles(compagnie.id), base.soumissions(compagnie.id)]);
  $('app').hidden = false;
  dessinerListe(); voir('liste');
}

$('connexion').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await base.connecter($('c-courriel').value.trim(), $('c-mdp').value); } catch (_e) { dire('Courriel ou mot de passe incorrect.'); return; }
  $('c-mdp').value = '';
  await essayer(demarrer);
});
$('sortir').addEventListener('click', async () => { await base.deconnecter(); location.reload(); });
const quitter = () => !modifie || confirm('Quitter sans enregistrer les changements ?');
$('nouvelle').addEventListener('click', () => { if (quitter()) nouvelle(); });
$('soumissions').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ouvrir]');
  if (!b || !quitter()) return;
  ouvrir(liste.find((x) => String(x.id) === b.dataset.ouvrir));
});
document.querySelectorAll('#onglets [data-vue]').forEach((b) => b.addEventListener('click', () => voir(b.dataset.vue)));
$('voir').addEventListener('click', () => voir('apercu'));
$('imprimer').addEventListener('click', () => print());
addEventListener('beforeunload', (e) => { if (modifie) e.preventDefault(); });

for (const [id, k] of Object.entries(CHAMPS)) $(id).addEventListener('input', () => { s.client[k] = $(id).value; modifie = true; });
for (const [id, k] of Object.entries(CONDITIONS)) $(id).addEventListener('input', () => {
  s[k] = id === 'rabais' || id === 'depot' ? nombre($(id).value) : id === 'note' ? $(id).value : $(id).value || null;
  modifie = true; calculer();
});
$('vierge').addEventListener('click', () => { s.lignes.push({ nom: '', description: '', quantite: 1, prix: 0, optionnel: false }); modifie = true; dessinerLignes(); });
$('lignes').addEventListener('input', (e) => {
  const l = s.lignes[e.target.closest('.ligne').dataset.k], c = e.target.dataset.c;
  l[c] = c === 'optionnel' ? e.target.checked : c === 'quantite' || c === 'prix' ? nombre(e.target.value) : e.target.value;
  modifie = true; calculer();
});
$('lignes').addEventListener('click', (e) => {
  const el = e.target.closest('.ligne');
  if (!el) return;
  if (e.target.closest('.x')) { s.lignes.splice(el.dataset.k, 1); modifie = true; dessinerLignes(); return; }
  const bouton = e.target.closest('.garde');
  if (!bouton) return;
  const l = s.lignes[el.dataset.k];
  if (!l.nom.trim()) { dire('Donnez d’abord un nom à l’article.'); return; }
  essayer(async () => {
    await base.enregistrerArticle({ compagnie_id: compagnie.id, nom: l.nom.trim(), description: l.description, quantite: l.quantite, prix: l.prix });
    articles = await base.articles(compagnie.id);
    dessinerArticles(); bouton.textContent = '★ Enregistré';
  });
});
$('chercher').addEventListener('input', dessinerArticles);
$('articles').addEventListener('click', (e) => {
  const bouton = e.target.closest('button');
  if (!bouton || s.statut !== 'brouillon') return;
  const a = articles.find((x) => String(x.id) === bouton.closest('.article').dataset.id);
  if (bouton.classList.contains('plus')) {
    s.lignes.push({ nom: a.nom, description: a.description, quantite: Number(a.quantite), prix: Number(a.prix), optionnel: false });
    modifie = true; dessinerLignes(); dire(`Ajouté : ${a.nom}`);
  } else if (confirm(`Supprimer « ${a.nom} » de vos articles ?`)) {
    essayer(async () => { await base.supprimerArticle(a.id); articles = await base.articles(compagnie.id); dessinerArticles(); });
  }
});
$('enregistrer').addEventListener('click', async () => {
  if (!String(s.client.nom || '').trim()) { dire('Inscrivez le nom du client.'); return; }
  $('enregistrer').disabled = true;
  await essayer(async () => {
    s = structuredClone(await base.enregistrerSoumission(s));
    s.rabais = Number(s.rabais); s.depot_pct = Number(s.depot_pct);
    liste = await base.soumissions(compagnie.id);
    cochees = new Set(); modifie = false;
    dessinerListe(); dessinerLignes(); dire('Brouillon enregistré.');
  });
  $('enregistrer').disabled = false;
});

essayer(demarrer);
