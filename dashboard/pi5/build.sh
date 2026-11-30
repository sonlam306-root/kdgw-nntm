#!/usr/bin/env bash
# Đóng gói NNTM Dashboard thành 1 file cài cho Raspberry Pi 5:  bash pi5/build.sh  ->  dist/nntm-dashboard-pi5-<ver>.run
# Cần máy có Internet + npm (máy nào cũng được, kể cả Windows WSL/Mac/Linux x86): gói Node.js arm64 lấy từ npm.
set -euo pipefail
NODE_VER=20.20.2
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VER="$(node -p "require('$ROOT/package.json').version")-$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo local)"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
PKG="$WORK/nntm-dashboard"; mkdir -p "$PKG" "$ROOT/dist"

echo "▶ mã nguồn $VER"
cp -a "$ROOT"/server.js "$ROOT"/broker.js "$ROOT"/package.json "$ROOT"/package-lock.json "$PKG/"
cp -a "$ROOT/public" "$ROOT/pi5" "$ROOT/vision" "$PKG/"; mkdir -p "$PKG/tools"; cp -a "$ROOT"/tools/fake-gateway.js "$PKG/tools/"
rm -f "$PKG/pi5/build.sh"; echo "$VER" > "$PKG/VERSION"

echo "▶ thư viện (express, socket.io, mqtt, aedes, three) – JavaScript thuần, chạy được trên arm64"
( cd "$PKG" && npm ci --omit=dev --include=optional --no-audit --no-fund --ignore-scripts >/dev/null )
if find "$PKG/node_modules" -name '*.node' -o -name binding.gyp | grep -q .; then echo "Có module native – không mang sang arm64 được"; exit 1; fi
rm -f "$PKG/package-lock.json"

echo "▶ Node.js $NODE_VER linux-arm64 (gói npm node-linux-arm64, npm kiểm tra integrity)"
( cd "$WORK" && npm pack "node-linux-arm64@$NODE_VER" --silent >/dev/null && tar xzf "node-linux-arm64-$NODE_VER.tgz" )
mkdir -p "$PKG/node/bin"; cp "$WORK/package/bin/node" "$PKG/node/bin/"; cp "$WORK/package/LICENSE" "$PKG/node/LICENSE"
file "$PKG/node/bin/node" 2>/dev/null | grep -q aarch64 || { command -v file >/dev/null && { echo "node không phải arm64"; exit 1; }; }
chmod +x "$PKG/pi5/"*.sh "$PKG/pi5/nntm-dashboard"

echo "▶ nén"
tar -C "$WORK" -cf - nntm-dashboard | xz -T0 -6 > "$WORK/payload.tar.xz"
SUM=$(sha256sum "$WORK/payload.tar.xz" | cut -d' ' -f1)
OUT="$ROOT/dist/nntm-dashboard-pi5-$VER.run"
sed -e "s/@SHA256@/$SUM/" -e "s/@VERSION@/$VER/" "$ROOT/pi5/run-header.sh" > "$OUT"
cat "$WORK/payload.tar.xz" >> "$OUT"; chmod +x "$OUT"
echo "✓ $OUT  ($(du -h "$OUT" | cut -f1))  sha256 gói: $SUM"
