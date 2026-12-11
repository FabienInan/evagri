# Wiki Opérationnel Évagri - Équifax TP Pull

## ✅ Wiki COMPLET avec tous les détails

Le guide opérationnel est **INTÉGRALEMENT** inclus dans le wiki.

### 📄 Guide Équifax TP Pull

```
docs/maintenance/equifax-tp-pull.md (26 KB, 1100+ lignes)
```

**TOUT** est dedans :
- Étapes 1-10 : Configuration serveur (complète)
- Étapes 11-13 : Automation et alerts (complète)
- Renouvellements, passation, dépannage
- Secrets et coffre
- Aucun abrégé, aucun "voir ailleurs"

### 📋 Autres sections

- `maintenance/renouvellement-cles.md` : Calendrier et procédures
- `maintenance/passation.md` : Checklist complète
- `maintenance/depannage.md` : Dépannage courant
- `app/` : API, déploiement, troubleshooting (à remplir)
- `about.md` : Contacts et infos

---

## 🚀 Installation

### 1. Télécharge et décompresse

```bash
unzip wiki-evagri-final.zip
cd wiki-evagri-final
```

### 2. Remplace sur ton Mac

```bash
rm -rf ~/Documents/evagri-wiki
mv wiki-evagri-final ~/Documents/evagri-wiki
cd ~/Documents/evagri-wiki
```

### 3. Pousse vers serveur

```bash
git add .
git commit -m "Wiki: complet avec tous les détails"
git push origin main
```

### 4. Rebuild sur serveur

```bash
ssh admin@23.27.253.137

cd /srv/docs
source venv/bin/activate
mkdocs build --clean
```

### 5. Accès

```
http://23.27.253.137/wiki/
```

---

## 📋 Structure du wiki

```
docs/
├── index.md (Accueil)
├── maintenance/
│   ├── equifax-tp-pull.md (⭐ GUIDE COMPLET)
│   ├── renouvellement-cles.md
│   ├── passation.md
│   └── depannage.md
├── app/
│   ├── api.md
│   ├── deployment.md
│   └── troubleshooting.md
└── about.md (Contacts)
```

---

## ✋ PAS D'ABRÉGÉS

Le wiki **N'EST PAS** un raccourci du guide.

**C'EST** le guide lui-même, intégralement.

---

**Dernière mise à jour** : 15 novembre 2026
