#!/usr/bin/env bash
# Check the native wiring of expo-contact-picker in an installed Bootstrap app.
# Usage: bash recipes/expo-contact-picker/checks/verify.sh <app-root>
# Run `pnpm install` in the app first. The script needs no network, Mac or Xcode.
set -euo pipefail
app=$(cd "${1:?usage: verify.sh <app-root>}" && pwd)
catalog=$(cd "$(dirname "$0")/../../.." && pwd)
client="$app/client"
out=$(mktemp -d "${TMPDIR:-/tmp}/expo-contact-picker.XXXXXX")
if [ -e "$client/ios" ]; then
  echo "client/ios exists. Move it away first: this check generates a fresh iOS project." >&2
  exit 1
fi
# The generated iOS project is not app source (client/.gitignore lists ios/).
trap 'rm -rf "$client/ios"' EXIT
cd "$client"
expo=$(node -p "require('path').dirname(require.resolve('expo/package.json'))")
node "$expo/bin/autolinking" resolve --platform apple --json > "$out/autolinking-apple.json"
node "$expo/bin/autolinking" resolve --platform android --json > "$out/autolinking-android.json"
node "$expo/bin/autolinking" generate-modules-provider --platform apple \
  --target "$out/ExpoModulesProvider.swift" --target-platform ios --packages contact-method-picker
CI=1 EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 node "$expo/bin/cli" prebuild --platform ios --no-install
python3 "$catalog/recipes/expo-contact-picker/checks/verify_wiring.py" "$out" "$client"
printf 'Checked native wiring. Outputs: %s\n' "$out"
