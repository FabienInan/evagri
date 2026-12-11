## 🚨 Dépannage courant

### SFTP : "Connection refused"

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
# 1. Vérifier IPv4 statique
curl -4 https://ifconfig.me
# Doit être : 23.27.253.137

# 2. Vérifier DNS
getent hosts sftp.mft.ca.equifax.com
# Doit retourner : 147.146.255.11

# 3. Vérifier SSH config
ssh -G efx-prd | grep hostname

# 4. Teste verbose
sftp -v efx-prd << SFTP
ls -l outbox
exit
SFTP
exit
EOF

# CAUSE : IP retirée de l'allow-list Équifax
# → Contacter oleksandr.honcharov@equifax.com
```

### PGP : "No public key" ou "Bad passphrase"

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
# Vérifier les clés Équifax
gpg --list-keys equifax

# Tester le round-trip
echo "test" | gpg --encrypt --armor -r "Evagri EFX PRD" \
  | gpg --pinentry-mode loopback --passphrase-file /srv/efx/.gpg-pass-prd --decrypt

exit
EOF

# CAUSE : Clé Équifax changée
# → Attendre nouvelle clé d'Équifax (90 jours avant expiration)

# CAUSE : Passphrase corrompue
# → Restaurer /srv/efx/.gpg-pass-* depuis le coffre
```

### Fichier en .ERREUR ne se déchiffre pas

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
cd /srv/efx/prd
f=exevagripd.ventes_20261114.csv.pgp
gpg --pinentry-mode loopback --passphrase-file /srv/efx/.gpg-pass-prd \
    --output decrypted/${f%.pgp}.manual \
    --decrypt incoming/$f.ERREUR 2>&1 | head -5
exit
EOF

# Si "can't open .gpg-pass-prd" : le fichier de passphrase n'existe pas
# → Restaurer depuis le coffre

# Si "No public key" ou "bad_mdc" : fichier corrompu chez Équifax
# → Contacter CAN.IT.MFTSupport@equifax.com pour redépôt
```
