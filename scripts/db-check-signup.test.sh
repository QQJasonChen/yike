#!/usr/bin/env bash
# Execute the real check with disposable settings and zero network/keychain access.
set -eu
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
mkdir -p "$root/scripts" "$root/supabase/.temp" "$root/bin"
cp "$(dirname "$0")/db-check.sh" "$root/scripts/"
echo fixture > "$root/supabase/.temp/project-ref"
cat > "$root/bin/security" <<'STUB'
#!/bin/sh
echo Zml4dHVyZQ==
STUB
cat > "$root/bin/curl" <<'STUB'
#!/bin/sh
case "$*" in
  *'/config/auth'*) printf '%s\n' "$*" >> "$CALLS"; printf '%s' "$REPLY";;
  *'/database/query'*) echo '[]';;
  *'/functions/activate'*) echo '{"status":"ACTIVE","verify_jwt":false,"version":1}';;
  *) echo unexpected >> "$CALLS"; exit 1;;
esac
STUB
chmod +x "$root/bin/"*
export PATH="$root/bin:$PATH" CALLS="$root/calls"
for setting in true false null; do
  : > "$CALLS"
  REPLY="{\"disable_signup\":$setting}" bash "$root/scripts/db-check.sh" > "$root/result" || true
  grep -q -- '-X GET .*fixture/config/auth' "$CALLS"
  test "$(wc -l < "$CALLS")" -eq 1
  if [ "$setting" = true ]; then grep -q '✓ 公開註冊已關閉' "$root/result"
  else grep -q '✗ .*Dashboard' "$root/result"; fi
done
echo 'PASS read-only signup check: closed, open, unknown'
