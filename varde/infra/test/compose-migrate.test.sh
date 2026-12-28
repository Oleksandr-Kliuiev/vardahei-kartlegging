#!/usr/bin/env bash
# The service `migrate` of compose.yml with a real image and a real database (IMPROVEMENT-PLAN 1.1; job image):
# read-only root, no capabilities, its own user. Usage: VARDE_IMAGE=varde-api:ci bash infra/test/compose-migrate.test.sh
set -euo pipefail
infra=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
image=${VARDE_IMAGE:?VARDE_IMAGE=varde-api:<tag> is required}
name="varde-migrate-test-$$"
tmp=$(mktemp -d)
clean() {
  docker rm -f "$name" > /dev/null 2>&1 || true
  docker network rm "$name" > /dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap clean EXIT
docker network create "$name" > /dev/null
pw=$(openssl rand -hex 16)
POSTGRES_PASSWORD=$pw docker run -d --name "$name" --network "$name" -e POSTGRES_PASSWORD -e POSTGRES_DB=varde postgres:17.12-bookworm > /dev/null
for _ in $(seq 1 120); do docker exec "$name" pg_isready -q -h 127.0.0.1 && break; sleep 0.5; done
printf 'networks:\n  atlas_internal: { external: true, name: %s }\n  atlas_edge: { external: true, name: %s }\n' "$name" "$name" > "$tmp/net.yml"
run() {
  DATABASE_URL="postgresql://postgres:$pw@$name:5432/varde" VARDE_SHA="${image##*:}" docker compose -p "$name" \
    -f "$infra/compose.yml" -f "$tmp/net.yml" run --rm -T -e DATABASE_URL migrate < /dev/null 2>&1
}
out=$(run) || { echo "migrate service FAILED: $out" >&2; exit 1; }
grep -q 'All migrations have been successfully applied' <<< "$out" || { echo "migrate service FAILED: $out" >&2; exit 1; }
out=$(run)
grep -q 'No pending migrations' <<< "$out" || { echo "second run FAILED: $out" >&2; exit 1; }
echo "migrate service ok"
