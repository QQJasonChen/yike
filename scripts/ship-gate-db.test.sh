#!/usr/bin/env bash
# Run the complete gate against local stand-ins. Only db-check's status varies.
set -eu
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
mkdir -p "$root/scripts" "$root/bin"
cp "$(dirname "$0")/ship-gate.sh" "$root/scripts/"
printf 'exit "${DB_EXIT:-2}"\n' > "$root/scripts/db-check.sh"
for cmd in npm node git; do printf '#!/bin/sh\nexit 0\n' > "$root/bin/$cmd"; done
chmod +x "$root/bin/"*
for pair in '0 2 fail' '1 2 pass' 'true 2 fail' '1 1 fail' '0 0 pass'; do
  read -r dev code expected <<< "$pair"
  actual=fail
  PATH="$root/bin:$PATH" LOCAL_DEV=$dev DB_EXIT=$code bash "$root/scripts/ship-gate.sh" --ack > "$root/log" && actual=pass
  [ "$actual" = "$expected" ] || { echo "LOCAL_DEV=$dev db=$code expected $expected got $actual"; exit 1; }
done
