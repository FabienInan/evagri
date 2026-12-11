# Wiki EVAGRI

Site MkDocs (Material) : guide utilisateur et documentation d'exploitation de l'application.
Le wiki est compilé en mode strict et servi en statique par nginx, dans son propre conteneur Docker.

## Lancer le wiki

Depuis ce dossier (`wiki/`) :

```bash
docker compose up -d --build
```

Le wiki est alors accessible sur `http://<serveur>:8081/`.

Pour changer le port, définir `WIKI_PORT` (par exemple `WIKI_PORT=8090 docker compose up -d --build`).

Le wiki n'a pas besoin de la stack de l'application ni de ses secrets.

## Mettre à jour

```bash
git pull
docker compose up -d --build
```

## Modifier le contenu

Les pages sont dans `docs/`, la navigation est dans `mkdocs.yml`.
Pour vérifier la compilation sans Docker :

```bash
pip install mkdocs-material==9.6.*
mkdocs build --strict
```

## Structure

```
docs/
├── index.md (Accueil)
├── utilisateur/        (guide utilisateur)
├── maintenance/
│   ├── equifax-tp-pull.md
│   ├── renouvellement-cles.md
│   ├── passation.md
│   └── depannage.md
├── app/
│   ├── api.md
│   ├── deployment.md
│   └── troubleshooting.md
└── about.md (Contacts)
```
