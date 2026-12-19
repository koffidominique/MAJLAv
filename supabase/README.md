# Activation de la base de données Supabase (LavePro CI)

Le SDK `@supabase/supabase-js` est déjà installé et le client (`src/lib/supabase.ts`) est prêt.

## 1. Créer les tables et la sécurité RLS
1. Ouvrez votre projet dans [Supabase](https://supabase.com/dashboard).
2. Allez dans **SQL Editor** → **New query**.
3. Copiez-collez tout le contenu de `supabase/schema.sql` et cliquez sur **Run**.

## 2. Connecter vos clés d’environnement
Dans **Project Settings → API**, récupérez :
- **Project URL** (`VITE_SUPABASE_URL`)
- **anon public key** (`VITE_SUPABASE_ANON_KEY`)

Ajoutez ces deux variables dans vos secrets / fichier `.env` :
```env
VITE_SUPABASE_URL="https://VOTRE_PROJET.supabase.co"
VITE_SUPABASE_ANON_KEY="VOTRE_CLE_ANON_PUBLIQUE"
```

## 3. Promouvoir votre compte Webmaster (accès privé `#/webmaster`)
1. Créez votre compte dans **Authentication → Users** (ex. `koffimarvyn4@gmail.com`).
2. Exécutez cette requête dans le **SQL Editor** pour vous donner l’accès exclusif d’administration :
```sql
update public.profiles
set role = 'super_admin', status = 'active', plan = 'pro'
where email = 'koffimarvyn4@gmail.com';
```

Aucun bouton d’administration n’est affiché aux clients : l’espace webmaster s’ouvre uniquement via l’URL privée `/#/webmaster`.
