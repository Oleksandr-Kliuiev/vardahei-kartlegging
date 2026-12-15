#!/usr/bin/env bash
# Runs ON THE VPS after a healthy deploy (ssh -T host 'bash -s -- <dir> <keep> <sha12> …' < remote-prune.sh):
# images of versions nobody goes back to leave the disk. What stays: the versions named here (the running one
# and the one before it) and the newest <keep>. Any other version can be built again from its commit.
# Copies of the data (deploy-*) are never touched here: deleting them is the owner's decision (plan 0.6).
set -euo pipefail
DIR="${1:?usage: remote-prune.sh <dir> <keep> <sha12> …}"
KEEP="${2:?}"
shift 2
tags="$(docker images varde-api --format '{{.Tag}}')" # newest first
keep="$(printf '%s\n' "$@" && printf '%s\n' "$tags" | awk -v n="$KEEP" 'NR <= n')"
stays() { grep -qxF -- "$1" <<< "$keep"; }
for tag in $tags; do
  if stays "$tag"; then continue; fi
  if docker image rm "varde-api:$tag" > /dev/null; then echo "image $tag removed"; else echo "image $tag is in use, left"; fi
done
for file in "$DIR"/images/varde-api-*.tar.gz; do
  [ -e "$file" ] || continue
  tag="${file##*/varde-api-}"
  if stays "${tag%.tar.gz}"; then continue; fi
  rm -f -- "$file"
  echo "archive ${tag%.tar.gz} removed"
done
