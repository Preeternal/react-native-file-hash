#!/usr/bin/env bash
set -euo pipefail

consumer_root="${RN_WORK_DIR:?Set RN_WORK_DIR}"
cd "$consumer_root/FileHashRN089"
bundle install
result=0

# Keep all four builds on one runner. Preserve failures while collecting the
# remaining engine/integration results.
for integration in pods spm; do
  if [[ "$integration" == spm ]]; then
    bundle exec pod deintegrate ios/FileHashRN089.xcodeproj
  fi
  for engine in native zig; do
    log="$consumer_root/ios-$integration-$engine.log"
    if ! (
      set -euo pipefail
      if [[ "$integration" == pods ]]; then
        ZFH_ENGINE="$engine" bundle exec pod install --project-directory=ios || exit 1
        container=(-workspace ios/FileHashRN089.xcworkspace)
      else
        plutil -replace ZFHEngine -string "$engine" ios/FileHashRN089/Info.plist ||
          plutil -insert ZFHEngine -string "$engine" ios/FileHashRN089/Info.plist || exit 1
        if [[ "$engine" == native ]]; then
          (cd ios && npx react-native spm add --yes) || exit 1
        else
          (cd ios && npx react-native spm update --yes) || exit 1
        fi
        container=(-project ios/FileHashRN089.xcodeproj)
      fi
      xcodebuild "${container[@]}" -scheme FileHashRN089 -configuration Debug \
        -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
        -derivedDataPath "$consumer_root/derived-$integration-$engine" \
        COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
    ) 2>&1 | tee "$log"; then
      result=1
    fi
  done
done
exit "$result"
