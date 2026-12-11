## Calendrier de renouvellement des clés

### Clés PGP Evagri (renouvellement annuel)

**Créées le** : 14 novembre 2026  
**Expirent le** : 14 novembre 2027  
**Alerte du système** : 60 jours avant (16 septembre 2027)

**Procédure quand l'alerte arrive** :

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
cd /srv/efx

# Prolonger la clé PRD (primaire + sous-clé)
FPR=$(gpg --with-colons --list-keys "Evagri EFX PRD" | awk -F: '/^fpr/ {print $10; exit}')
gpg --pinentry-mode loopback --passphrase-file /srv/efx/.gpg-pass-prd --quick-set-expire "$FPR" 1y
gpg --pinentry-mode loopback --passphrase-file /srv/efx/.gpg-pass-prd --quick-set-expire "$FPR" 1y '*'

# Prolonger la clé UAT (même jour)
FPR=$(gpg --with-colons --list-keys "Evagri EFX UAT" | awk -F: '/^fpr/ {print $10; exit}')
gpg --pinentry-mode loopback --passphrase-file /srv/efx/.gpg-pass-uat --quick-set-expire "$FPR" 1y
gpg --pinentry-mode loopback --passphrase-file /srv/efx/.gpg-pass-uat --quick-set-expire "$FPR" 1y '*'

# Exporter
gpg --armor --export "Evagri EFX PRD" > /srv/efx/keys/evagri_efx_prd.asc
gpg --armor --export "Evagri EFX UAT" > /srv/efx/keys/evagri_efx_uat.asc

# Vérifier
gpg --list-keys --with-colons | grep "^pub" | grep "Evagri"

exit
EOF

# Envoyer à Équifax
sudo cat /srv/efx/keys/evagri_efx_prd.asc
sudo cat /srv/efx/keys/evagri_efx_uat.asc
```

**Email à Équifax** :
```
Sujet : [Évagri] Renouvellement clés PGP - Calendrier annuel

Bonjour,

Nous renouvellons nos clés PGP comme prévu annuellement.

Nouvelles clés (valides jusqu'au 14 novembre 2028) :

UAT : [copier evagri_efx_uat.asc]
PRD : [copier evagri_efx_prd.asc]

Les anciennes clés restent fonctionnelles pendant la transition.

Merci,
Équipe Infra Évagri
```

---

### Clés SSH Evagri (rotation tous les 2 ans)

**Créées le** : 14 novembre 2026  
**Renouvellement** : 14 novembre 2028

**Processus (60 jours avant)** :

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
cd /srv/efx/.ssh

# Générer les nouvelles clés
ssh-keygen -t ed25519 -N "" -f efx_uat_new -C "evagri-efx-uat-$(date +%Y%m%d)"
ssh-keygen -t ed25519 -N "" -f efx_prd_new -C "evagri-efx-prd-$(date +%Y%m%d)"

# Afficher les clés publiques
echo "=== UAT ===" 
cat efx_uat_new.pub

echo ""
echo "=== PRD ===" 
cat efx_prd_new.pub

exit
EOF
```

**Email à Équifax** (sujet : "[Évagri] Nouvelles clés SSH - Renouvellement planifié") :
```
Bonjour,

Nous procédons au renouvellement planifié de nos clés SSH.

Nouvelles clés publiques :

UAT : [copier efx_uat_new.pub]
PRD : [copier efx_prd_new.pub]

Nous attendons votre confirmation avant d'activer les nouvelles clés.

Merci,
Équipe Infra Évagri
```

**Quand Équifax confirme** :

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
cd /srv/efx/.ssh

# Archiver les anciennes
mv efx_uat efx_uat.2026
mv efx_prd efx_prd.2026

# Activer les nouvelles
mv efx_uat_new efx_uat
mv efx_prd_new efx_prd

# Tester
echo 'ls -l outbox' | sftp -b - efx-uat
echo 'ls -l outbox' | sftp -b - efx-prd

# Si succès, supprimer les anciennes
rm efx_uat.2026 efx_prd.2026

exit
EOF
```

---

### Clés PGP Équifax (expiration : 15 mars 2027)

Équifax envoie une nouvelle clé 90 jours avant expiration (mi-décembre 2026).

```bash
ssh admin@VPS_IP

# Recevoir la nouvelle clé via email d'Équifax
# La sauvegarder comme : /tmp/equifax_prd_NEW.asc

# Copier et importer
sudo cp /tmp/equifax_prd_NEW.asc /srv/efx/keys/
sudo chown efxsync:efxsync /srv/efx/keys/equifax_prd_NEW.asc

## Sauvegarde mensuelle des clés

```bash
ssh admin@23.27.253.137

# Exporter les clés privées PGP (PROTÉGÉES AVEC PASSPHRASE)
sudo -u efxsync -H bash << 'EOF'
cd /srv/efx
gpg --armor --export-secret-keys "Evagri EFX UAT" > keys_backup_uat_private.asc
gpg --armor --export-secret-keys "Evagri EFX PRD" > keys_backup_prd_private.asc
chmod 600 keys_backup_*.asc
exit
EOF

# Récupérer
scp admin@23.27.253.137:/srv/efx/keys_backup_*.asc .

# Vérifier et envoyer au coffre Évagri
# ⚠️ ENSUITE SUPPRIMER DES FICHIERS LOCAUX
ssh admin@23.27.253.137 'sudo rm -f /srv/efx/keys_backup_*.asc'
```

## Vérification : Voir l'état des clés

```bash
ssh admin@23.27.253.137

# Clés PGP Evagri
sudo -u efxsync -H gpg --list-keys --with-colons | grep "^pub" | grep "Evagri"

# Clés SSH Evagri
sudo ls -la /srv/efx/.ssh/efx_*.pub

# Clés PGP Équifax
sudo -u efxsync -H gpg --list-keys equifax
```
