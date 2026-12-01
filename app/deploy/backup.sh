#!/bin/sh
# Sauvegarde de la base et des PDF d'actes, à lancer depuis le dossier app/ sur le VPS (ex. cron quotidien).
#   sh deploy/backup.sh
# Les dumps sont gardés 14 jours dans /var/backups/evagri. Si l'AWS CLI est installée et S3_BUCKET défini,
# une copie part aussi sur le stockage objet OVH.
set -eu

COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.production"
DEST="${BACKUP_DIR:-/var/backups/evagri}"
STAMP=$(date +%Y%m%d_%H%M%S)
mkdir -p "$DEST"

$COMPOSE exec -T db pg_dump -U evagri -d evagri --no-owner --no-acl | gzip > "$DEST/evagri_db_$STAMP.sql.gz"

# Les PDF d'actes ne sont pas dans la base : on archive le volume uploads.
docker run --rm -v evagri_uploads:/data:ro -v "$DEST":/backup alpine \
  tar czf "/backup/evagri_uploads_$STAMP.tar.gz" -C /data .

find "$DEST" -name 'evagri_*' -mtime +14 -delete

if command -v aws >/dev/null 2>&1 && [ -n "${S3_BUCKET:-}" ]; then
  . ./.env.production
  for f in "$DEST"/evagri_*_"$STAMP".*; do
    aws s3 cp "$f" "s3://$S3_BUCKET/backups/" --endpoint-url="$S3_ENDPOINT"
  done
fi

echo "Sauvegarde terminée : $DEST ($STAMP)"
