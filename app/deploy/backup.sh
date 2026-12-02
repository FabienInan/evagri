#!/bin/sh
# Sauvegarde de la base et des PDF d'actes, à lancer depuis le dossier app/ sur le VPS.
#   sh deploy/backup.sh          (en compte normal : demande sudo pour l'archive des PDF)
#   root crontab : sh deploy/backup.sh (sans sudo)
# Seule la sauvegarde du jour est gardée dans /var/backups/evagri. Si l'AWS CLI est installée et S3_BUCKET défini,
# une copie part aussi sur le stockage objet OVH.
#
# Pas de conteneur pour l'archive : sur le VPS LXC, lancer un conteneur (docker run) échoue faute de clés
# noyau disponibles. On lit donc directement le dossier du volume Docker.
set -eu

COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.production"
DEST="${BACKUP_DIR:-/var/backups/evagri}"
STAMP=$(date +%Y%m%d_%H%M%S)

SUDO=""
if [ "$(id -u)" -ne 0 ]; then SUDO="sudo"; fi

$SUDO mkdir -p "$DEST"
$SUDO chown "$(id -u):$(id -g)" "$DEST"

# Dump de la base (pg_dump dans le conteneur db déjà démarré)
$COMPOSE exec -T db pg_dump -U evagri -d evagri --no-owner --no-acl | gzip > "$DEST/evagri_db_$STAMP.sql.gz"

# Les PDF d'actes ne sont pas dans la base : archive du volume uploads, lu sur l'hôte.
MOUNT=$(docker volume inspect evagri_uploads --format '{{.Mountpoint}}')
$SUDO tar czf "$DEST/evagri_uploads_$STAMP.tar.gz" -C "$MOUNT" .
$SUDO chown "$(id -u):$(id -g)" "$DEST"/evagri_*_"$STAMP".*

if command -v aws >/dev/null 2>&1 && [ -n "${S3_BUCKET:-}" ]; then
  . ./.env.production
  for f in "$DEST"/evagri_*_"$STAMP".*; do
    aws s3 cp "$f" "s3://$S3_BUCKET/backups/" --endpoint-url="$S3_ENDPOINT"
  done
fi

# Ne garder que la sauvegarde du jour. Les anciennes ne sont supprimées qu'après contrôle de la nouvelle
# (set -e arrête le script avant cette étape si un contrôle ou un envoi échoue).
gzip -t "$DEST/evagri_db_$STAMP.sql.gz"
tar -tzf "$DEST/evagri_uploads_$STAMP.tar.gz" >/dev/null
find "$DEST" -maxdepth 1 -name 'evagri_*' ! -name "*_$STAMP.*" -delete

echo "Sauvegarde terminée : $DEST ($STAMP)"
