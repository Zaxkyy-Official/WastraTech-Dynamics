#!/usr/bin/env bash
# deploy/scripts/backup-pg.sh — Backup harian PostgreSQL Azrya Batik.
# ENV-04: kredensial via PGPASSFILE, TIDAK ada password di argumen CLI.
# DATABASE_URL dibaca dari environment (systemd EnvironmentFile backend/.env, chmod 600).
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/azrya}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
PGPASSFILE="${PGPASSFILE:-/root/.pgpass}"
export PGPASSFILE

# PGPASSFILE harus ada & tidak world-readable.
if [ ! -r "$PGPASSFILE" ]; then
  echo "[backup] PGPASSFILE tidak ditemukan/tidak terbaca: $PGPASSFILE" >&2
  exit 1
fi
perm="$(stat -c '%a' "$PGPASSFILE")"
if [ "$perm" != "600" ] && [ "$perm" != "400" ]; then
  echo "[backup] PGPASSFILE harus chmod 600 (saat ini $perm)" >&2
  exit 1
fi

DATABASE_URL="${DATABASE_URL:?DATABASE_URL wajib diset (backend/.env)}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

STAMP="$(date +%F_%H%M)"
OUT="${BACKUP_DIR}/azrya_${STAMP}.dump"
pg_dump "$DATABASE_URL" --format=custom --no-owner --file="$OUT"
chmod 600 "$OUT"

# Enkripsi opsional (disarankan). Set BACKUP_GPG_RECIPIENT bila tersedia.
if command -v gpg >/dev/null 2>&1 && [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
  gpg --batch --yes --encrypt --recipient "$BACKUP_GPG_RECIPIENT" "$OUT"
  rm -f "$OUT"
  OUT="${OUT}.gpg"
fi

# Salinan off-site opsional (object storage / mc mirror).
if [ -n "${BACKUP_OFFSITE_TARGET:-}" ]; then
  cp -f "$OUT" "${BACKUP_OFFSITE_TARGET%/}/" || echo "[backup] off-site gagal (lanjut)" >&2
fi

# Retensi 7-30 hari.
find "$BACKUP_DIR" -type f -name 'azrya_*.dump*' -mtime +"$RETENTION_DAYS" -delete

echo "[backup] selesai: $OUT (retensi ${RETENTION_DAYS} hari)"
