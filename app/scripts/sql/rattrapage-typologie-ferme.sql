-- Rattrapage du type « Ferme » (import Excel) pour l'organisation EVAGRI.
--
-- Règle (src/lib/typologie-ligne.ts) : une ligne dont la colonne Maison / Maison(s) est renseignée est une
-- transaction de type Ferme. L'import ignore les lignes déjà présentes (numéro + date), donc les transactions
-- importées avant cette règle gardent leur ancien type : ce script les corrige.
--
-- Source : « Bases de données terres et bois _ 4 dec_normalise.xlsx », feuilles Bois et Terre.
-- Idempotent : relançable sans effet supplémentaire.
--
-- Lancement : psql "$DATABASE_URL" -f scripts/sql/rattrapage-typologie-ferme.sql
-- Le script ne valide qu'à la fin (COMMIT) ; les compteurs affichés avant commit servent de contrôle.

BEGIN;

CREATE TEMP TABLE numeros_ferme (numero text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO numeros_ferme (numero) VALUES
  ('26211099'),
  ('26340830'),
  ('26427913'),
  ('26889712'),
  ('26906458'),
  ('27681605'),
  ('27897314'),
  ('28029579'),
  ('28258278'),
  ('28271212'),
  ('28496638'),
  ('28646124'),
  ('28657907'),
  ('28844747'),
  ('28872223'),
  ('29094597'),
  ('29155868'),
  ('29223130'),
  ('29298064'),
  ('29433533'),
  ('29440692'),
  ('29470331'),
  ('29537293'),
  ('29683484'),
  ('29698237'),
  ('29719528'),
  ('29721534'),
  ('29772310');

-- Organisation EVAGRI, champs et libellé du type Ferme.
CREATE TEMP TABLE contexte ON COMMIT DROP AS
SELECT
  '90a5866e-06e5-46ce-9941-56582b8ca15c'::text AS organisation_id,
  (SELECT c.id FROM champ c WHERE c.id_organisation = '90a5866e-06e5-46ce-9941-56582b8ca15c'
     AND c.code_machine = 'typeTransaction') AS champ_type_id,
  (SELECT c.id FROM champ c WHERE c.id_organisation = '90a5866e-06e5-46ce-9941-56582b8ca15c'
     AND c.code_machine = 'numero_inscription') AS champ_numero_id,
  (SELECT t.nom FROM typologie t WHERE t.id_organisation = '90a5866e-06e5-46ce-9941-56582b8ca15c'
     AND t.code = 'FERME') AS nom_ferme;

-- Transactions visées : numéro d'inscription présent dans le fichier.
CREATE TEMP TABLE transactions_ferme ON COMMIT DROP AS
SELECT DISTINCT t.id AS transaction_id
FROM transaction t
JOIN valeur_champ v ON v.id_transaction = t.id
JOIN contexte ctx ON ctx.champ_numero_id = v.id_champ
JOIN numeros_ferme n ON n.numero = v.valeur_texte
WHERE t.id_organisation = ctx.organisation_id;

-- Contrôle avant écriture.
SELECT
  (SELECT count(*) FROM numeros_ferme) AS numeros_dans_fichier,
  (SELECT count(*) FROM transactions_ferme) AS transactions_trouvees,
  (SELECT count(*) FROM transactions_ferme f
     JOIN valeur_champ v ON v.id_transaction = f.transaction_id
     JOIN contexte ctx ON ctx.champ_type_id = v.id_champ
     WHERE v.valeur_texte = ctx.nom_ferme) AS deja_ferme;

-- Écriture : crée ou remplace la valeur du champ « Type de transaction ».
INSERT INTO valeur_champ (id, id_transaction, id_champ, valeur_texte, valeur_texte_multiple, date_modification)
SELECT gen_random_uuid(), f.transaction_id, ctx.champ_type_id, ctx.nom_ferme, '{}', now()
FROM transactions_ferme f
CROSS JOIN contexte ctx
ON CONFLICT (id_transaction, id_champ)
DO UPDATE SET valeur_texte = EXCLUDED.valeur_texte, date_modification = now();

-- Contrôle après écriture : toutes les transactions visées sont de type Ferme.
SELECT
  (SELECT count(*) FROM transactions_ferme f
     JOIN valeur_champ v ON v.id_transaction = f.transaction_id
     JOIN contexte ctx ON ctx.champ_type_id = v.id_champ
     WHERE v.valeur_texte = ctx.nom_ferme) AS ferme_apres,
  (SELECT count(*) FROM transactions_ferme) AS attendues;

COMMIT;
