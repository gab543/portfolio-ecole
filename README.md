# Portfolio de Gabriel Caboche

Portfolio React/Vite avec une API Express, une base PostgreSQL Supabase et un espace d’administration privé.

## Démarrage local

1. Installer les dépendances : `npm install`.
2. Copier `.env.example` vers `.env`, puis renseigner l’URL PostgreSQL du **transaction pooler Supabase** et un secret aléatoire `RATE_LIMIT_SECRET` d’au moins 32 caractères.
3. Créer les tables : `npm run db:migrate`.
4. Créer l’unique compte administrateur avec des variables de session PowerShell :

   ```powershell
   $env:ADMIN_EMAIL = "votre-adresse@example.com"
   $env:ADMIN_PASSWORD = "une-phrase-de-passe-de-12-caracteres-minimum"
   npm run admin:create
   Remove-Item Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
   ```

5. Lancer le front et l’API : `npm run dev`.

Le front tourne sur <http://localhost:5173>, l’API sur <http://localhost:4000>. La même origine `APP_ORIGIN` doit pointer vers le front en local et vers le domaine public en production. La base doit être PostgreSQL accessible avec SSL en production. Pour les médias, créer un store Vercel Blob et configurer `BLOB_READ_WRITE_TOKEN` dans Vercel et localement.

## Routes

Routes publiques :

- `GET /api/health`, `/api/profile`, `/api/projects`, `/api/projects/:slug`, `/api/categories`, `/api/skills`, `/api/experiences`.
- `POST /api/messages` : réception avec validation, honeypot et limites persistées en base.

Routes d’administration (session cookie HTTP only, requêtes d’origine contrôlée, aucune inscription publique) :

- `POST/GET/DELETE /api/admin/session`, `PUT /api/admin/password`.
- CRUD `/api/admin/profile`, `socials`, `projects`, `categories`, `skills`, `experiences`, `messages`.
- `GET /api/admin/media`, `POST /api/admin/media/upload`, `PATCH/DELETE /api/admin/media/:id`.

Les projets acceptent `categoryIds`, `skillIds` et `media` (tableau d’objets `{ id, altText, sortOrder, isCover }`). Les messages ont les statuts `new`, `read`, `replied` et `archived`. Les détails de champs et les attentes éditoriales sont décrits dans `conception/brief-backend.md`.

Les uploads passent directement du navigateur à Vercel Blob avec un jeton limité au type et à la taille du fichier. Le callback Blob qui enregistre les métadonnées doit pouvoir joindre l’URL publique de l’API ; lors d’un développement local sans tunnel public, les fichiers de test peuvent être envoyés mais leur métadonnée ne pourra pas être enregistrée dans PostgreSQL.

## Déploiement

Configurer `DATABASE_URL`, `DATABASE_SSL=true`, `RATE_LIMIT_SECRET`, `BLOB_READ_WRITE_TOKEN`, `APP_ORIGIN` et `NODE_ENV=production` dans Vercel. Exécuter `npm run db:migrate` une fois contre la base cible avant de publier. Créer le compte admin avec `ADMIN_EMAIL` et `ADMIN_PASSWORD` dans un environnement local sûr relié à cette même base ; ces variables ne sont pas nécessaires à l’application après création du compte.

## Scripts

- `npm run dev` : front et API.
- `npm run dev:web` / `npm run dev:api` : un seul service.
- `npm run db:migrate` : migrations versionnées et transactionnelles.
- `npm run admin:create` : crée un compte admin seulement s’il n’existe pas.
- `npm run build` : build front.
- `npm run typecheck` : vérification TypeScript du front et du backend.
