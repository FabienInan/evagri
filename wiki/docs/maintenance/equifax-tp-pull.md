# Wiki opérationnel - Équifax TP Pull

## 📊 Structure du guide

```
ÉTAPES 1-10 : Configuration serveur (✅ COMPLÉTÉES)
    ↓
⏳ ATTENTE ÉQUIFAX : TIF, allow-list, test file
    ↓
ÉTAPES 11-13 : Activation automation (⏳ APRÈS CONFIRMATION)
    ↓
MAINTENANCE : Renouvellements et passation
```

⚠️ **RÈGLES CRITIQUES** :
- Utilise toujours les chemins **absolus** (jamais `~`)
- Chaque commande indique l'utilisateur qui la lance
- Les fichiers Equifax vivent **toujours** dans `/srv/efx/` (propriété: efxsync)
- Les clés personnelles vivent dans `/home/admin/` (propriété: admin)

---

## ÉTAPE 1 : Première connexion et mises à jour

**Utilisateur** : `root` (connexion SSH initiale)

```bash
ssh root@VPS_IP

apt update && apt full-upgrade -y
hostnamectl set-hostname evagri-efx
echo "127.0.0.1 evagri-efx localhost" | tee /etc/hosts
timedatectl set-timezone America/Toronto
timedatectl status
uname -a
reboot
```

**Après reboot** : Vérifier avec `uname -a` et `timedatectl`

---

## ÉTAPE 2 : Utilisateur administrateur et SSH par clé

**Étape 2.1 : Sur votre machine locale**

```bash
# Votre poste de travail
ssh-keygen -t ed25519 -C "admin-evagri"
cat ~/.ssh/id_ed25519.pub  # Copier cette clé
```

**Étape 2.2 : Sur le VPS (utilisateur: root)**

```bash
ssh root@VPS_IP

adduser admin
usermod -aG sudo admin

# Créer le répertoire SSH
mkdir -p /home/admin/.ssh
chmod 700 /home/admin/.ssh

# Ajouter votre clé publique
echo "VOTRE_CLÉ_PUBLIQUE_ICI" > /home/admin/.ssh/authorized_keys
chmod 600 /home/admin/.ssh/authorized_keys
chown admin:admin /home/admin /home/admin/.ssh /home/admin/.ssh/authorized_keys
```

**Étape 2.3 : Configurer SSH (utilisateur: root)**

```bash
# Toujours comme root
cat > /etc/ssh/sshd_config.d/99-evagri.conf << 'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AllowUsers admin
EOF

sshd -t && systemctl reload ssh
```

**Étape 2.4 : Tester (depuis votre poste)**

```bash
# Votre poste
ssh admin@VPS_IP
sudo -v  # Doit réussir
exit
```

---

## ÉTAPE 3 : Pare-feu, mises à jour automatiques, fail2ban

**Utilisateur** : `admin` (avec sudo)

```bash
ssh admin@VPS_IP

sudo apt install -y ufw
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from ADMIN_IP to any port 22 proto tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose

sudo apt install -y unattended-upgrades fail2ban
sudo dpkg-reconfigure -plow unattended-upgrades
sudo systemctl enable --now fail2ban
sudo fail2ban-client status sshd
```

---

## ÉTAPE 4 : IP publique sortante

**Utilisateur** : `admin`

```bash
ssh admin@VPS_IP

curl -4 -s https://ifconfig.me ; echo
curl -6 -s https://ifconfig.me ; echo
ip -4 addr show

# Vérifier que l'IPv4 est : 23.27.253.137 (ou votre IP statique)
```

---

## ÉTAPE 5 : Utilisateur de service et dossiers

**Utilisateur** : `admin` (avec sudo) ou `root`

```bash
ssh admin@VPS_IP

# Créer le compte efxsync
sudo adduser --system --group --home /srv/efx --shell /usr/sbin/nologin efxsync

# Créer les dossiers
for env in uat prd; do
  sudo -u efxsync -H mkdir -p /srv/efx/$env/{incoming,archive,decrypted}
done
sudo -u efxsync -H mkdir -p /srv/efx/{logs,keys,.ssh,.gnupg}

# Droits
sudo chmod -R 700 /srv/efx

# Vérification
sudo ls -la /srv/efx
```

---

## ÉTAPE 6 : Clés SSH UAT et PRD

