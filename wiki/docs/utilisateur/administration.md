# Administration

Cette page concerne les administrateurs. Les autres évaluateurs peuvent la passer.

## Gestion des imports

![Gestion des imports](images/admin-imports.png)

L'écran **Gestion des imports** liste les importations de données, avec pour chacune les colonnes **Total**, **Insérées**, **Ignorées** et **Erreurs**.

Une transaction déjà importée n'est pas recréée lors d'un nouvel import du même fichier : elle est comptée comme ignorée.

## Champs enrichissables

![Champs enrichissables](images/admin-champs.png)

L'écran **Champs enrichissables** définit les champs affichés sur les fiches :

- un champ **importé** correspond à une donnée de l'acte et reste en lecture seule ;
- un champ **saisissable** est rempli par l'évaluateur ;
- un champ **calculé** est obtenu à partir d'une règle arithmétique sur d'autres champs.

La liste est classée par ordre alphabétique. Le panneau de droite modifie le champ sélectionné.

## Configuration des filtres

![Configuration des filtres](images/admin-filtres.png)

L'écran **Configuration des filtres** choisit les filtres proposés dans la recherche des transactions.

- **Ajouter un filtre** : choisissez le **champ cible** et le **type de filtre**. Le filtre est disponible dès la validation.
- **Réordonner** : par défaut, la liste est classée A→Z. Le bouton **Trier : A→Z** passe en ordre manuel, où vous pouvez glisser les filtres dans l'ordre d'affichage.
- **Affichée à l'utilisateur** : désactivez l'interrupteur pour masquer un filtre sans le supprimer.

Chaque modification est enregistrée immédiatement.

## Utilisateurs

![Utilisateurs](images/admin-utilisateurs.png)

L'écran **Utilisateurs** liste les comptes de l'organisation. Pour chaque compte, vous pouvez **réinitialiser le mot de passe** et **désactiver** ou **réactiver** le compte.
