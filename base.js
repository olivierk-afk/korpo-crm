// Accès aux données. La clé est la clé publique : l'isolation vient des règles de la base.
const URL_BASE = 'https://fdxqmmudhhofvtuxntqu.supabase.co';
const CLE = 'sb_publishable_3O9kZKQw37CbTWvqM__9Rw_EneiNPpo';

export function baseSupabase() {
  const sb = window.supabase.createClient(URL_BASE, CLE, { auth: { storageKey: 'crm-korpo' } });
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  return {
    session: async () => ok(await sb.auth.getSession()).session,
    connecter: async (email, password) => { ok(await sb.auth.signInWithPassword({ email, password })); },
    deconnecter: async () => { await sb.auth.signOut(); },
    // La direction Korpo voit toutes les entreprises : on prend d'abord celle du compte.
    compagnie: async () => {
      const ids = ok(await sb.rpc('crm_mes_compagnies')) || [];
      return ids.length ? ok(await sb.from('crm_compagnies').select('*').eq('id', ids[0]).single()) : null;
    },
    articles: async (id) => ok(await sb.from('crm_articles').select('*').eq('compagnie_id', id).order('nom')),
    enregistrerArticle: async (a) => ok(await sb.from('crm_articles').upsert(a, { onConflict: 'compagnie_id,nom' })),
    supprimerArticle: async (id) => ok(await sb.from('crm_articles').delete().eq('id', id)),
    soumissions: async (id) => ok(await sb.from('crm_soumissions').select('*').eq('compagnie_id', id).order('numero', { ascending: false })),
    enregistrerSoumission: async (s) => ok(await (s.id
      ? sb.from('crm_soumissions').update(s).eq('id', s.id).select().single()
      : sb.from('crm_soumissions').insert(s).select().single())),
  };
}
