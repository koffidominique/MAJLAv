// Déclarations Deno minimales pour vérifier les Edge Functions hors runtime
// Deno (gate de compilation du dépôt). Seules les API réellement utilisées :
// Deno.serve(handler) et Deno.env.get(key). Aucun import, aucun impact sur
// le déploiement Supabase (fichier .d.ts ignoré par Deno à l'exécution).
declare namespace Deno {
  function serve(
    handler: (request: Request) => Response | Promise<Response>,
  ): { finished: Promise<void> };
  const env: {
    get(key: string): string | undefined;
  };
}