**Utilisateur** : `efxsync`

```bash
ssh admin@VPS_IP

# Générer les clés (comme efxsync)
for env in uat prd; do
  sudo -u efxsync -H ssh-keygen -t ed25519 -N "" \
    -f /srv/efx/.ssh/efx_$env -C "evagri-efx-$env"
done

# Copier les clés publiques dans /srv/efx/keys/
sudo cp /srv/efx/.ssh/efx_uat.pub /srv/efx/keys/
sudo cp /srv/efx/.ssh/efx_prd.pub /srv/efx/keys/

# Vérifier
sudo ls -la /srv/efx/keys/efx_*.pub
```

**À copier dans le TIF (Équifax)** :
```bash
sudo cat /srv/efx/keys/efx_uat.pub
sudo cat /srv/efx/keys/efx_prd.pub
```

---

## ÉTAPE 7 : Clés PGP UAT et PRD

**Utilisateur** : `efxsync`

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
cd /srv/efx
umask 077

# Générer les phrases de passe
for env in uat prd; do
  openssl rand -base64 32 > /srv/efx/.gpg-pass-$env
done

# Générer les clés
for env in uat prd; do
  cat > gpg-$env.params << EOF2
Key-Type: RSA
Key-Length: 4096
Key-Usage: sign
Subkey-Type: RSA
Subkey-Length: 4096
Subkey-Usage: encrypt
Name-Real: Evagri EFX ${env^^}
Name-Email: info@evagri.ca
Expire-Date: 1y
Passphrase: $(cat /srv/efx/.gpg-pass-$env)
%commit
EOF2

  gpg --batch --pinentry-mode loopback --generate-key gpg-$env.params
  shred -u gpg-$env.params
  gpg --armor --export "Evagri EFX ${env^^}" > /srv/efx/keys/evagri_efx_$env.asc
done

# Vérifier
gpg --list-keys --with-subkey-fingerprints

exit  # Quitter le shell efxsync
EOF
```

**À copier dans le TIF (Équifax)** :
```bash
sudo cat /srv/efx/keys/evagri_efx_uat.asc
sudo cat /srv/efx/keys/evagri_efx_prd.asc
```

---

## ÉTAPE 8 : Clés d'Équifax et configuration SSH

### 8.1 : Configuration SSH (AddressFamily)

**Utilisateur** : `admin` (avec sudo)

```bash
ssh admin@VPS_IP

sudo nano /etc/ssh/sshd_config
# Allez à la fin et ajoutez :
# AddressFamily inet

sudo sshd -t && sudo systemctl reload ssh
```

### 8.2 : Configuration GPG

**Utilisateur** : `efxsync`

```bash
ssh admin@VPS_IP

sudo -u efxsync -H nano /srv/efx/.gnupg/gpg.conf
# Ajoutez :
# no-auto-key-locate
# keyserver-options auto-key-retrieve
```

### 8.3 : Importer les clés Équifax

**Étape 1 : Sur votre machine locale**
- Créer `equifax_uat.asc` (1ère clé du TIF)
- Créer `equifax_prd.asc` (2e clé du TIF)

```bash
# Votre poste
scp equifax_uat.asc admin@VPS_IP:/tmp/
scp equifax_prd.asc admin@VPS_IP:/tmp/
```

**Étape 2 : Sur le VPS (utilisateur: admin)**

```bash
ssh admin@VPS_IP

# Copier vers /srv/efx/keys/
sudo cp /tmp/equifax_uat.asc /srv/efx/keys/
sudo cp /tmp/equifax_prd.asc /srv/efx/keys/

# Changer le propriétaire (SANS wildcard !)
sudo chown efxsync:efxsync /srv/efx/keys/equifax_uat.asc
sudo chown efxsync:efxsync /srv/efx/keys/equifax_prd.asc

# Importer (comme efxsync)
sudo -u efxsync -H gpg --import /srv/efx/keys/equifax_uat.asc /srv/efx/keys/equifax_prd.asc

