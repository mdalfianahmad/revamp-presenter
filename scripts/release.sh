#!/usr/bin/env bash
# Release a version: tag it, build Windows, build the Mac, check the update feed.
# Run by .github/workflows/release.yml (the Release button, docs/RELEASE.md) with `gh`.
#
#   scripts/release.sh <version> <commit>
#
# It looks at what the version already has and does only what is missing, so after a failure it is
# simply run again. The builds stay in build-windows.yml and build-macos.yml; they are started on the
# tag, so what is built is what was tagged. Checked by tests/repo/s36-release-button.test.ts.
set -euo pipefail

VERSION="$1"
COMMIT="$2"
TAG="v$VERSION"
REPO="$GITHUB_REPOSITORY"
POLL="${RELEASE_POLL_SECONDS:-20}"

say() { echo "$1"; if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$1" >> "$GITHUB_STEP_SUMMARY"; fi; }
stop() { say "$1"; exit 1; }

# Wait for run $1 to end; true only when it succeeded.
succeeded() {
  local state
  while true; do
    state="$(gh run view "$1" --json status,conclusion --jq '"\(.status) \(.conclusion)"')"
    case "$state" in
      "completed success") return 0 ;;
      completed*) return 1 ;;
    esac
    sleep "$POLL"
  done
}

newest_run() { gh run list --workflow "$1" --branch "$TAG" --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId // 0'; }

# Start workflow $1 on the tag (more arguments are passed on) and wait for it.
build() {
  local workflow="$1" before id tries=0
  shift
  before="$(newest_run "$workflow")"
  gh workflow run "$workflow" --ref "$TAG" "$@"
  while id="$(newest_run "$workflow")"; [ "$id" -le "$before" ]; do
    tries=$((tries + 1))
    [ "$tries" -lt 30 ] || stop "$workflow did not start. Press Release again."
    sleep "$POLL"
  done
  echo "$workflow: https://github.com/$REPO/actions/runs/$id"
  succeeded "$id" || stop "$workflow failed: https://github.com/$REPO/actions/runs/$id. Once fixed, press Release again."
}

# True when the release's latest.json offers this version to platform $1.
offers() {
  { gh release download "$TAG" --pattern latest.json --output - 2>/dev/null || echo '{}'; } |
    jq -e --arg v "$VERSION" --arg p "$1" '.version == $v and (.platforms // {} | has($p))' > /dev/null
}

if offers windows-x86_64 && offers darwin-aarch64; then
  stop "$TAG is already released. Raise \"version\" in package.json on main first."
fi

if [ -z "$(gh api "repos/$REPO/git/matching-refs/tags/$TAG" --jq ".[].ref | select(. == \"refs/tags/$TAG\")")" ]; then
  # The newest test run on main: a later commit that changes only documents starts none.
  tests="$(gh run list --workflow test.yml --branch main --event push --limit 1 --json databaseId --jq '.[0].databaseId // empty')"
  [ -n "$tests" ] || stop "No tests have run on main, so nothing was released."
  succeeded "$tests" || stop "The tests on main are not green, so nothing was released: https://github.com/$REPO/actions/runs/$tests"
  gh api -X POST "repos/$REPO/git/refs" -f "ref=refs/tags/$TAG" -f "sha=$COMMIT" --silent
  echo "Tagged $COMMIT as $TAG."
fi

offers windows-x86_64 || build build-windows.yml
offers windows-x86_64 || stop "The release has no signed Windows update. Check the updater key secrets (docs/RELEASE.md)."
build build-macos.yml -f "tag=$TAG"
offers darwin-aarch64 || stop "The release has no signed Mac update. Check the updater key secrets (docs/RELEASE.md)."

say "$TAG is released for Windows and Mac: https://github.com/$REPO/releases/tag/$TAG"
