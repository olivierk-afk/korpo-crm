// Au plus 3 appareils à la fois par compte. Le 4e est refusé tout de suite (pas déconnecté plus tard, comme avant).
// Sortie pour ne jamais enfermer quelqu'un : « Déconnecter tous mes appareils », confirmé par un code envoyé au courriel du compte.
// deps.appareils : verifier(userId, sessionId), liberer(userId), verifierMotDePasse(courriel, mdp) → userId ou null. Essayé dans tests/essai.html.
const CODE_MINUTES = 15;

export const ACTIONS_CONNEXION = {
  // Appelé par la page juste après chaque connexion réussie, avec la session toute neuve
  appareil_verifier: async (x) => {
    x.exiger(x.membre && x.deps.membreId && x.deps.sessionId, 'Reconnectez-vous.', 401);
    const permis = await x.deps.appareils.verifier(x.deps.membreId, x.deps.sessionId);
    // Toujours 200 ici : un statut d'erreur ferait perdre « refuseAppareil » au client (base.appelClient lit le corps seulement sur succès)
    if (!permis) return { statut: 200, corps: { ok: false, erreur: 'Ce compte est déjà ouvert sur 3 appareils à la fois.', refuseAppareil: true } };
    return x.bien();
  },
  // Le mot de passe est revérifié ici : la session refusée ne compte plus
  appareils_code_envoyer: async (x, corps) => {
    const courriel = x.ligne(corps.courriel, 160).toLowerCase(), mdp = String(corps.mdp || '');
    x.exiger(x.courrielValide(courriel) && mdp, 'Reconnectez-vous.', 401);
    await x.limiter(`appareils-mdp:${(await x.sha256(courriel)).slice(0, 32)}`, 8, 1, 'Trop d’essais. Réessayez dans une heure.');
    const userId = await x.deps.appareils.verifierMotDePasse(courriel, mdp);
    x.exiger(userId, 'Courriel ou mot de passe incorrect.', 401);
    await x.limiter(`appareils-code:${(await x.sha256(courriel)).slice(0, 32)}`, 3, 24, 'Un code a déjà été envoyé. Regardez vos courriels indésirables.');
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
    await x.db.inserer('appareils_codes', { courriel, user_id: userId, code_hache: await x.sha256(code), cree_le: x.le });
    const v = { nom: 'Korpo CRM', couleur: '#242426', accent: '#ffd65a' };
    await x.essayer(() => x.poster({ de: 'Korpo CRM', to: courriel, subject: `${code} : déconnecter tous vos appareils`, html: x.courrielHtml(v, `Bonjour,\n\nVotre code pour déconnecter tous les appareils de votre compte Korpo CRM :\n\n${code}\n\nIl fonctionne pendant ${CODE_MINUTES} minutes. Si vous n’avez rien demandé, ignorez ce courriel : personne n’entrera sans lui.`) }));
    return x.bien();
  },
  appareils_code_confirmer: async (x, corps) => {
    const courriel = x.ligne(corps.courriel, 160).toLowerCase(), code = String(corps.code || '').replace(/\D/g, ''), FAUX = 'Ce code n’est pas le bon.';
    x.exiger(x.courrielValide(courriel) && code.length === 6, FAUX, 404);
    await x.limiter(`appareils-essai:${(await x.sha256(courriel)).slice(0, 32)}`, 6, 1, 'Trop d’essais. Redemandez un code.');
    const i = (await x.db.tous('appareils_codes', { courriel, utilise_le: null })).sort((a, b) => (a.cree_le < b.cree_le ? -1 : 1)).at(-1);
    x.exiger(i && x.maintenant - new Date(i.cree_le) < CODE_MINUTES * 60000 && (await x.sha256(code)) === i.code_hache, FAUX, 404);
    x.exiger(await x.db.maj('appareils_codes', i.id, { utilise_le: x.le }, { utilise_le: null }), 'Ce code a déjà servi.', 409);
    await x.deps.appareils.liberer(i.user_id);
    return x.bien();
  },
};
