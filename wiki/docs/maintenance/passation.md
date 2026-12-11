## ✋ Checklist de passation de poste

### Une semaine avant le départ

- [ ] **Clés PGP Evagri** : Vérifier au moins 6 mois avant expiration
  ```bash
  sudo -u efxsync -H gpg --list-keys --with-colons | grep "^pub" | grep "Evagri"
  ```

- [ ] **Clés SSH Evagri** : Moins de 18 mois d'âge
  ```bash
  sudo ls -la /srv/efx/.ssh/efx_*.pub
  ```

- [ ] **Exporter clés privées PGP au coffre** (sauvegarde + chiffrement)
  ```bash
  sudo -u efxsync -H gpg --armor --export-secret-keys "Evagri EFX UAT" > backup.asc
  sudo -u efxsync -H gpg --armor --export-secret-keys "Evagri EFX PRD" > backup.asc
  ```

- [ ] **Calendrier Evagri à jour** :
  - PGP Evagri UAT : 14 novembre 2027
  - PGP Evagri PRD : 14 novembre 2027
  - SSH Evagri : 14 novembre 2028
  - PGP Équifax : 15 mars 2027

- [ ] **Coffre à jour** :
  - Clés PGP privées exportées
  - Phrases de passe sauvegardées
  - Certificats de révocation archivés

### Le jour de la passation

- [ ] **Successeur peut SSH** : `ssh [name]@23.27.253.137`
- [ ] **Successeur a accès coffre** : Dossier "Infra Équifax"
- [ ] **Successeur a accès calendrier partagé** : Notifications des expirations
- [ ] **Test d'exécution** :
  ```bash
  sudo systemctl start efx-pull@prd.service
  sleep 10
  sudo tail -n 20 /srv/efx/logs/pull-prd.log
  # Doit se terminer par "=== Fin ===" sans "ERREUR"
  ```

- [ ] **Alerte email teste** :
  ```bash
  printf 'Subject: Test\n\nOK\n' | sudo -u efxsync -H msmtp info@evagri.ca
  ```

- [ ] **Ce guide est à jour** : Et accessible au successeur
- [ ] **Équifax informée** : Envoyer liste des administrateurs
  ```
  Sujet : [Évagri] Changement administrateur systèmes
  → Envoyer à : oleksandr.honcharov@equifax.com, CAN.IT.MFTSupport@equifax.com
  ```

### Après le départ

- [ ] **Tests sans ancien admin** : Encore réussis
- [ ] **Alerte email arrive** : À la boîte générique
- [ ] **Ancien admin retiré** : SSH, sudoers, calendrier partagé
- [ ] **Mot de passe root changé** : Et coffrée
- [ ] **Mot de passe hébergeur changé** : Et transféré à Evagri