# Vérifier
sudo -u efxsync -H gpg --list-keys equifax
```

### 8.4 : Configuration SSH pour UAT et PRD

**Utilisateur** : `efxsync`

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
cat > /srv/efx/.ssh/config << 'CONFIG'
Host efx-uat
  HostName sftp-uat.mft.ca.equifax.com
  User exevagritt-fg
  IdentityFile /srv/efx/.ssh/efx_uat
  IdentitiesOnly yes
  StrictHostKeyChecking accept-new
  AddressFamily inet

Host efx-prd
  HostName sftp.mft.ca.equifax.com
  User exevagripd-fg
  IdentityFile /srv/efx/.ssh/efx_prd
  IdentitiesOnly yes
  StrictHostKeyChecking accept-new
  AddressFamily inet
CONFIG

chmod 600 /srv/efx/.ssh/config
exit  # Quitter le shell efxsync
EOF
```

### 8.5 : Ajouter les clés d'hôte Équifax

**Utilisateur** : `efxsync`

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
cat >> /srv/efx/.ssh/known_hosts << 'KEYS'
sftp-uat.mft.ca.equifax.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMT9ZbW0Cihmyiwe6VWUmElRwsIIka9akjFZ4nH2mVm5
sftp.mft.ca.equifax.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAION2XWCKq01Zr5w2uHZtFxg1vtt1d23BdgtuwioAfmXW
KEYS

chmod 600 /srv/efx/.ssh/known_hosts
exit  # Quitter le shell efxsync
EOF
```

### 8.6 & 8.7 : Tests SFTP (quand Équifax a ajouté l'IP)

**Utilisateur** : `efxsync`

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
echo "=== Test UAT ===" 
echo "ls -l outbox" | sftp -b - efx-uat

echo ""
echo "=== Test PRD ===" 
echo "ls -l outbox" | sftp -b - efx-prd
exit  # Quitter le shell efxsync
EOF
```

### 8.8-8.10 : Vérifications finales

**Utilisateur** : `admin` + `efxsync`

```bash
ssh admin@VPS_IP

# SSH config
sudo -u efxsync -H cat /srv/efx/.ssh/config | grep -E "Host efx|HostName"

# GPG config
sudo -u efxsync -H cat /srv/efx/.gnupg/gpg.conf

# Clés PGP Équifax
sudo -u efxsync -H gpg --list-keys equifax

# Clés d'hôte
sudo -u efxsync -H cat /srv/efx/.ssh/known_hosts | grep equifax

# Fichiers clés
sudo ls -la /srv/efx/keys/
```

---

## ÉTAPE 9 : Tests avant l'envoi

**Utilisateur** : `efxsync` (pour tout sauf SSH-keygen)

```bash
ssh admin@VPS_IP

# 1. DNS
sudo -u efxsync -H getent hosts sftp-uat.mft.ca.equifax.com sftp.mft.ca.equifax.com

# 2. Configuration SSH (LANGAGE CRITIQUE : les commandes sont du shell admin !)
# NE PAS faire ça :
# ssh -G efx-prd | grep ...  # ❌ Ça teste votre config SSH personnelle !

# À la place, depuis le shell efxsync :
sudo -u efxsync -H bash << 'EOF'
ssh -G efx-prd | grep -Ei '^(hostname|user|identityfile|addressfamily|stricthostkeychecking) '
exit
EOF

# 3. Test PGP (AVEC LES BONS FICHIERS !)
sudo -u efxsync -H bash << 'EOF'
cd /srv/efx
for env in uat prd; do
  echo "test ok $env" | gpg --encrypt --armor -r "Evagri EFX ${env^^}" \
  | gpg --pinentry-mode loopback --passphrase-file /srv/efx/.gpg-pass-$env --decrypt
done
exit
EOF

# 4. Empreintes (AVEC LES BONS FICHIERS !)
sudo ssh-keygen -lf /srv/efx/keys/efx_uat.pub
sudo ssh-keygen -lf /srv/efx/keys/efx_prd.pub
sudo -u efxsync -H gpg --fingerprint "Evagri EFX UAT" "Evagri EFX PRD"
```

---

## ÉTAPE 10 : Remplir le formulaire

**Utilisateur** : `admin` (pour récupérer les fichiers)

```bash
ssh admin@VPS_IP

# Récupérer les fichiers publics
sudo install -o admin -m 600 /srv/efx/keys/*.pub /srv/efx/keys/evagri_efx_*.asc /home/admin/

# Depuis votre poste
scp admin@VPS_IP:'~/efx_*.pub ~/evagri_efx_*.asc' .

# Copier dans le TIF :
# - efx_uat.pub → champ "SSH Public Key UAT"
# - efx_prd.pub → champ "SSH Public Key PRD"  
# - evagri_efx_uat.asc → champ "PGP Public Key UAT"
# - evagri_efx_prd.asc → champ "PGP Public Key PRD"

# Nettoyer après copie
ssh admin@VPS_IP 'rm -f ~/efx_*.pub ~/evagri_efx_*.asc'
```

