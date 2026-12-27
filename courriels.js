// Courriel : les conversations avec les clients. Envoyer passe par la même fenêtre et les mêmes modèles que la fiche client.
import { dateCourte } from './calcul.js';
import { $, e, ico, essayer, fenetre, vide } from './outils.js';
import { S, relire } from './donnees.js';

export const tables = ['courriels', 'leads'];
let ouverte = null, outils = null;
export const demarrer = (o) => { outils = o; };
export const nonLus = () => (S.courriels || []).filter((m) => m.sens === 'recu' && !m.lu).length;

const nomDe = (l) => l?.entreprise || l?.contact || '';
function conversations() {
  const c = new Map();
  for (const m of [...S.courriels].sort((a, b) => String(a.cree_le).localeCompare(String(b.cree_le)))) {
    const cle = m.lead_id || (m.sens === 'recu' ? m.de : m.a);
    if (!c.has(cle)) c.set(cle, []);
    c.get(cle).push(m);
  }
  return [...c].sort((a, b) => String(b[1].at(-1).cree_le).localeCompare(String(a[1].at(-1).cree_le)));
}
const quand = (m) => `${dateCourte(m.cree_le.slice(0, 10))} · ${new Date(m.cree_le).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' })}`;

export function rendre() { return essayer(async () => { await relire(...tables); dessiner(); }, 'Vos courriels ne s’affichent pas. Vérifiez votre connexion et réessayez.'); }

export function dessiner() {
  const zone = $('p-courriels'), liste = conversations(), choisie = liste.find(([k]) => k === ouverte);
  const entete = `<header class="kx-mail-tete"><h2>Courriel</h2><button type="button" class="kx-mail-neuf" data-nouveau>+ Nouveau courriel</button></header>`;
  if (!liste.length) zone.innerHTML = `${entete}${vide('Aucun courriel pour l’instant. Les courriels envoyés à vos clients et leurs réponses se rangent ici.')}`;
  else zone.innerHTML = `${entete}<div class="kx-mail${choisie ? ' ouverte' : ''}">
    <div class="kx-mail-liste">${liste.map(([k, ms]) => {
      const d = ms.at(-1), l = S.leads.find((x) => x.id === d.lead_id), neufs = ms.filter((m) => m.sens === 'recu' && !m.lu).length;
      return `<button type="button" data-conv="${e(k)}" class="${k === ouverte ? 'choisie' : ''}${neufs ? ' neuve' : ''}"><b>${e(nomDe(l) || k)}</b><small>${quand(d)}</small><span>${d.sens === 'envoye' ? 'Vous : ' : ''}${e(d.objet)}</span>${neufs ? `<i class="pastille">${neufs}</i>` : ''}</button>`;
    }).join('')}</div>
    <div class="kx-mail-fil">${choisie ? fil(choisie[1]) : '<p class="aide">Choisissez une conversation.</p>'}</div></div>`;
  zone.onclick = clic;
}

function fil(ms) {
  const l = S.leads.find((x) => x.id === ms.at(-1).lead_id);
  return `<header><button type="button" data-retour aria-label="Retour">‹</button><b>${e(nomDe(l) || ms.at(-1).de)}</b>
    ${l ? `<button type="button" data-fiche="${e(l.id)}">Voir la fiche</button><button type="button" class="kx-mail-neuf" data-ecrire="${e(l.id)}">${ico('envoi')} Répondre</button>` : '<small>Adresse inconnue de vos clients</small>'}</header>
    ${ms.map((m) => `<article class="${m.sens}"><small>${m.sens === 'recu' ? e(m.de) : `${e(m.par || 'Vous')} → ${e(m.a)}`} · ${quand(m)}</small><h3>${e(m.objet)}</h3><p>${e(m.texte)}</p></article>`).join('')}`;
}

function choisirClient() {
  const clients = S.leads.filter((l) => !l.ne_pas_appeler).sort((a, b) => nomDe(a).localeCompare(nomDe(b), 'fr'));
  const f = fenetre(`<form class="kx-message"><header><button type="button" data-fermer aria-label="Fermer">✕</button><h3>Écrire à un client</h3></header>
    <div class="corps"><label class="ligne"><span>Client</span><select name="client">${clients.map((l) => `<option value="${e(l.id)}">${e(nomDe(l))}${l.courriel ? ` · ${e(l.courriel)}` : ''}</option>`).join('')}</select></label></div>
    <footer><button type="submit" class="envoyer">Continuer</button></footer></form>`, 'message');
  f.querySelector('form').onsubmit = (ev) => { ev.preventDefault(); const id = ev.target.elements.client.value; f.close(); if (id) outils.ecrireAu(id); };
}

async function clic(ev) {
  const b = ev.target.closest('button');
  if (!b) return;
  if ('nouveau' in b.dataset) return choisirClient();
  if ('retour' in b.dataset) { ouverte = null; return dessiner(); }
  if (b.dataset.fiche) return outils.ouvrirClient(b.dataset.fiche);
  if (b.dataset.ecrire) return outils.ecrireAu(b.dataset.ecrire);
  if (b.dataset.conv) {
    ouverte = b.dataset.conv;
    const neufs = (conversations().find(([k]) => k === ouverte)?.[1] || []).filter((m) => m.sens === 'recu' && !m.lu);
    for (const m of neufs) m.lu = true;
    dessiner(); outils.menus();
    if (neufs.length) await outils.base.appelClient({ action: 'courriels_lus', compagnie: S.compagnie.id, ids: neufs.map((m) => m.id) });
  }
}
