-- Suppression logique des dossiers et des paniers : un élément supprimé reste en base et peut être restauré.

-- AlterTable
ALTER TABLE "dossier" ADD COLUMN "date_suppression" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "panier" ADD COLUMN "actif" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "date_suppression" TIMESTAMP(3);
