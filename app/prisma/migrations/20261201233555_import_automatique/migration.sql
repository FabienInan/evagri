-- CreateTable
CREATE TABLE "import_automatique" (
    "id" TEXT NOT NULL,
    "id_organisation" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT false,
    "dossier" TEXT,
    "frequence" TEXT NOT NULL DEFAULT 'HEBDOMADAIRE',
    "jour_semaine" INTEGER,
    "heure" TEXT NOT NULL DEFAULT '06:00',
    "en_cours" BOOLEAN NOT NULL DEFAULT false,
    "derniere_execution" TIMESTAMP(3),
    "derniere_execution_statut" TEXT,
    "derniere_execution_message" TEXT,
    "derniere_importation_id" TEXT,
    "signature_dernier_fichier" TEXT,

    CONSTRAINT "import_automatique_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "import_automatique_id_organisation_key" ON "import_automatique"("id_organisation");

-- AddForeignKey
ALTER TABLE "import_automatique" ADD CONSTRAINT "import_automatique_id_organisation_fkey" FOREIGN KEY ("id_organisation") REFERENCES "organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
