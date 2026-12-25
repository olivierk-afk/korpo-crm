// Toujours l'adresse chiffrée : un lien sans « https » y mène aussitôt, avant que la page se charge.
if (location.protocol === 'http:' && location.hostname === 'crm.korposolutions.com') location.replace(`https:${location.href.slice(5)}`);
