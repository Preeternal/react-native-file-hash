#!/usr/bin/env bash
set -euo pipefail

lint_version=1.7.12
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) lint_platform=linux_amd64 ;;
  Linux-aarch64) lint_platform=linux_arm64 ;;
  Darwin-arm64) lint_platform=darwin_arm64 ;;
  Darwin-x86_64) lint_platform=darwin_amd64 ;;
  *) echo 'Run workflow validation on Linux or macOS' >&2; exit 1 ;;
esac

lint_dir=$(mktemp -d)
trap 'rm -rf -- "$lint_dir"' EXIT
lint_archive="actionlint_${lint_version}_${lint_platform}.tar.gz"
lint_url="https://github.com/rhysd/actionlint/releases/download/v${lint_version}"
curl -fsSL --retry 3 "$lint_url/$lint_archive" -o "$lint_dir/$lint_archive"
curl -fsSL --retry 3 "$lint_url/actionlint_${lint_version}_checksums.txt" -o "$lint_dir/checksums.txt"
expected=$(awk -v archive="$lint_archive" '$2 == archive { print $1 }' "$lint_dir/checksums.txt")
actual=$(shasum -a 256 "$lint_dir/$lint_archive" | awk '{ print $1 }')
if [[ -z "$expected" || "$actual" != "$expected" ]]; then
  echo 'actionlint archive checksum mismatch' >&2
  exit 1
fi
tar -xzf "$lint_dir/$lint_archive" -C "$lint_dir" actionlint
# Validate GitHub Actions syntax and expressions independently of optional
# host installations of ShellCheck and Pyflakes.
"$lint_dir/actionlint" -shellcheck= -pyflakes= "$@"
