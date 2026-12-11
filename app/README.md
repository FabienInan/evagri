# EVAGRI

Application web de gestion et d'analyse des transactions foncières agricoles.

## Local development

```bash
cp .env.example .env
npm install
# Start PostgreSQL (Docker or local)
docker compose up -d
# or use a local PostgreSQL 14+ cluster
npx prisma migrate dev
npm run db:seed
npm run dev
```

After the first seed, copy the generated organisation id into `DEFAULT_ORGANISATION_ID` in `.env`.

## Périmètre

Statut détaillé dans `../cahier_des_charges_detaille_evagri.md`, section 10.

- Livré : import Excel EVAGRI et import automatique, tableau dynamique (tri, colonnes masquables, tri mémorisé), carte OSM avec pins, export Excel et export carte PNG, dossiers et paniers, fiches transaction, contrôles de validation, administration des champs, des filtres, des imports et des utilisateurs, journal d'audit.
- À faire : import JLR (CSV hebdomadaire avec MRC, latitude et longitude), en attente du prestataire.
- Ajustements ouverts : voir la section 10 du cahier des charges.

## Scripts

- `npm run db:migrate` — Prisma migrate dev
- `npm run db:seed` — seed organisation par défaut, typologies, municipalités et champs sources
- `npm run test` — Vitest
- `scripts/backup.sh` — sauvegarde PostgreSQL vers Object Storage S3
- `scripts/restore.sh <backup_file>` — restauration depuis Object Storage S3

## Coolify deployment

1. Provisionner un VPS OVHcloud Canada (Beauharnois) avec Docker.
2. Installer Coolify sur le VPS.
3. Créer une ressource à partir du dépôt Git.
4. Définir `DEFAULT_ORGANISATION_ID` et les variables S3 dans l'environnement Coolify.
5. Ajouter un service PostgreSQL dans Coolify et lier `DATABASE_URL`.
   - Monter un stockage persistant sur `/app/uploads` (PDF d'actes) : sans cela, les fichiers sont perdus à chaque redéploiement.
6. Lancer `npm run db:migrate` et `npm run db:seed` une fois.
7. Configurer une tâche planifiée pour `scripts/backup.sh`.
