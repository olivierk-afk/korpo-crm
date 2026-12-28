// Pour le comptable : les factures au format d'importation de QuickBooks en ligne, et les listes de la période.
// Format : https://quickbooks.intuit.com/learn-support/en-ca/help-article/import-export-files/import-multiple-invoices/L7E9Xrd8l_CA_en_CA
import { ymd, midi, cent, somme, lignesNettes, totauxFacture, etatFacture, CATEGORIES, TYPES_FACTURE, ETATS_FACTURE, argentCents } from './calcul.js';
import { e, fenetre, enTete, choix, telecharger, csv, dire } from './outils.js';
import { S, chantierDe, nomChantier, dans } from './donnees.js';
import { qbBranche } from './quickbooks.js';

const PAR_FICHIER = 100, RANGEES = 1000; // les limites de QuickBooks
// QuickBooks lit des virgules et des points décimaux ; le reste s'ouvre dans Excel en français
const virgules = (lignes) => '\ufeff' + lignes.map((l) => l.map((x) => `"${String(x ?? '').replace(/^(?=[\t\r\n]|\s*[=+@]|\s*-(?!\d+(?:[.,]\d+)?$))/, '\'').replace(/([,\t])(?=\s*[=+@])/g, '$1\'').replace(/"/g, '""')}"`).join(',')).join('\r\n');
const jma = (jour) => (jour ? jour.split('-').reverse().join('/') : '');
const court = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);

export function lignesQuickBooks(f) {
  return lignesNettes(f).map((l) => [f.numero, court(f.client?.nom, 100) || 'Sans nom', jma(f.le), jma(f.echeance || f.le), TYPES_FACTURE[f.type] || 'Travaux', court(l.nom, 1000), cent(Number(l.montant)).toFixed(2), 'TPS/TVQ']);
}
export function enFichiers(factures) {
  const paquets = [];
  let nb = 0, rangees = 0;
  for (const f of factures) {
    const l = lignesQuickBooks(f);
    if (!paquets.length || nb === PAR_FICHIER || rangees + l.length > RANGEES - 1) { paquets.push([]); nb = rangees = 0; }
    paquets.at(-1).push(...l); nb += 1; rangees += l.length;
  }
  return paquets;
}
const ENTETE = ['Invoice number', 'Customer', 'Invoice date', 'Due date', 'Item', 'Item description', 'Item amount', 'Item tax code'];

export function fichiersDe(de, a) {
  const dedans = (j) => j >= de && j <= a, nom = (quoi) => `${quoi}-${de}-au-${a}.csv`;
  const factures = S.factures.filter((f) => !['brouillon', 'annulee'].includes(f.statut) && dedans(f.le)).sort((x, y) => x.numero - y.numero), facture = new Map(S.factures.map((f) => [f.id, f]));
  const paiements = S.paiements.filter((p) => dedans(p.le) && facture.has(p.facture_id)).sort((x, y) => x.le.localeCompare(y.le)), depenses = S.depenses.filter((d) => dedans(d.le)).sort((x, y) => x.le.localeCompare(y.le));
  const clients = [...new Map(factures.map((f) => [court(f.client?.nom, 100) || 'Sans nom', f.client || {}]))], paquets = enFichiers(factures.filter((f) => totauxFacture(f).net > 0));
  const t = factures.map((f) => totauxFacture(f)), etat = (f) => etatFacture(f, dans('paiements', 'facture_id', f.id));
  return {
    totaux: { ventes: cent(somme(t, 'net')), tps: cent(somme(t, 'tps')), tvq: cent(somme(t, 'tvq')), encaisse: cent(somme(paiements, 'montant')), depenses: cent(somme(depenses, 'montant')) },
    fichiers: [
      ...paquets.map((l, k) => ({ groupe: 'qb', titre: `Factures${paquets.length > 1 ? `, partie ${k + 1}` : ''}`, nb: new Set(l.map((x) => x[0])).size, nom: nom(`quickbooks-factures${paquets.length > 1 ? `-${k + 1}` : ''}`), contenu: () => virgules([ENTETE, ...l]) })),
      { groupe: 'qb', titre: 'Clients', nb: clients.length, nom: nom('quickbooks-clients'), contenu: () => virgules([['Name', 'Email', 'Phone', 'Street'], ...clients.map(([n, c]) => [n, c.courriel, c.telephone, court(c.adresse, 200)])]) },
      { groupe: 'liste', titre: 'Registre des factures', nb: factures.length, nom: nom('factures'), contenu: () => csv([['N°', 'Date', 'Échéance', 'Client', 'Chantier', 'Genre', 'Sous-total', 'Retenue', 'TPS', 'TVQ', 'Total', 'Payé', 'Solde', 'État'], ...factures.map((f) => { const x = etat(f); return [f.numero, f.le, f.echeance, f.client?.nom, chantierDe(f.chantier_id)?.numero, TYPES_FACTURE[f.type], x.sous, x.retenue, x.tps, x.tvq, x.total, x.paye, x.solde, ETATS_FACTURE[x.etat]]; })]) },
      { groupe: 'liste', titre: 'Paiements reçus', nb: paiements.length, nom: nom('paiements'), contenu: () => csv([['Date', 'N° de facture', 'Client', 'Montant', 'Moyen', 'Note'], ...paiements.map((p) => { const f = facture.get(p.facture_id); return [p.le, f.numero, f.client?.nom, Number(p.montant), p.moyen, p.note]; })]) },
      { groupe: 'liste', titre: 'Dépenses des chantiers', nb: depenses.length, nom: nom('depenses'), contenu: () => csv([['Date', 'Fournisseur', 'Catégorie', 'Chantier', 'N° du chantier', 'Montant', 'Note', 'Reçu'], ...depenses.map((d) => { const c = chantierDe(d.chantier_id); return [d.le, d.fournisseur, CATEGORIES.find(([k]) => k === d.categorie)?.[1], c ? nomChantier(c) : '', c?.numero, Number(d.montant), d.note, d.recu ? 'oui' : 'non']; })]) }
    ]
  };
}