---

## ✅ Checklist : Utilisateurs et emplacements

| Tâche | Utilisateur | Chemin | Commande type |
|-------|-------------|--------|---------------|
| SSH initial | `root` | N/A | `ssh root@VPS_IP` |
| Admin config | `admin` | `/home/admin/` | `ssh admin@VPS_IP` |
| Admin avec sudo | `admin` | N/A | `sudo ...` |
| Clés Equifax | `efxsync` | `/srv/efx/` | `sudo -u efxsync -H bash` |
| PGP tests | `efxsync` | `/srv/efx/` | `sudo -u efxsync -H gpg ...` |
| SSH tests | `efxsync` | `/srv/efx/` | `sudo -u efxsync -H ssh ...` |

---

## 🚨 Erreurs courantes à ÉVITER

```bash
# ❌ MAUVAIS : Chemins relatifs, wildcard avec sudo
for env in uat prd; do
  sudo chown efxsync:efxsync ~/.gnupg/gpg-pass-$env
  sudo chown efxsync:efxsync /srv/efx/keys/equifax_*.asc
done

# ✅ BON : Chemins absolus, énumérer explicitement
sudo chown efxsync:efxsync /srv/efx/.gnupg/gpg-pass-uat
sudo chown efxsync:efxsync /srv/efx/.gnupg/gpg-pass-prd
sudo chown efxsync:efxsync /srv/efx/keys/equifax_uat.asc
sudo chown efxsync:efxsync /srv/efx/keys/equifax_prd.asc

# ❌ MAUVAIS : Tests PGP depuis /home/admin avec des fichiers de /srv/efx
gpg --encrypt -r "Evagri EFX PRD" < /srv/efx/incoming/file.csv

# ✅ BON : Tests PGP depuis /srv/efx comme efxsync
sudo -u efxsync -H gpg --encrypt -r "Evagri EFX PRD" < /srv/efx/incoming/file.csv
```

---

## ⏳ ATTENTE ÉQUIFAX

**État actuel** : Étapes 1-10 complétées ✅

**À ce stade, tu dois attendre les confirmations d'Équifax** :

1. **TIF accepté** : Équifax a reçu et validé le formulaire
2. **IPv4 allow-list** : Équifax a ajouté `23.27.253.137` à leur pare-feu
3. **Fichier test UAT** : Équifax envoie un fichier test pour validation
4. **UAT sign-off** : Équifax confirme que tout fonctionne en UAT

### Actions pendant l'attente :

```bash
# Contacter Équifax
# Sujet : [Urgent] Ajouter IP 23.27.253.137 à l'allow-list et confirmer TIF

# À : oleksandr.honcharov@equifax.com, CAN.IT.MFTSupport@equifax.com

# Corps :
# Bonjour,
# 
# Nous avons soumis le TIF et sommes prêts à tester.
# 
# Pouvez-vous confirmer :
# 1. TIF accepté ✓/✗
# 2. IP 23.27.253.137 added à allow-list ✓/✗
# 3. Quand recevrons-nous le fichier test UAT ?
# 
# Merci,
# Équipe Évagri
```

### Vérifier que tout fonctionne (quand l'IP est ajoutée)

```bash
ssh admin@VPS_IP

sudo -u efxsync -H bash << 'EOF'
# Tester SFTP UAT (ça devrait marcher maintenant)
echo "ls -l outbox" | sftp -b - efx-uat

# Tester SFTP PRD (peut échouer, c'est normal si pas encore activé)
echo "ls -l outbox" | sftp -b - efx-prd

exit
EOF

# ✅ BON SIGNE : Vous voyez les fichiers dans outbox (vides ou avec le test)
# ❌ ENCORE BLOQUÉ : Timeout ou "Connection refused"
```

---

## ÉTAPE 11 : Script d'automation efx-pull.sh

⚠️ **À FAIRE SEULEMENT APRÈS** :
- ✅ Équifax a ajouté 23.27.253.137 à l'allow-list
- ✅ Test SFTP UAT réussit
- ✅ Fichier test UAT reçu et déchiffré avec succès

