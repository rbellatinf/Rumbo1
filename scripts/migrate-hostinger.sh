#!/usr/bin/env bash
# Run on a trusted workstation with PostgreSQL 18 clients. Never commit backups.
# Configure ~/.pg_service.conf entries rumbo_render and rumbo_neon (direct hosts,
# sslmode=verify-full, sslrootcert=system), with passwords in ~/.pgpass (0600).
# Pause all writes including payment callbacks before the final copy.
set -euo pipefail
umask 077
export PGCONNECT_TIMEOUT=15
unset PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD PGOPTIONS
src=rumbo_render
dst=rumbo_neon
sql() { PGSERVICE="$1" psql -XwAtq -v ON_ERROR_STOP=1 -c "$2"; }
fail() { echo "$1" >&2; exit 1; }
[[ $(pg_dump --version) == *" 18."* ]] || fail "Use PostgreSQL 18 clients"
[[ $(sql "$src" "select to_regclass('public.rumbo_booking_requests') is not null") == t ]] || fail "Check source"
sql "$src" "select pg_database_size(current_database()) as bytes"
if [[ ${1:-} == check ]]; then exit 0; fi
[[ ${1:-} == copy && ${2:-} == --writes-paused ]] || fail "Use check or copy --writes-paused"
[[ $(sql "$dst" "select count(*) from pg_class where relnamespace='public'::regnamespace") == 0 ]] || fail "Destination public schema must be empty"
backup=$(mktemp -d "$HOME/rumbo-backup.XXXXXXXX")
echo "Private backup directory: $backup"
manifest() {
  PGSERVICE="$1" psql -XwAtq -v ON_ERROR_STOP=1 <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL row_security = off;
SELECT format('SELECT %L, count(*), coalesce(sum(hashtextextended(to_jsonb(t)::text, 0)),0) FROM public.%I t',tablename,tablename)
FROM pg_tables WHERE schemaname='public' ORDER BY tablename COLLATE "C"
\gexec
SELECT sequencename,last_value FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename COLLATE "C";
COMMIT;
SQL
}
manifest "$src" > "$backup/before"
grep -q '^rumbo_booking_requests|' "$backup/before" || fail "Incomplete manifest"
PGSERVICE="$src" pg_dump -w -Fc --no-owner --no-acl -f "$backup/database.dump"
pg_restore --list "$backup/database.dump" > "$backup/contents"
pg_restore -w --dbname="service=$dst" --single-transaction --no-owner --no-acl "$backup/database.dump"
manifest "$dst" > "$backup/restored"
manifest "$src" > "$backup/after"
cmp "$backup/before" "$backup/after" || fail "Source changed. Keep original live"
cmp "$backup/after" "$backup/restored" || fail "Data mismatch. Do not switch traffic"
echo "Public table counts, fingerprints and sequence values match. Verify app before cutover."
