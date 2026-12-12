#!/bin/sh
# « spt » : commandes d'administration de Steam Promo Tracker, préfixées pour ne pas les confondre
# avec d'autres projets du VPS. Installation : sudo ln -s <dossier>/deploy/spt.sh /usr/local/bin/spt
set -eu
dir=$(dirname "$(dirname "$(readlink -f "$0")")")
cd "$dir"
cmd=${1:-aide}
[ $# -gt 0 ] && shift
admin() { exec docker compose exec server node src/admin.ts "$@"; }
case "$cmd" in
  lien) admin admin:link "$@" ;;
  comptes) admin account:list ;;
  desactiver) admin account:disable "$@" ;;
  reactiver) admin account:enable "$@" ;;
  test-push) admin push:test "$@" ;;
  diagnostic) admin diagnose:foryou "$@" ;;
  *) cat <<'EOT'
spt lien              lien d'accès aux statistiques (valable 10 jours, usage unique)
spt comptes           liste des comptes
spt desactiver <id>   désactive un compte (spt reactiver <id> pour le rétablir)
spt test-push <id>    notification de test
spt diagnostic [id]   diagnostic « Pour vous »
EOT
  ;;
esac