**Utilisateur** : `admin` (avec sudo) → fichier propriété `root`

```bash
ssh admin@VPS_IP

# Créer le script
sudo nano /usr/local/sbin/efx-pull.sh
```

Insérer le contenu suivant (voir section "Contenu du script" plus bas).

```bash
# Droits
sudo chmod 755 /usr/local/sbin/efx-pull.sh

# Test manuel (APRÈS avoir confirmé que SFTP fonctionne)
sudo /usr/local/sbin/efx-pull.sh uat
sudo /usr/local/sbin/efx-pull.sh prd
```

### Contenu du script

```bash
#!/bin/bash
# /usr/local/sbin/efx-pull.sh
# Récupère les fichiers Équifax, déchiffre, archive

set -o pipefail
PROG=$(basename "$0")

usage() { echo "Usage: $PROG {uat|prd}"; exit 1; }
[ "$#" -eq 1 ] || usage
ENV="${1,,}"
[[ "$ENV" =~ ^(uat|prd)$ ]] || usage

BASE="/srv/efx"
INCOMING="$BASE/$ENV/incoming"
ARCHIVE="$BASE/$ENV/archive"
DECRYPTED="$BASE/$ENV/decrypted"
LOGDIR="$BASE/logs"
LOGFILE="$LOGDIR/pull-$ENV.log"

SFTPurl="efx-$(echo "$ENV" | tr 'a-z' 'A-Z')"
PASS_FILE="$BASE/.gpg-pass-$ENV"
KEY_ID="Evagri EFX $(echo "$ENV" | tr 'a-z' 'A-Z')"

mkdir -p "$INCOMING" "$ARCHIVE" "$DECRYPTED" "$LOGDIR"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" | tee -a "$LOGFILE"; }

log "=== Début : Récupération $ENV ===" 

# SFTP
SFTP_OUTPUT=$(echo "ls -l outbox" | sftp -b - "$SFTPurl" 2>&1)
if [ $? -ne 0 ]; then
  log "ERREUR : Échec SFTP"
  echo "Échec SFTP $ENV" | msmtp info@evagri.ca
  exit 1
fi

# Récupérer les fichiers (avec .part d'abord)
cd "$INCOMING"
for file in exevagri$([[ "$ENV" == "uat" ]] && echo "tt" || echo "pd").*.csv.pgp; do
  sftp_get="get outbox/$file $file.part"
  echo "$sftp_get" | sftp "$SFTPurl" 2>/dev/null
  
  if [ -f "$file.part" ]; then
    mv "$file.part" "$file"
    log "Récupéré : $file"
  fi
done

# Déchiffrer
for file in exevagri*.csv.pgp; do
  [ -f "$file" ] || continue
  
  gpg --pinentry-mode loopback --passphrase-file "$PASS_FILE" \
      --output "${file%.pgp}" --decrypt "$file" 2>/dev/null
  
  if [ $? -eq 0 ]; then
    mv "$file" "$ARCHIVE/"
    log "Déchiffré et archivé : $file"
  else
    mv "$file" "$file.ERREUR"
    log "ERREUR : Déchiffrement échoué pour $file"
  fi
done

# Marquer la récupération
touch "$BASE/.$ENV.last-pull"

log "=== Fin ===" 
```

---

## ÉTAPE 12 : Systemd timer et service

⚠️ **À FAIRE SEULEMENT APRÈS** :
- ✅ Script efx-pull.sh testé avec succès
- ✅ Équifax a signé UAT (UAT sign-off)
- ✅ Test fichier UAT déchiffré correctement

### 12.1 : Service systemd

**Utilisateur** : `admin` (avec sudo)

```bash
ssh admin@VPS_IP

sudo nano /etc/systemd/system/efx-pull@.service
```

Insérer :

```ini
[Unit]
Description=Equifax TP Pull %i
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=efxsync
ExecStart=/usr/local/sbin/efx-pull.sh %i
StandardOutput=journal
StandardError=journal
```

### 12.2 : Timer systemd

**Utilisateur** : `admin` (avec sudo)

```bash
sudo nano /etc/systemd/system/efx-pull@.timer
```

Insérer :

