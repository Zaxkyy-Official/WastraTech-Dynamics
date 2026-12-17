#!/usr/bin/env bash
# deploy/scripts/smoke-test.sh — Otomatisasi checklist Go-Live (USE_CASE §8.5).
# Publik: dotfile, health, port internal. Unggah (opsional): butuh SMOKE_TOKEN & SMOKE_CSRF.
# Pakai: BASE_URL=https://azrya.example.com ./smoke-test.sh
set -uo pipefail

BASE_URL="${BASE_URL:-https://azrya.example.com}"
FAIL=0
note() { echo "[smoke] $*"; }
fail() { echo "[smoke][GAGAL] $*" >&2; FAIL=1; }
http_code() { curl -s -o /dev/null -w '%{http_code}' "$1" || echo 000; }

# 1) Dotfile tidak boleh terekspos.
for path in /.env /.git/config /.htpasswd; do
  code="$(http_code "${BASE_URL}${path}")"
  if [ "$code" = "403" ] || [ "$code" = "404" ]; then note "OK ${path} -> ${code}"; else fail "${path} -> ${code}"; fi
done

# 2) Health publik minimal 200.
health="$(curl -s "${BASE_URL}/api/v1/health" || true)"
code="$(http_code "${BASE_URL}/api/v1/health")"
if [ "$code" = "200" ] && echo "$health" | grep -q '"status":"ok"'; then note "OK health 200 minimal"; else fail "health ${code}: ${health}"; fi
if echo "$health" | grep -Eiq 'postgres|mysql|engine|version'; then fail "health membocorkan metadata internal"; else note "OK health tidak membocorkan engine"; fi

# 3) Port internal tidak boleh terbuka di antarmuka publik.
if ss -ltn 2>/dev/null | grep -Eq '(0\.0\.0\.0|\*):(5432|6379|4000|8000)\b'; then
  fail "port internal terekspos publik (5432/6379/4000/8000)"
else
  note "OK port internal tidak terekspos publik"
fi

# 4) Batas payload & validasi upload (opsional, butuh sesi).
if [ -n "${SMOKE_TOKEN:-}" ] && [ -n "${SMOKE_CSRF:-}" ]; then
  tmp1="$(mktemp)"; head -c 1048576 /dev/urandom > "$tmp1"   # 1 MB
  c1="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE_URL}/api/v1/products/upload-image" \
    -H "Cookie: ${SMOKE_TOKEN}" -H "X-CSRF-Token: ${SMOKE_CSRF}" -F "image=@${tmp1};type=image/png")"
  [ "$c1" = "201" ] || note "upload 1MB (PNG acak) -> ${c1} (415/400 wajar bila bukan gambar valid)"

  tmp4="$(mktemp)"; head -c 4194304 /dev/urandom > "$tmp4"  # 4 MB
  c4="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE_URL}/api/v1/products/upload-image" \
    -H "Cookie: ${SMOKE_TOKEN}" -H "X-CSRF-Token: ${SMOKE_CSRF}" -F "image=@${tmp4};type=image/png")"
  [ "$c4" = "413" ] && note "OK upload 4MB -> 413" || fail "upload 4MB -> ${c4} (harap 413)"

  tmpf="$(mktemp)"; printf 'bukan gambar' > "$tmpf"
  cf="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE_URL}/api/v1/products/upload-image" \
    -H "Cookie: ${SMOKE_TOKEN}" -H "X-CSRF-Token: ${SMOKE_CSRF}" -F "image=@${tmpf};filename=palsu.jpg;type=image/jpeg")"
  [ "$cf" = "415" ] && note "OK file palsu -> 415" || fail "file palsu -> ${cf} (harap 415)"

  rm -f "$tmp1" "$tmp4" "$tmpf"
else
  note "LEWATI uji upload: set SMOKE_TOKEN & SMOKE_CSRF untuk mengaktifkan"
fi

# 5) Backup terbaru ada & restore diuji terpisah (lihat README).
latest="$(ls -1t /var/backups/azrya/azrya_*.dump* 2>/dev/null | head -n1 || true)"
if [ -n "$latest" ]; then note "OK backup terakhir: $latest"; else fail "backup tidak ditemukan di /var/backups/azrya"; fi

if [ "$FAIL" -eq 0 ]; then note "SEMUA CHECK LULUS"; else note "ADA CHECK GAGAL"; fi
exit "$FAIL"
