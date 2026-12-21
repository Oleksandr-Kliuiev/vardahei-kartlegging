#!/usr/bin/env bash
# Safe for a pre-commit hook too. Only inspect the index, never open or print private files.
set -euo pipefail
blocked=$(git ls-files --cached -- \
  ':(top,icase)kartlegging/data/**' \
  ':(top,icase)kartlegging/private/runde1.js' \
  ':(top,icase)kartlegging/deploy/brukarar.seed.json' \
  ':(top,icase)kjelder/**' ':(top,exclude,literal)kjelder/LES-MEG.md')
if [ -n "$blocked" ]; then
  echo 'Private data paths in Git. Remove them from the index before committing.' >&2
  exit 1
fi
