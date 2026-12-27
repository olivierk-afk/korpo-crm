// Équipe : les équipes de chantier, le personnel et ses taux, et qui a accès au CRM.
import { ymd, argentCents, nombre, cent, dateCourte, tauxDe, tauxCharge, argent, COULEURS_EQUIPE } from './calcul.js';
import { $, e, dire, confirmer, formulaire, replier, peindre, vide, initiales, tel } from './outils.js';
import { S, garder, retirer, equipeDe, membresDe, relire, suivreSalaires, equipesMaison, sousTraitants } from './donnees.js';
import { limiteEquipe, PAYANTS } from './forfaits.js';
import { typesEmploye, CHEF, BUREAU, VENDEUR } from './metiers.js';

export const tables = ['equipes', 'employes', 'taux', 'membres', 'heures', 'affectations', 'chantiers', 'budgets', 'extras'];
const zone = $('p-equipe'), ROLES = [['membre', 'Bureau : tout le CRM, sans changer les coûts'], ['vendeur', 'Vendeur : clients, soumissions et horaire. Il voit un pourcentage, jamais les coûts'], ['equipe', 'Chantier : sa journée, sans aucun montant']];
let outils = {};
const gere = () => S.profil.role === 'proprietaire';

export function dessiner() {
  const actifs = S.employes.filter((x) => x.actif !== false).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), anciens = S.employes.filter((x) => x.actif === false), sansTaux = actifs.filter((x) => !tauxDe(S.taux, x.id, ymd())).length;
  const ligne = (x) => { const t = tauxDe(S.taux, x.id, ymd()), q = equipeDe(x.equipe_id); return `<tr data-ouvrir="${e(x.id)}" tabindex="0"><td><b>${e(x.nom)}</b><small class="sous">${e([x.metier, x.chef && x.metier !== CHEF && 'chef d’équipe'].filter(Boolean).join(' · '))}</small></td><td class="g">${q ? `<span class="equipe"><i class="point" style="--c:${e(q.couleur)}"></i>${e(q.nom)}</span>` : '—'}</td><td class="g">${tel(x.telephone) ? `<a href="tel:${e(tel(x.telephone))}">${e(x.telephone)}</a>` : '—'}</td><td>${nombre(t?.commission) ? `${Number(t.commission).toLocaleString('fr-CA')} % de commission` : ''}${nombre(t?.commission) ? '' : t ? argentCents(t.taux) : '<span class="etat attention">à inscrire</span>'}</td><td>${t ? argentCents(tauxCharge(t)) : '—'}</td></tr>`; };
  peindre(zone, `<div class="tete"><div><h1>Équipe</h1><p>${actifs.length} employé${actifs.length > 1 ? 's' : ''} · ${equipesMaison().length} équipe${equipesMaison().length > 1 ? 's' : ''}${sansTaux ? ` · ${sansTaux} sans taux horaire` : ''}</p></div><button type="button" class="ui-btn ui-btn-outline" data-equipe="">+ Équipe</button><button type="button" class="ui-btn ui-btn-primary" data-employe>+ Employé</button></div>
    <div class="cartes">${equipesMaison().map((q) => { const gens = membresDe(q.id); return `<button type="button" class="ui-card carte carte-equipe" data-equipe="${e(q.id)}" style="--c:${e(q.couleur)}"><h2 class="ui-title"><i class="point"></i> ${e(q.nom)}</h2><span class="bulles">${gens.map((x) => `<i class="avatar petit" title="${e(x.nom)}">${e(initiales(x.nom))}</i>`).join('')}</span><small>${gens.map((x) => e(x.nom)).join(', ') || 'Aucun membre'}</small></button>`; }).join('') || (actifs.length ? '' : `<section class="ui-card">${vide('Ajoutez votre premier employé avec son taux horaire. Son équipe se crée en même temps.', '<button type="button" class="ui-btn ui-btn-primary" data-employe="">Ajouter un employé</button>')}</section>`)}</div>
    <section class="ui-card"><h2 class="ui-title">Personnel</h2>${actifs.length ? `<div class="table-tour"><table class="ui-table"><thead><tr><th>Nom</th><th class="g">Équipe</th><th class="g">Téléphone</th><th>Taux horaire</th><th>Coût réel de l’heure</th></tr></thead><tbody>${actifs.map(ligne).join('')}</tbody></table></div><p class="aide">Le coût réel ajoute vos charges (RRQ, RQAP, assurance-emploi, CNESST, vacances, CCQ…). C’est lui qui sert à la rentabilité. Les équipes de chantier ne voient jamais ces montants.</p>` : vide('Aucun employé pour le moment.')}${anciens.length ? `<details><summary>Anciens employés (${anciens.length})</summary>${anciens.map((x) => `<button type="button" class="doc-lien" data-employe="${e(x.id)}"><b>${e(x.nom)}</b><small>${e(x.metier || '')}</small></button>`).join('')}</details>` : ''}</section>
    <section class="ui-card"><div class="titre-ligne"><h2 class="ui-title">Sous-traitants</h2><button type="button" class="ui-btn ui-btn-outline" data-st="">+ Sous-traitant</button></div>${sousTraitants().map((q) => `<div class="rang-st"><button type="button" class="doc-lien" data-st="${e(q.id)}"><b><i class="point" style="--c:${e(q.couleur)}"></i> ${e(q.nom)}</b><small>${e([q.metier, q.rbq && `RBQ ${q.rbq}`].filter(Boolean).join(' · ') || 'Spécialité à inscrire')}</small></button>${tel(q.telephone) ? `<a class="ui-btn ui-btn-outline" href="tel:${e(tel(q.telephone))}">${e(q.telephone)}</a>` : ''}</div>`).join('') || '<p class="aide">Électricien, plombier, plâtrier… Ajoutez-les pour mettre leur prix dans vos soumissions et leurs dates au calendrier.</p>'}</section>
    <section class="ui-card"><div class="titre-ligne"><h2 class="ui-title">Accès au CRM</h2>${gere() ? '<button type="button" class="ui-btn ui-btn-outline" data-acces>+ Accès</button>' : ''}</div>${S.membres.map((m) => `<button type="button" class="doc-lien rangee" ${gere() && m.role !== 'proprietaire' ? `data-acces="${e(m.courriel)}"` : gere() ? `data-moi="${e(m.courriel)}"` : 'disabled'}><span><b>${e(m.nom || m.courriel)}</b><small>${e(m.courriel)}</small></span><span class="etat">${m.role === 'proprietaire' ? 'Propriétaire' : m.role === 'equipe' ? 'Chantier' : m.role === 'vendeur' ? 'Vendeur' : 'Bureau'}</span></button>`).join('')}<p class="aide">« Chantier » : l’employé pointe, voit ses chantiers, coche ses tâches et ajoute photos et dépenses, sans voir un seul prix. Chaque personne reçoit un courriel et choisit son propre mot de passe.</p></section>`);
}

