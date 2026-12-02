#!/bin/sh
# Installs a Font Awesome Pro kit outside the repo for a build that uses it:
#   FONTAWESOME_PACKAGE_TOKEN=… sh scripts/icon-kit.sh <dir> [kit package]
#   CAULDRON_ICON_KIT=<dir> pnpm run build
set -eu
dir="${1:?usage: scripts/icon-kit.sh <directory> [kit package]}"
kit="${2:-@awesome.me/kit-0fc3552a74}"
: "${FONTAWESOME_PACKAGE_TOKEN:?set FONTAWESOME_PACKAGE_TOKEN to your Font Awesome package token}"
root="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$dir"
cd "$dir"
printf '{ "name": "cauldron-icon-kit", "private": true }\n' > package.json
# pnpm expands ${FONTAWESOME_PACKAGE_TOKEN} when it reads .npmrc, so the token is never written to disk.
printf '%s\n' '@awesome.me:registry=https://npm.fontawesome.com/' '@fortawesome:registry=https://npm.fontawesome.com/' \
  '//npm.fontawesome.com/:_authToken=${FONTAWESOME_PACKAGE_TOKEN}' > .npmrc
# The kit is republished on every kit edit, so the release-age wait cannot apply to it.
printf 'minimumReleaseAgeExclude:\n  - "%s"\n' "$kit" > pnpm-workspace.yaml
pnpm add "$kit"
sed "s#@awesome.me/kit-0fc3552a74#$kit#g" "$root/src/icons/kit.mjs" > kit.mjs
echo "Icon kit ready. Build with CAULDRON_ICON_KIT=$dir"
