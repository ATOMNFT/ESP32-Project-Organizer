#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

read -r -s -p 'New workbench password (at least 12 characters): ' password
printf '\n'
read -r -s -p 'Confirm password: ' confirm
printf '\n'
if [[ "$password" != "$confirm" ]]; then
  printf 'Passwords did not match.\n' >&2
  exit 1
fi

printf '%s\n' "$password" | docker compose run --rm -T --no-deps app node server/set-password.mjs
