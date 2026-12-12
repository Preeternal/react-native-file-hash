#!/usr/bin/env bash
set -euo pipefail

repo_root="${GITHUB_WORKSPACE:-$(pwd)}"
consumer_root="${RN_WORK_DIR:?Set RN_WORK_DIR to an empty consumer directory}"
export RN_VERSION="${RN_VERSION:-0.89.0}"
cli_version="${RN_CLI_VERSION:-21.1.2}"

cd "$repo_root"
yarn prepare
mkdir -p "$consumer_root"
# The tarball is kept outside the checkout so it cannot enter subsequent packs.
package_name=$(node -e 'const p = require("./package.json"); console.log(`${p.name.replace(/^@/, "").replace("/", "-")}-${p.version}.tgz`)')
npm pack --ignore-scripts --pack-destination "$consumer_root" > "$consumer_root/pack.log" 2>&1
test -f "$consumer_root/$package_name"
cd "$consumer_root"
npx --yes "@react-native-community/cli@$cli_version" init FileHashRN089 --version "$RN_VERSION" --skip-install
cd FileHashRN089
npm install --no-audit --no-fund
npm install --no-audit --no-fund --ignore-scripts "$consumer_root/$package_name"
cp "$repo_root/example/ci/native-smoke-app.tsx" App.tsx
node -e '
  const actual = require("react-native/package.json").version;
  if (actual !== process.env.RN_VERSION) throw new Error(`Unexpected RN version: ${actual}`);
'
npx tsc --noEmit
npx react-native config > "$consumer_root/react-native-config.json"
node -e '
  const config = require(process.argv[1]);
  const dependency = config.dependencies?.["@preeternal/react-native-file-hash"];
  for (const platform of ["android", "ios"]) {
    if (!dependency?.platforms?.[platform]) throw new Error(`Missing ${platform} autolinking`);
  }
' "$consumer_root/react-native-config.json"
