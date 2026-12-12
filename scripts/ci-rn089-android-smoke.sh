#!/usr/bin/env bash
set -euo pipefail

consumer_root="${RN_WORK_DIR:?Set RN_WORK_DIR}"
cd "$consumer_root/FileHashRN089"
app_id=$(npx react-native config | node -e 'let s=""; process.stdin.on("data", d => s += d); process.stdin.on("end", () => { const id = JSON.parse(s).project.android.packageName; if (!id) process.exit(1); console.log(id); });')
trap 'adb logcat -d > "$consumer_root/logcat.log" 2>&1 || true' EXIT
adb logcat -c
(cd android && ./gradlew :app:assembleRelease --no-daemon --console=plain -PreactNativeArchitectures=x86_64) \
  2>&1 | tee "$consumer_root/android-build.log"
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb shell am start -W -n "$app_id/.MainActivity"
for ((attempt = 0; attempt < 60; attempt++)); do
  if ! adb shell uiautomator dump /sdcard/filehash-smoke.xml >/dev/null ||
     ! adb exec-out cat /sdcard/filehash-smoke.xml > "$consumer_root/smoke-ui.xml"; then
    sleep 2
    continue
  fi
  if grep -Fq 'FILE_HASH_SMOKE=FAIL' "$consumer_root/smoke-ui.xml"; then
    cat "$consumer_root/smoke-ui.xml"
    exit 1
  fi
  if grep -Fq 'FILE_HASH_SMOKE=PASS' "$consumer_root/smoke-ui.xml"; then
    echo 'Native SHA-256 runtime smoke passed'
    exit 0
  fi
  sleep 2
done
echo 'No successful native smoke result within the deadline' >&2
exit 1
