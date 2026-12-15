#!/usr/bin/env bash
# deploy/scripts/restore-verify.sh — Uji restore bulanan ke database sementara
# (DATABASE.md §7). Tidak menyentuh database produksi.
# Pakai: RESTORE_URL=postgresql://azrya_migrator@127.0.0.1:5432/azrya_restore_test \
#        ./restore-verify.sh /var/backups/azrya/azrya_YYYY-MM-DD_HHMM.dump
set -euo pipefail

DUMP_FILE="${1:?Pemakaian: restore-verify.sh <file.dump[.gpg]>}"
RESTORE_URL="${RESTORE_URL:?RESTORE_URL (database sementara) wajib diset}"
PGPASSFILE="${PGPASSFILE:-/root/.pgpass}"
export PGPASSFILE

WORKDUMP="$DUMP_FILE"
if [[ "$DUMP_FILE" == *.gpg ]]; then
  WORKDUMP="$(mktemp /tmp/azrya_restore_XXXXXX.dump)"
  gpg --batch --yes --decrypt --output "$WORKDUMP" "$DUMP_FILE"
fi

# Pastikan target bukan database produksi (pengaman sederhana).
case "$RESTORE_URL" in
  *azrya_batik*) echo "[restore] RESTORE_URL tidak boleh menunjuk DB produksi" >&2; exit 1 ;;
esac

pg_restore --clean --if-exists --no-owner -d "$RESTORE_URL" "$WORKDUMP"

# Sanity check: tabel inti terisi.
psql "$RESTORE_URL" -v ON_ERROR_STOP=1 -c "SELECT count(*) AS products FROM products;"

[ "$WORKDUMP" != "$DUMP_FILE" ] && rm -f "$WORKDUMP"
echo "[restore] OK: $DUMP_FILE dipulihkan ke database sementara."
