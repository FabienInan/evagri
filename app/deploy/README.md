# Déploiement de EVAGRI sur le VPS (whc.ca)

Stack : Docker Compose (PostgreSQL 16, migrations, application Next.js, Caddy pour HTTPS).
Seul le port 80/443 est ouvert ; la base et l'application restent internes.

## 1. Prérequis

- VPS 4 vCPU / 4 Go RAM / 50 Go SSD, Ubuntu 24.04 ou Debian 12.
- DNS : enregistrements A de `whc.ca` et `www.whc.ca` vers l'IP du VPS (à faire avant le premier démarrage, sinon Let's Encrypt échoue).
- Pare-feu : ouvrir 22, 80, 443 seulement.

```bash
# Docker Engine + plugin compose (méthode officielle)
curl -fsSL https://get.docker.com | sh
# Swap de 2 Go : filet de sécurité pour le build sur 4 Go de RAM
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 2. Code et configuration

```bash
git clone <url-du-depot> evagri && cd evagri/app
cp deploy/.env.production.example .env.production
# Remplir POSTGRES_PASSWORD, AUTH_SECRET (openssl), DEFAULT_ORGANISATION_ID
chmod 600 .env.production
```

## 3. Base de données

Deux cas, un seul à la fois.

**A. Migration des données depuis Neon (cas normal)**

Sur la machine locale, avec `pg_dump` dont la version est au moins celle du serveur Neon :

```bash
pg_dump "<URL_NEON>" --no-owner --no-acl --format=custom --file=evagri_neon.dump
```

Sur le VPS, démarrer seulement la base, puis restaurer le dump :

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d db
docker compose -f docker-compose.prod.yml --env-file .env.production cp evagri_neon.dump db:/tmp/evagri.dump
docker compose -f docker-compose.prod.yml --env-file .env.production exec db \
  pg_restore -U evagri -d evagri --no-owner --no-acl /tmp/evagri.dump
```

Le dump contient la table `_prisma_migrations` : `migrate deploy` ne rejouera rien.
Ne pas lancer le seed dans ce cas.

**B. Base neuve sans données (test)**

Le seed crée l'organisation EVAGRI, les typologies, les municipalités et les champs. À lancer une seule fois :

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --entrypoint "" migrate npx tsx prisma/seed.ts
```

Le seed crée l'organisation `90a5866e-06e5-46ce-9941-56582b8ca15c` (ou celle de `SEED_ORGANISATION_ID`). Mettre cette même valeur dans `DEFAULT_ORGANISATION_ID` du `.env.production`, sinon l'application ne verra pas les données.

## 4. Démarrage

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.production ps
curl -s https://whc.ca/api/health     # attendu : {"status":"ok"}
```

Le service `migrate` applique les migrations à chaque `up` (sans effet si rien n'est nouveau), puis `app` démarre.

## 5. Mises à jour

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Avant une mise à jour importante : `sh deploy/backup.sh`.

## 6. Sauvegardes

`deploy/backup.sh` fait un dump PostgreSQL et une archive du volume `uploads` (PDF d'actes), garde 14 jours localement, et envoie sur le stockage objet OVH si l'AWS CLI est installée.

Cron quotidien (root) :

```
30 3 * * * cd /home/<utilisateur>/evagri/app && sh deploy/backup.sh >> /var/log/evagri-backup.log 2>&1
```

Tester une restauration au moins une fois avant la mise en service.

## 7. Dépannage

- Logs : `docker compose -f docker-compose.prod.yml --env-file .env.production logs -f app`
- Build bloqué ou tué (mémoire) : vérifier le swap (`free -h`).
- Certificat absent : vérifier le DNS, puis `logs caddy`.
- Connexion impossible après HTTPS : `AUTH_URL` doit être `https://whc.ca`.

## 8. Import automatique hebdomadaire

Le fichier Excel est déposé dans `IMPORT_HOST_DIR` (par défaut `/srv/evagri/imports`), monté en lecture seule dans l'application sur `/app/imports`. La fréquence, le jour, l'heure et le dossier se règlent dans la page **Administration > Import** (zone configuration). Le cron de l'hôte ne fait que déclencher la vérification toutes les 15 minutes.

```bash
sudo mkdir -p /srv/evagri/imports
sudo chmod 755 /srv/evagri/imports      # le conteneur lit les fichiers en tant qu'utilisateur 1001
# Secret partagé avec le conteneur : même valeur que CRON_SECRET dans .env.production
sudo mkdir -p /etc/evagri
echo "CRON_SECRET=<la valeur de CRON_SECRET>" | sudo tee /etc/evagri/cron.env >/dev/null
sudo chmod 600 /etc/evagri/cron.env
```

Crontab de root (`sudo crontab -e`) :

```
*/15 * * * * . /etc/evagri/cron.env && curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://whc.ca/api/cron/import-automatique >> /var/log/evagri-import.log 2>&1
```

Le déclenchement répond `{"ok":true,"resultats":[...]}`. Un fichier déjà importé n'est pas réimporté ; un fichier qui casse à l'import n'est pas réessayé toutes les 15 minutes : il faut le remplacer par une version corrigée. Test manuel : la même commande `curl`, puis la page Import affiche la dernière exécution.

