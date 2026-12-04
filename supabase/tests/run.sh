#!/usr/bin/env bash
# Applies migrations + seed (+ demo) to a throwaway local PostgreSQL and runs the SQL test suite.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
DATA="${TMPDIR:-/tmp}/ct-pg"
PORT="${PGPORT_TEST:-55432}"
AS=()
if [ "$(id -u)" = "0" ]; then AS=(runuser -u postgres --); fi   # postgres refuses to run as root
rm -rf "$DATA"; mkdir -p "$DATA"; [ ${#AS[@]} -gt 0 ] && chown postgres "$DATA"
"${AS[@]}" "$PGBIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null
"${AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp" -l "$DATA/log" start -w >/dev/null
trap '"${AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" stop -m fast >/dev/null' EXIT
PSQL=(psql -h /tmp -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)
"${PSQL[@]}" -f "$ROOT/tests/supabase_stub.sql"
for f in "$ROOT"/migrations/*.sql; do echo "migrate $(basename "$f")"; "${PSQL[@]}" -f "$f"; done
"${PSQL[@]}" -f "$ROOT/seed.sql"; echo "seed ok"
"${PSQL[@]}" -f "$ROOT/seed.sql"; echo "seed re-run ok"
"${PSQL[@]}" -f "$ROOT/demo.sql"; echo "demo ok"
"${PSQL[@]}" -f "$ROOT/tests/rls_and_flows.sql"
echo "ALL DATABASE TESTS PASSED"
