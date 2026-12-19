#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# wave-checkout est déjà déployé et reste volontairement hors de ce lot.
# Vérifier explicitement les fonctions sources versionnées par cette PR.
functions=(
  invite-manager
  manager-invite
  mobile-money-webhook
  send-notification
  wave-webhook
)

for slug in "${functions[@]}"; do
  file="$root/supabase/functions/$slug/index.ts"
  if [[ ! -f "$file" ]]; then
    echo "Fonction Edge manquante : $slug" >&2
    exit 1
  fi
  "$root/node_modules/.bin/esbuild" "$file" \
    --bundle --platform=neutral --format=esm \
    --outfile="$tmp/$slug.js" >/dev/null
done

echo "Edge Functions : ${#functions[@]} bundles de contrôle validés."
