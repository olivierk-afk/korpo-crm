// Les envois automatiques par courriel : l'avis Google après un chantier, la reprise des soumissions restées sans réponse.
// Appelés par l'horloge du serveur, aux mêmes heures que les relances. Chacun s'allume dans la page « Automatisations ».
const jours = (auj, date) => Math.floor((new Date(`${auj}T12:00:00Z`) - new Date(`${String(date).slice(0, 10)}T12:00:00Z`)) / 864e5);
const STOP = 'Pour ne plus recevoir de courriels de notre part, répondez simplement STOP.';
const bonjour = (nom) => `Bonjour${nom ? ` ${nom}` : ''},`;

export async function enviesAuto(x, o) {
  const { db, auj } = x;
  let parties = 0;
  const compagnie = async (r) => { const c = await db.un('compagnies', { id: r.compagnie_id }); return c && c.actif !== false && o.abonne(c, auj) && o.verifie(x, c) ? c : null; };
  const refuse = async (c, lead) => { const l = lead && await db.un('leads', { id: lead, compagnie_id: c.id }); return Boolean(l && (l.ne_pas_appeler || l.etape === 'perdu')); };
  const proprietaire = async (c) => (await db.tous('membres', { compagnie_id: c.id, role: 'proprietaire' }))[0];

  // Avis Google : de 2 à 14 jours après la fin du chantier, une seule fois (jamais aux anciens chantiers en allumant l'option)
  for (const r of await db.tous('reglages', { avis_auto: true })) {
    const c = r.avis_lien && await compagnie(r), patron = c && await proprietaire(c);
    if (!patron) continue;
    for (const ch of await db.tous('chantiers', { compagnie_id: c.id, statut: 'termine' })) await o.essayer(async () => {
      const age = ch.fin_reelle ? jours(auj, ch.fin_reelle) : -1, a = ch.client?.courriel;
      if (ch.avis_le || !a || age < 2 || age > 14 || await refuse(c, ch.lead_id) || !(await o.prete(x, c, patron.courriel))) return;
      await o.compterEnvoi(x, c);
      const message = [bonjour(ch.client?.nom), 'Merci de nous avoir confié vos travaux. Votre avis aide d’autres propriétaires à choisir leur entrepreneur. Ça prend une minute.', `Merci,\n${c.nom}`, STOP].join('\n\n');
      if ((await o.auClient(c, patron.courriel, a, `Votre avis compte · ${c.nom}`, message, r.avis_lien, 'Laisser un avis', null, false, await o.adresseReponses(x, c)))?.voie !== 'gmail') return;
      await o.modifier('chantiers', ch.id, () => ({ avis_le: x.le }));
      parties += 1;
    });
  }

  // Reprise : un mot après 30 jours, un dernier après 90 jours (la loi permet 6 mois après une demande)
  for (const r of await db.tous('reglages', { reprise_auto: true })) {
    const c = await compagnie(r);
    if (!c) continue;
    const toutes = await db.tous('soumissions', { compagnie_id: c.id });
    for (const s of toutes.filter((y) => o.ouverts.includes(y.statut) && y.envoyee_le)) await o.essayer(async () => {
      const age = jours(auj, s.envoyee_le), rang = age >= 90 && age <= 104 ? 2 : age >= 30 && age <= 44 ? 1 : 0;
      if (!rang || await refuse(c, s.lead_id)) return;
      // Le client a déjà une soumission plus récente : celle-ci est dépassée
      if (s.lead_id && toutes.some((y) => y.id !== s.id && y.lead_id === s.lead_id && String(y.cree_le) > String(s.cree_le))) return;
      const suivis = (await db.tous('suivis', { compagnie_id: c.id, genre: 'soumission', cible: s.id })).filter((y) => y.le >= s.envoyee_le);
      if (suivis.some((y) => y.par === `Reprise ${rang}` || y.type === 'question')) return;
      const envoi = (await db.tous('liens', { genre: 'soumission', cible: s.id })).filter((y) => y.courriel).sort((a, b) => (a.cree_le < b.cree_le ? 1 : -1))[0];
      if (!envoi || !(await o.prete(x, c, envoi.par))) return;
      await o.compterEnvoi(x, c);
      const valide = !s.valide_jusqua || s.valide_jusqua >= auj, lien = valide ? await o.nouveauLien('soumission', s, envoi.courriel, envoi.par) : '';
      const message = [bonjour(s.client?.nom), rang === 1 ? `Votre projet est-il toujours d’actualité ? Nous pensons à vous au sujet de la soumission n° ${s.numero}.` : `Dernier petit mot au sujet de la soumission n° ${s.numero} : si le projet revient, nous serons heureux de le reprendre avec vous.`,
        valide ? 'Vous pouvez la revoir en ligne ou simplement répondre à ce courriel.' : 'Ses prix sont échus : répondez à ce courriel et nous la mettrons à jour.', `Merci,\n${c.nom}`, STOP].join('\n\n');
      if ((await o.auClient(c, envoi.par, envoi.courriel, `Votre projet · ${c.nom}`, message, lien, lien ? o.bouton : '', null, true, await o.adresseReponses(x, c)))?.voie !== 'gmail') return;
      await o.suivre('soumission', s, 'relance', envoi.courriel, `Reprise ${rang}`);
      parties += 1;
    });
  }
  return parties;
}
