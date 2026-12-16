import { PrismaClient } from "@prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import { IMPORTED_FIELDS } from "../src/lib/imported-fields"

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })

/** Organisation that receives the reference data. Defaults to the EVAGRI organisation; set SEED_ORGANISATION_ID for another one (for example the test organisation). */
const DEFAULT_ORGANISATION_ID = process.env.SEED_ORGANISATION_ID ?? "90a5866e-06e5-46ce-9941-56582b8ca15c"

/** Types de transaction applicables par défaut : un champ sans type ne peut pas être enregistré dans l'admin. */
const TOUS_TYPES = ["TERRES_CULTIVEES", "TERRES_BOISEES", "FERME", "NON_CATEGORISE"]

async function main() {
  let org = await prisma.organisation.findUnique({ where: { id: DEFAULT_ORGANISATION_ID } })
  if (!org) {
    org = await prisma.organisation.create({
      data: { id: DEFAULT_ORGANISATION_ID, nom: "EVAGRI" },
    })
    console.log("Created default organisation:", org.id)
  }

  const typologies = [
    { code: "TERRES_CULTIVEES", nom: "Terres cultivées", ordre: 1 },
    { code: "TERRES_BOISEES", nom: "Terres boisées", ordre: 2 },
    { code: "FERME", nom: "Ferme", ordre: 5 },
    { code: "NON_CATEGORISE", nom: "Non catégorisé", ordre: 6 },
  ]

  for (const t of typologies) {
    await prisma.typologie.upsert({
      where: { organisationId_code: { organisationId: org.id, code: t.code } },
      update: {},
      create: { organisationId: org.id, ...t, estFeuille: true },
    })
  }

  const villes = [
    { nomMunicipalite: "Drummondville", mrc: "Drummond", regionAdministrative: "Centre-du-Québec" },
    { nomMunicipalite: "Victoriaville", mrc: "Arthabaska", regionAdministrative: "Centre-du-Québec" },
    { nomMunicipalite: "Nicolet", mrc: "Nicolet-Yamaska", regionAdministrative: "Centre-du-Québec" },
  ]

  for (const v of villes) {
    await prisma.municipalite.upsert({
      where: { organisationId_nomMunicipalite: { organisationId: org.id, nomMunicipalite: v.nomMunicipalite } },
      update: {},
      create: { organisationId: org.id, ...v },
    })
  }

  for (const [index, f] of IMPORTED_FIELDS.entries()) {
    await prisma.champ.upsert({
      where: { organisationId_codeMachine: { organisationId: org.id, codeMachine: f.code } },
      update: {
        nature: "IMPORTE",
        estLectureSeule: true,
        typeFiltreRecommande: f.typeFiltreRecommande,
        entetesImport: f.entetesImport,
        applicableATypes: TOUS_TYPES,
      },
      create: {
        organisationId: org.id,
        codeMachine: f.code,
        nomAffichage: f.label,
        typeDonnees: f.typeDonnees,
        typeFiltreRecommande: f.typeFiltreRecommande,
        nature: "IMPORTE",
        unite: f.numeric ? (f.code.startsWith("superficie") ? "ha" : f.code === "prix_vente" ? "$" : "°") : "N/A",
        entetesImport: f.entetesImport,
        applicableATypes: TOUS_TYPES,
        ordreAffichage: index,
        estAffiche: true,
        estLectureSeule: true,
      },
    })
  }

  const typeTransaction = await prisma.champ.upsert({
    where: { organisationId_codeMachine: { organisationId: org.id, codeMachine: "typeTransaction" } },
    update: {
      optionsListe: [
        "Terres cultivées",
        "Terres boisées",
        "Ferme",
        "Non catégorisé",
      ],
    },
    create: {
      organisationId: org.id,
      codeMachine: "typeTransaction",
      nomAffichage: "Type de transaction",
      typeDonnees: "LISTE",
      nature: "SAISISSABLE",
      unite: "N/A",
      applicableATypes: [],
      estLectureSeule: false,
      optionsListe: [
        "Terres cultivées",
        "Terres boisées",
        "Ferme",
        "Non catégorisé",
      ],
    },
  })

  // Indicateurs calculés (§7.8.1). nature = CALCULE, est_modifiable = false (dérivé de la nature, §6.5).
  // Les identifiants de la règle sont résolus par le calculateur (lib/calculator.ts) : code_machine enrichi
  // d'abord, puis champ source. Ils sont traduits vers les codes réels produits par l'import
  // (buildCodeMachine : accents supprimés, suffixe d'unité conservé) et vers les codes sources
  // (transaction-source-fields.ts). Les paramètres d'évaluation propres au Dossier (§7.8.2 :
  // taux_boise_ref, taux_cultive_ref, valeur_batiments, valeur_maison, valeur_terrain_residentiel) et les
  // champs sans code réel (superficie_feuillu) restent littéraux : ils valent null
  // (affichage « — ») tant qu'aucun champ correspondant n'existe. Les indicateurs « (%) » multiplient par
  // 100, sinon l'arrondi entier (§7.5.4/§7.8.1) ramènerait toute fraction à 0.

  const indicateurs = [
    { codeMachine: "taux_global", nomAffichage: "Taux global", unite: "$/ha", ordreAffichage: 10, applicableATypes: TOUS_TYPES,
      regleCalcul: "prix_vente / superficie_totale_hectare" },
    { codeMachine: "taux_residuel_cultive", nomAffichage: "Taux résiduel cultivé", unite: "$/ha", ordreAffichage: 11, applicableATypes: ["TERRES_CULTIVEES"],
      regleCalcul: "(prix_vente - superficie_boise_ha * taux_boise_ref - valeur_batiments - valeur_maison - valeur_terrain_residentiel) / superficie_cultive_ha" },
    { codeMachine: "taux_residuel_boisee", nomAffichage: "Taux résiduel boisée", unite: "$/ha", ordreAffichage: 12, applicableATypes: ["TERRES_BOISEES"],
      regleCalcul: "(prix_vente - superficie_cultive_ha * taux_cultive_ref - valeur_batiments - valeur_maison - valeur_terrain_residentiel) / superficie_boise_ha" },
    { codeMachine: "terres_drainees", nomAffichage: "Terres drainées", unite: "%", ordreAffichage: 14, applicableATypes: ["TERRES_CULTIVEES"],
      regleCalcul: "superficie_draine_ha * 100 / superficie_cultive_ha" },
    { codeMachine: "peuplement_feuillu", nomAffichage: "Peuplement feuillu", unite: "%", ordreAffichage: 15, applicableATypes: ["TERRES_BOISEES"],
      regleCalcul: "superficie_feuillu * 100 / superficie_boise_ha" },
    { codeMachine: "zones_humides_potentielles", nomAffichage: "Zones humides potentielles", unite: "%", ordreAffichage: 16, applicableATypes: ["TERRES_BOISEES"],
      regleCalcul: "zones_humides_ha * 100 / superficie_boise_ha" },
  ]

  for (const c of indicateurs) {
    await prisma.champ.upsert({
      where: { organisationId_codeMachine: { organisationId: org.id, codeMachine: c.codeMachine } },
      update: { regleCalcul: c.regleCalcul, applicableATypes: c.applicableATypes },
      create: {
        organisationId: org.id,
        codeMachine: c.codeMachine,
        nomAffichage: c.nomAffichage,
        typeDonnees: "ENTIER",
        nature: "CALCULE",
        unite: c.unite,
        regleCalcul: c.regleCalcul,
        applicableATypes: c.applicableATypes,
        ordreAffichage: c.ordreAffichage,
      },
    })
  }

  // Champs saisis par l'évaluateur, référencés par les règles ci-dessus mais absents de la base.
  // Les 5 paramètres d'évaluation par Dossier du §7.8.2 (taux_boise_ref, taux_cultive_ref,
  // valeur_batiments, valeur_maison, valeur_terrain_residentiel) sont provisoirement seedés comme champs
  // saisissables par transaction, en attendant l'implémentation de l'Analyse de Dossier (§7.8.2).
  const champsIndicateurs = [
    { codeMachine: "taux_boise_ref", nomAffichage: "Taux boisé de référence", unite: "$/ha", ordreAffichage: 20 },
    { codeMachine: "taux_cultive_ref", nomAffichage: "Taux cultivé de référence", unite: "$/ha", ordreAffichage: 21 },
    { codeMachine: "valeur_batiments", nomAffichage: "Valeur bâtiments", unite: "$", ordreAffichage: 22 },
    { codeMachine: "valeur_maison", nomAffichage: "Valeur maison", unite: "$", ordreAffichage: 23 },
    { codeMachine: "valeur_terrain_residentiel", nomAffichage: "Valeur terrain résidentiel", unite: "$", ordreAffichage: 24 },
    { codeMachine: "superficie_feuillu", nomAffichage: "Superficie feuillu", unite: "ha", ordreAffichage: 26 },
  ]

  for (const c of champsIndicateurs) {
    await prisma.champ.upsert({
      where: { organisationId_codeMachine: { organisationId: org.id, codeMachine: c.codeMachine } },
      update: {},
      create: {
        organisationId: org.id,
        ...c,
        typeDonnees: "DECIMAL",
        nature: "SAISISSABLE",
        applicableATypes: TOUS_TYPES,
        estLectureSeule: false,
      },
    })
  }

  // Champs enrichissables issus de l'export JLR (CSV) : valeurs foncières, période d'évaluation, bâtiment et activité.
  // Les codes reprennent les clés produites par le parseur CSV (csv-evagri.parser.ts). Non obligatoires : une valeur
  // absente de la source ne bloque pas la fiche. Modifiables par l'évaluateur, communs à tous les imports.
  const champsJlr: { codeMachine: string; nomAffichage: string; typeDonnees: "DECIMAL" | "ENTIER" | "TEXTE"; unite: string; ordreAffichage: number }[] = [
    { codeMachine: "valeur_fonciere_batiment", nomAffichage: "Valeur foncière bâtiment", typeDonnees: "DECIMAL", unite: "$", ordreAffichage: 30 },
    { codeMachine: "valeur_fonciere_terrain", nomAffichage: "Valeur foncière terrain", typeDonnees: "DECIMAL", unite: "$", ordreAffichage: 31 },
    { codeMachine: "valeur_fonciere_totale", nomAffichage: "Valeur foncière totale", typeDonnees: "DECIMAL", unite: "$", ordreAffichage: 32 },
    { codeMachine: "periode_evaluation", nomAffichage: "Période d'évaluation", typeDonnees: "TEXTE", unite: "N/A", ordreAffichage: 33 },
    { codeMachine: "superficie_batiment_m2", nomAffichage: "Superficie bâtiment", typeDonnees: "DECIMAL", unite: "m²", ordreAffichage: 34 },
    { codeMachine: "nombre_etages", nomAffichage: "Nombre d'étages", typeDonnees: "ENTIER", unite: "N/A", ordreAffichage: 35 },
    { codeMachine: "nombre_logements", nomAffichage: "Nombre de logements", typeDonnees: "ENTIER", unite: "N/A", ordreAffichage: 36 },
    { codeMachine: "categorie_batiment_code", nomAffichage: "Code de catégorie du bâtiment", typeDonnees: "TEXTE", unite: "N/A", ordreAffichage: 37 },
    { codeMachine: "activite_code", nomAffichage: "Activité (code CUBF)", typeDonnees: "TEXTE", unite: "N/A", ordreAffichage: 38 },
    { codeMachine: "activite_nom", nomAffichage: "Activité (libellé)", typeDonnees: "TEXTE", unite: "N/A", ordreAffichage: 39 },
  ]

  for (const c of champsJlr) {
    await prisma.champ.upsert({
      where: { organisationId_codeMachine: { organisationId: org.id, codeMachine: c.codeMachine } },
      update: {},
      create: {
        organisationId: org.id,
        ...c,
        nature: "SAISISSABLE",
        applicableATypes: TOUS_TYPES,
        estLectureSeule: false,
        estObligatoire: false,
      },
    })
  }

  // Identifiers are generated: fixed ones would collide across organisations (primary key is global).
  const filtreType = {
    nomFiltre: "Type de transaction",
    typeFiltre: "LISTE" as const,
    operateursDisponibles: ["="],
    ordreAffichage: 0,
    estActif: true,
  }
  const existant = await prisma.filtreRecherche.findFirst({
    where: { organisationId: org.id, champId: typeTransaction.id },
  })
  if (existant) {
    await prisma.filtreRecherche.update({ where: { id: existant.id }, data: filtreType })
  } else {
    await prisma.filtreRecherche.create({
      data: { ...filtreType, organisationId: org.id, champId: typeTransaction.id, applicableATypes: [] },
    })
  }

  await prisma.filtreRecherche.upsert({
    where: { organisationId_codeMachine: { organisationId: org.id, codeMachine: "statut" } },
    update: {
      nomFiltre: "Statut d'analyse",
      typeFiltre: "LISTE",
      operateursDisponibles: ["="],
      ordreAffichage: 1,
      estActif: true,
    },
    create: {
      organisationId: org.id,
      codeMachine: "statut",
      nomFiltre: "Statut d'analyse",
      typeFiltre: "LISTE",
      operateursDisponibles: ["="],
      ordreAffichage: 1,
      estActif: true,
      applicableATypes: [],
    },
  })

  // Aucune disposition n'est enregistrée : getEffectiveFicheLayout propose alors la disposition par
  // défaut (section des champs importés + section « Champs à enrichir »), que l'admin peut modifier.
  // Écrire une disposition ici la ferait passer pour un choix explicite et désactiverait ce défaut.

  console.log("Seed completed.")
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