export function ouvrirComptable() {
  const auj = midi(ymd()), an = auj.getFullYear(), m = auj.getMonth(), bornes = (a, b) => [ymd(new Date(an, a, 1, 12)), ymd(new Date(an, b, 0, 12))], T = Math.floor(m / 3) * 3;
  const PERIODES = { mois: ['Mois dernier', bornes(m - 1, m)], ceci: ['Ce mois-ci', bornes(m, m + 1)], trimestre: ['Trimestre dernier', bornes(T - 3, T)], annee: ['Cette année', bornes(0, 12)] };
  let [de, a] = PERIODES.mois[1], prets;
  const f = fenetre(`<div class="kx-pipe-fiche comptable">${enTete('Pour votre comptable')}<div class="kx-pipe-avenir">${Object.entries(PERIODES).map(([k, [n]]) => `<button type="button" data-periode="${k}">${n}</button>`).join('')}</div><div class="bornes"></div><div class="resultat"></div></div>`, 'grande');
  const dessiner = (dates) => {
    if (dates) f.querySelector('.bornes').innerHTML = choix('date', 'de', 'Du', de) + choix('date', 'a', 'Au', a);
    for (const b of f.querySelectorAll('[data-periode]')) b.setAttribute('aria-pressed', String(PERIODES[b.dataset.periode][1].join() === [de, a].join()));
    prets = fichiersDe(de, a);
    const t = prets.totaux, rang = (n, v) => `<div class="rang"><span>${n}</span><b>${argentCents(v)}</b></div>`, liste = (g) => prets.fichiers.map((x, k) => (x.groupe === g ? `<button type="button" class="doc-lien rangee" data-fichier="${k}"${x.nb ? '' : ' disabled'}><span><b>${x.titre}</b><small>${e(x.nom)}</small></span><strong>${x.nb || 'aucun'}</strong></button>` : '')).join('');
    f.querySelector('.resultat').innerHTML = `<section>${rang('Ventes facturées, avant taxes', t.ventes)}${rang('TPS facturée', t.tps)}${rang('TVQ facturée', t.tvq)}${rang('Encaissé, taxes comprises', t.encaisse)}${rang('Dépenses des chantiers', t.depenses)}</section>
      <h4>Pour QuickBooks en ligne</h4>${qbBranche() ? '<p>QuickBooks est branché : vos factures y vont déjà toutes seules. N’importez pas ces fichiers en plus, sinon elles y seraient en double.</p>' : ''}${liste('qb')}<details><summary>Comment les importer</summary><ol><li>Dans QuickBooks, importez d’abord les clients, puis les factures (Paramètres, « Importer des données »).</li><li>Choisissez le format de date J/M/AAAA et « taxes en sus ».</li><li>Associez chaque colonne, puis reliez « TPS/TVQ » à votre code de taxe du Québec.</li><li>Comparez les totaux ci-dessus avec ceux de QuickBooks.</li></ol><p>Une facture avec escompte ou retenue y entre en une seule ligne, au montant net : QuickBooks refuse les montants négatifs.</p></details>
      <h4>Listes pour Excel</h4>${liste('liste')}<p>Les taxes payées sur vos achats ne sont pas calculées : votre comptable les prend sur vos reçus.</p>`;
  };
  f.addEventListener('change', (ev) => { if (!['de', 'a'].includes(ev.target.name)) return; de = f.querySelector('[name=de]').value; a = f.querySelector('[name=a]').value; if (a < de) { dire('La période se termine avant de commencer.', 'error'); a = de; return dessiner(true); } dessiner(false); });
  f.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (b?.dataset.periode) { [de, a] = PERIODES[b.dataset.periode][1]; dessiner(true); }
    if (b?.dataset.fichier) { const x = prets.fichiers[b.dataset.fichier]; telecharger(x.nom, x.contenu()); }
  });
  dessiner(true);
}