function equipe(q = null) {
  const prises = S.equipes.map((x) => x.couleur), libre = COULEURS_EQUIPE.find((c) => !prises.includes(c)) || COULEURS_EQUIPE[0];
  formulaire({ titre: q ? q.nom : 'Nouvelle équipe', champs: [{ nom: 'nom', titre: 'Nom de l’équipe', valeur: q?.nom, requis: true, max: 40, exemple: 'Équipe Nord' }, { type: 'couleurs', nom: 'couleur', titre: 'Couleur', valeur: q?.couleur || libre, options: COULEURS_EQUIPE }, { type: 'pastilles', nom: 'gens', titre: 'Membres', plusieurs: true, valeur: q ? membresDe(q.id).map((x) => x.id) : [], options: S.employes.filter((x) => x.actif !== false).map((x) => [x.id, x.nom]) }],
    envoyer: async (v) => {
      const recu = await garder('equipes', { ...(q ? { id: q.id } : {}), nom: v.nom, couleur: v.couleur || libre });
      for (const x of S.employes.filter((y) => y.actif !== false)) { const dedans = v.gens.includes(x.id); if (dedans && x.equipe_id !== recu.id) await garder('employes', { id: x.id, equipe_id: recu.id }); else if (!dedans && x.equipe_id === recu.id) await garder('employes', { id: x.id, equipe_id: null }); }
      await suivreSalaires();
      dessiner(); dire('Équipe enregistrée.');
    },
    retirer: q && (async () => {
      if (S.affectations.some((a) => a.equipe_id === q.id && a.fin >= ymd())) { dire('Cette équipe a encore des chantiers à l’horaire. Déplacez-les d’abord.', 'error'); return false; }
      if (!(await confirmer('Retirer cette équipe ?', 'Ses anciens chantiers gardent son nom. Ses membres restent dans le personnel.', 'Retirer'))) return false;
      for (const x of membresDe(q.id)) await garder('employes', { id: x.id, equipe_id: null });
      await garder('equipes', { id: q.id, actif: false }); dessiner();
    }), retirerTexte: 'Retirer cette équipe' });
}
// Un sous-traitant a sa ligne au calendrier et son prix dans les soumissions ; aucun salaire, aucun accès
export function sousTraitant(q = null, suite = () => dessiner()) {
  const prises = S.equipes.map((x) => x.couleur), libre = COULEURS_EQUIPE.find((c) => !prises.includes(c)) || COULEURS_EQUIPE[0];
  formulaire({ titre: q ? q.nom : 'Nouveau sous-traitant', champs: [{ nom: 'nom', titre: 'Nom de l’entreprise', valeur: q?.nom, requis: true, max: 60, exemple: 'Électricité Exemple' }, [{ nom: 'metier', titre: 'Spécialité', valeur: q?.metier, max: 60, exemple: 'Électricité' }, { nom: 'telephone', titre: 'Téléphone', type: 'tel', valeur: q?.telephone, max: 40 }], [{ nom: 'courriel', titre: 'Courriel', type: 'email', valeur: q?.courriel, max: 160 }, { nom: 'rbq', titre: 'Licence RBQ', valeur: q?.rbq, max: 40 }]],
    envoyer: async (v) => { const recu = await garder('equipes', { ...(q ? { id: q.id } : { couleur: libre }), sous_traitant: true, ...v }); suite(recu); dire('Sous-traitant enregistré.'); },
    retirer: q && (async () => {
      if (S.affectations.some((a) => a.equipe_id === q.id && a.fin >= ymd())) { dire('Ce sous-traitant est encore à l’horaire. Retirez-le d’abord du calendrier.', 'error'); return false; }
      await garder('equipes', { id: q.id, actif: false }); dessiner();
    }), retirerTexte: 'Retirer ce sous-traitant' });
}
// Seuls les accès bureau et vendeur comptent ; le chantier est gratuit
const accesPleins = () => S.membres.filter((m) => PAYANTS.includes(m.role)).length >= limiteEquipe(S.compagnie);
async function refuser() {
  const max = limiteEquipe(S.compagnie);
  if (await confirmer('Votre forfait est plein', `Il permet ${max} accès bureau ou vendeur. Les accès de chantier restent gratuits. Pour en ajouter un, changez de forfait. Rien n’est facturé sans votre accord.`, 'Voir les forfaits')) { for (const x of document.querySelectorAll('dialog[open]')) x.close(); outils.aller('p-reglages', 'abonnement'); }
  return false;
}
function employe(x = null) {
  const maison = equipesMaison(), t = x && tauxDe(S.taux, x.id, ymd()), suite = x ? S.taux.filter((y) => y.employe_id === x.id).sort((a, b) => b.depuis.localeCompare(a.depuis)) : [], charges = t ? Number(t.charges) : nombre(S.reglages.charges);
  const types = typesEmploye(S.reglages.services, S.employes.map((y) => y.metier)), equipeProposee = maison.length === 1 ? maison[0].id : maison.length ? '' : '+';
  formulaire({ titre: x ? x.nom : 'Nouvel employé', champs: [{ nom: 'nom', titre: 'Nom complet', valeur: x?.nom, requis: true }, { type: 'pastilles', nom: 'genre', titre: 'Type d’employé', valeur: x?.metier || '', options: [...types.map((n) => [n, n]), ['+', 'Autre…']] }, { nom: 'metier', titre: 'Lequel ?', max: 60, exemple: 'Soudeur' }, { type: 'pastilles', nom: 'paie', titre: 'Comment est-il payé ?', valeur: nombre(t?.commission) ? 'commission' : 'heure', options: [['heure', 'À l’heure'], ['commission', 'À la commission seulement']] }, { type: 'nombre', nom: 'commission', titre: 'Commission (%)', max: 100, pas: '0.01', valeur: nombre(t?.commission) || '' }, [{ type: 'nombre', nom: 'taux', titre: 'Taux horaire ($)', valeur: t?.taux ?? '', pas: '0.01' }, { type: 'liste', nom: 'equipe_id', titre: 'Équipe', vide: 'Aucune', options: [...maison.map((q) => [q.id, q.nom]), ['+', '+ Nouvelle équipe…']], valeur: x ? x.equipe_id : equipeProposee }], { nom: 'equipe_nom', titre: 'Nom de la nouvelle équipe', valeur: `Équipe ${maison.length + 1}`, max: 40 }, { html: '<p class="cout-reel"></p>' }, [{ nom: 'telephone', titre: 'Téléphone', type: 'tel', valeur: x?.telephone }, { nom: 'courriel', titre: 'Courriel', type: 'email', valeur: x?.courriel }], gere() && !(x?.courriel && S.membres.some((m) => m.courriel === x.courriel)) && { type: 'case', nom: 'inviter', titre: 'L’inviter par courriel à pointer ses heures sur son téléphone', valeur: false }, { html: '<p class="aide acces-bureau" hidden>Pour lui ouvrir le CRM, utilisez « + Accès » au bas de la page Équipe.</p>' },
      { type: 'case', nom: 'chef', titre: 'Chef d’équipe : peut pointer pour toute son équipe', valeur: x?.chef }, { type: 'nombre', nom: 'charges', titre: 'Charges de l’employeur (%)', max: 200, valeur: charges || '' }, { type: 'date', nom: 'depuis', titre: 'Taux en vigueur depuis le', valeur: t ? ymd() : `${ymd().slice(0, 4)}-01-01` }, { html: `${suite.length ? `<p>Historique : ${suite.map((y) => `${argentCents(y.taux)} + ${Number(y.charges).toLocaleString('fr-CA')} % depuis le ${dateCourte(y.depuis)} ${y.depuis.slice(0, 4)}`).join(' ; ')}</p>` : ''}` }, x && { type: 'case', nom: 'ancien', titre: 'Ne travaille plus ici', valeur: x.actif === false }],
    pret: (f) => { const paie = () => { const vend = [VENDEUR, BUREAU].includes(f.elements.genre.value), com = vend && f.elements.paie.value === 'commission'; f.elements.paie[0].closest('fieldset').hidden = !vend; f.elements.commission.closest('label').hidden = !com; for (const n of ['taux', 'charges']) f.elements[n].closest('label').hidden = com; f.querySelector('.cout-reel').hidden = com; }; f.addEventListener('change', paie); const maj = () => { const a = nombre(f.elements.taux.value), b = nombre(f.elements.charges.value); f.querySelector('.cout-reel').textContent = a ? `Une heure vous coûte ${argentCents(a * (1 + b / 100))}. Une semaine de 40 h : ${argent(a * (1 + b / 100) * 40)}.${b ? '' : ' Ajoutez vos charges (CNESST, vacances, RRQ…) sous « Plus de détails » pour le vrai coût.'}` : 'Sans taux, ses heures ne comptent pas dans la rentabilité, et le CRM vous le signale.'; }; f.addEventListener('input', maj); maj(); if (!gere()) for (const n of ['taux', 'charges']) { f.elements[n].disabled = true; f.elements[n].title = 'Seul le propriétaire change les salaires'; } replier(f, ['chef', 'charges', 'depuis'], Boolean(x)); const genre = () => { f.elements.metier.closest('label').hidden = f.elements.genre.value !== '+'; const bureau = f.elements.genre.value === BUREAU, inv = f.elements.inviter; f.querySelector('.acces-bureau').hidden = !bureau || !inv; if (inv) { inv.closest('label').hidden = bureau; if (bureau) inv.checked = false; } }; genre(); paie(); if (!gere()) f.elements.commission.disabled = true;
      for (const b of f.elements.genre) b.addEventListener('change', () => { const choisi = f.elements.genre.value; genre(); if (choisi === '+') f.elements.metier.focus(); f.elements.chef.checked = choisi === CHEF || (f.elements.chef.checked && Boolean(x)); if (!x) { f.elements.equipe_id.value = choisi === BUREAU ? '' : equipeProposee; neuve(); } }); const neuve = () => { f.elements.equipe_nom.closest('label').hidden = f.elements.equipe_id.value !== '+'; }; f.elements.equipe_id.addEventListener('change', neuve); neuve(); },
    envoyer: async (v) => {
      const courriel = v.courriel.toLowerCase(), metier = v.genre === '+' ? v.metier : v.genre || '';
      if (!metier && (!x || v.genre === '+')) { dire(v.genre === '+' ? 'Écrivez le type d’employé.' : 'Choisissez le type d’employé.', 'error'); return false; }
      if (courriel && S.employes.some((y) => y.id !== x?.id && y.courriel === courriel)) { dire('Ce courriel est déjà celui d’un autre employé.', 'error'); return false; }
      if (v.inviter && !courriel) { dire('Inscrivez son courriel pour l’inviter.', 'error'); return false; }
      if (v.inviter && S.membres.some((m) => m.courriel === courriel)) v.inviter = false;
      if (v.equipe_id === '+' && !v.ancien) v.equipe_id = (await garder('equipes', { nom: v.equipe_nom || `Équipe ${maison.length + 1}`, couleur: COULEURS_EQUIPE.find((c) => !S.equipes.some((q) => q.couleur === c)) || COULEURS_EQUIPE[0] })).id;
      const recu = await garder('employes', { ...(x ? { id: x.id } : {}), nom: v.nom, metier, equipe_id: v.ancien ? null : v.equipe_id || null, telephone: v.telephone, courriel, chef: v.chef, actif: !v.ancien });
      const com = [VENDEUR, BUREAU].includes(metier) && v.paie === 'commission', pct = com ? nombre(v.commission) : 0;
      if (com) Object.assign(v, { taux: 0, charges: 0 });
      const change = gere() && (com ? pct !== nombre(t?.commission) : nombre(v.taux) && (!t || nombre(t.commission) || cent(v.taux) !== Number(t.taux) || nombre(v.charges) !== Number(t.charges)));
      // Une augmentation s'ajoute à l'historique : les chantiers passés gardent leur coût
      if (change) { const meme = suite.find((y) => y.depuis === v.depuis); await garder('taux', { ...(meme ? { id: meme.id } : {}), employe_id: recu.id, depuis: v.depuis, taux: cent(v.taux), charges: nombre(v.charges), commission: pct }); }
      await suivreSalaires();
      dessiner(); dire('Employé enregistré.');
      if (v.inviter && courriel) { await garder('membres', { courriel, nom: v.nom, role: 'equipe' }); await inviter(courriel); dessiner(); }
    },
    retirer: x && !S.heures.some((h) => h.employe_id === x.id) && (async () => { if (!(await confirmer('Supprimer cet employé ?', 'Il n’a aucune heure pointée. Il sera supprimé pour de bon.'))) return false; await retirer('employes', x.id); await relire('taux'); dessiner(); }) });
}
// L'invitation part tout de suite ; si le courriel échoue, l'accès reste et l'invitation se renvoie
async function inviter(courriel) {
  let r;
  try { r = await outils.base.appelClient({ action: 'inviter', compagnie: S.compagnie.id, courriel }); } catch (x) { console.warn(x); r = { ok: false, erreur: 'L’invitation n’a pas pu partir. Vérifiez votre connexion.' }; }
  dire(r.ok ? `Invitation envoyée à ${courriel}.` : `Accès enregistré, mais : ${r.erreur} Ouvrez son accès pour renvoyer l’invitation.`, r.ok ? undefined : 'error');
  return r.ok;
}
function acces(m = null, soi = false) {
  formulaire({ titre: soi ? 'Propriétaire' : m ? 'Accès au CRM' : 'Nouvel accès', aide: m ? m.courriel : 'La personne reçoit un courriel avec un bouton, puis choisit elle-même son mot de passe.', bouton: m ? 'Enregistrer' : 'Envoyer l’invitation', autre: m && !soi && ['Renvoyer l’invitation par courriel', async () => { await inviter(m.courriel); }],
    champs: [!m && { nom: 'courriel', titre: 'Courriel', type: 'email', requis: true }, { nom: 'nom', titre: 'Nom', valeur: m?.nom, requis: true }, !soi && { type: 'pastilles', nom: 'role', titre: 'Accès', valeur: m?.role || 'equipe', options: ROLES }, { type: 'nombre', nom: 'objectif', titre: 'Objectif de ventes par mois ($)', valeur: nombre(m?.objectif) || '', aide: 'Facultatif : sert à la carte « Ventes par personne ».' }],
    envoyer: async (v) => {
      const courriel = (m?.courriel || v.courriel).toLowerCase();
      if (!m && S.membres.some((y) => y.courriel === courriel)) { dire('Ce courriel a déjà un accès.', 'error'); return false; }
      if (!soi && PAYANTS.includes(v.role) && !PAYANTS.includes(m?.role) && accesPleins()) return refuser();
      await garder('membres', { ...(m ? { id: m.id } : { courriel }), nom: v.nom, objectif: nombre(v.objectif), ...(soi ? {} : { role: v.role }) });
      dessiner();
      if (m) return dire('Accès enregistré.');
      // Pour pointer, son courriel doit être dans sa fiche d'employé : on la trouve par son nom, ou on le dit
      if (v.role === 'equipe' && !S.employes.some((y) => y.courriel === courriel)) { const x = S.employes.find((y) => y.actif !== false && !y.courriel && y.nom.toLowerCase() === v.nom.toLowerCase()); if (x) await garder('employes', { id: x.id, courriel }); else setTimeout(() => dire('Pour qu’il pointe ses heures, ajoutez-le aussi dans « Personnel » avec ce courriel.'), 4200); }
      await inviter(courriel); dessiner();
    },
    retirer: m && !soi && (async () => { if (!(await confirmer('Retirer cet accès ?', `${m.nom || m.courriel} ne pourra plus ouvrir le CRM. Ses heures et ses notes restent.`, 'Retirer'))) return false; await retirer('membres', m.id); dessiner(); }), retirerTexte: 'Retirer cet accès' });
}
export function demarrer(fournis) {
  outils = fournis;
  zone.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('tr[data-ouvrir]')) ev.target.click(); });
  zone.addEventListener('click', (ev) => {
    if (ev.target.closest('a')) return;
    const b = ev.target.closest('button, [data-ouvrir]');
    if (!b) return;
    const d = b.dataset;
    if (d.ouvrir || 'employe' in d) return employe(S.employes.find((x) => x.id === (d.ouvrir || d.employe)) || null);
    if ('st' in d) return sousTraitant(equipeDe(d.st) || null);
    if ('equipe' in d) return equipe(equipeDe(d.equipe) || null);
    if (d.moi) return acces(S.membres.find((m) => m.courriel === d.moi), true);
    if ('acces' in d) return acces(S.membres.find((m) => m.courriel === d.acces) || null);
  });
}