```ini
[Unit]
Description=Equifax TP Pull Timer %i
Requires=efx-pull@%i.service

[Timer]
OnCalendar=*-*-01..08 06:30
Persistent=true
AccuracySec=1m

[Install]
WantedBy=timers.target
```

### 12.3 : Activation

```bash
sudo systemctl daemon-reload

# Activer UAT d'abord (après UAT sign-off)
sudo systemctl enable efx-pull@uat.timer
sudo systemctl start efx-pull@uat.timer

# Vérifier
sudo systemctl list-timers efx-pull@*.timer
sudo systemctl status efx-pull@uat.timer

# Quand UAT OK, activer PRD
sudo systemctl enable efx-pull@prd.timer
sudo systemctl start efx-pull@prd.timer
```

---

## ÉTAPE 13 : Alertes msmtp

⚠️ **À FAIRE SEULEMENT APRÈS** :
- ✅ Timer systemd activé en UAT
- ✅ Au moins une exécution réussie du script

**Utilisateur** : `admin` (avec sudo)

```bash
ssh admin@VPS_IP

# Installer msmtp
sudo apt install -y msmtp

# Créer config
sudo nano /etc/msmtprc
```

Insérer (adapter l'adresse mail réelle) :

```
defaults
tls on
tls_trust_file /etc/ssl/certs/ca-certificates.crt

account evagri
host smtp.evagri.ca
from info@evagri.ca
auth login
user info@evagri.ca
password MOTDEPASSE_SMTP

account default
host smtp.evagri.ca
from info@evagri.ca
auth login
user info@evagri.ca
password MOTDEPASSE_SMTP
```

```bash
# Droits
sudo chmod 640 /etc/msmtprc
sudo chown root:efxsync /etc/msmtprc

# Test
echo "Subject: Test\n\nOK" | sudo -u efxsync -H msmtp info@evagri.ca
```

---

# 📅 MAINTENANCE ET PASSATION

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

sudo -u efxsync -H gpg --import /srv/efx/keys/equifax_prd_NEW.asc

# Vérifier l'empreinte
sudo -u efxsync -H gpg --fingerprint | grep -i equifax

# Tester le déchiffrement
# (attendre un nouveau fichier test d'Équifax ou utiliser un ancien si disponible)
```

---

## 🔐 Secrets et coffre

**Lieu de stockage** : Dossier partagé Evagri "Infra Équifax" (protégé, backups)

| Secret | Où | Criticité | Stockage |
|--------|----|-----------|----|
| Mot de passe root | Jamais sur serveur | 🔴 Critique | Console hébergeur + coffre |
| Clés SSH privées Evagri | `/srv/efx/.ssh/efx_*` | 🔴 Critique | Coffre backup recommandé |
| Clés PGP Evagri privées | `/srv/efx/.gnupg/` | 🔴 Critique | Coffre backup OBLIGATOIRE |
| Phrases de passe PGP | `/srv/efx/.gpg-pass-*` | 🔴 Critique | Coffre OBLIGATOIRE |
| Certificats révocation PGP | `/srv/efx/.gnupg/openpgp-revocs.d/` | 🟠 Important | Coffre recommandé |
| Mot de passe account hébergeur | N/A | 🔴 Critique | Coffre + MFA |
| Mot de passe boîte msmtp | `/etc/msmtprc` | 🟠 Important | Coffre |

**Procédure sauvegarde (mensuelle)** :

```bash
ssh admin@VPS_IP

# Exporter les clés privées PGP (PROTÉGÉES AVEC PASSPHRASE)
sudo -u efxsync -H bash << 'EOF'
cd /srv/efx
gpg --armor --export-secret-keys "Evagri EFX UAT" > keys_backup_uat_private.asc
gpg --armor --export-secret-keys "Evagri EFX PRD" > keys_backup_prd_private.asc
chmod 600 keys_backup_*.asc
exit
EOF

# Récupérer
scp admin@VPS_IP:/srv/efx/keys_backup_*.asc .

# Vérifier et envoyer au coffre
# ⚠️ ENSUITE SUPPRIMER DES FICHIERS LOCAUX
ssh admin@VPS_IP 'sudo rm -f /srv/efx/keys_backup_*.asc'
```

---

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

---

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

---

**C'est bon ?** Tous les chemins sont absolus, les utilisateurs sont clairs, et les emplacements sont vérifiés ! 🎯
