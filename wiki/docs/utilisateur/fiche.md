# Analyser une transaction (fiche)

La **fiche** regroupe les données d'un acte et les champs à compléter pour l'analyse.

![Fiche de transaction](images/fiche-transaction.png)

## Organisation de la fiche

- **En-tête** : numéro d'inscription, statut, numéro de lot et les boutons d'action.
- **Données de l'acte** : valeurs importées (vendeur, acheteur, prix, lots, MRC, municipalité, superficie, coordonnées). Ces valeurs sont en lecture seule.
- **Champs à enrichir** : champs que vous complétez. Certains se calculent automatiquement à partir d'autres valeurs.
- **Indicateurs** (colonne de droite) : taux global, taux résiduels et autres indicateurs calculés. Ils se mettent à jour quand vous modifiez une valeur.

Un tiret (—) signifie qu'une valeur manque pour calculer l'indicateur.

## Type de transaction

Le champ **Type de transaction**, marqué d'un astérisque, doit être renseigné pour finaliser l'analyse.

## Finaliser l'analyse

1. Complétez les champs à enrichir.
2. Cliquez sur **Finaliser**, puis confirmez : la transaction passe à **Analysée** si toutes les règles sont respectées.
3. EVAGRI vérifie les données :
    - les **erreurs** bloquent l'opération : corrigez la valeur indiquée ;
    - les **avertissements** ne bloquent pas, mais EVAGRI demande une confirmation. Si la valeur est correcte, cliquez sur **Forcer et finaliser**. Sinon, corrigez-la.

Lorsque vous passez une transaction à **Analysée**, EVAGRI enregistre votre nom comme **contributeur**.

## Rouvrir une transaction analysée

Le bouton **Rouvrir** remet la transaction en cours d'analyse pour la corriger. Le contributeur de la première analyse reste consultable.

## Ajouter au panier

Le bouton **Ajouter au panier** met la transaction dans un panier de comparables (voir [Dossiers et paniers](dossiers-paniers.md)).

## Historique

Le bouton **Historique** affiche les modifications de la transaction : quel champ a changé, quand et par qui.
