#!/usr/bin/env bash
# Prints the tag production builds from: the tag of object0's latest GitHub release (the releases
# API's `releases/latest`, which leaves out drafts and prereleases), after checking that object0
# has that tag. The build then fetches refs/tags/<tag>.
# Exits 3, with "no docs release yet" on stderr and nothing on stdout, when the latest release is
# below v2.0.0 (MIN_VERSION): object0's docs/ folder, which the site is built from, first ships
# in v2.0.0. A v2.0.0 prerelease tag (v2.0.0-rc.1) counts as below. The repo isn't read then.
#   ci.yml then builds object0 main instead; deploy.yml deploys nothing.
# Exits 1, with a message on stderr and nothing on stdout, when:
#   - the releases API can't be read, answers any non-2xx status (a 404 too: object0 has
#     releases, so a 404 is a wrong URL or a lost repo, never "not yet"), or its answer has no
#     usable tag ("releases" in the message);
#   - object0 has no tag of that name, or its tags can't be listed ("no tag" in the message).
# Production never falls back to another ref.
#   O0_REPO             where to look for the tag (default: GitHub; a local path works)
#   LATEST_RELEASE_URL  the document to read (default: the GitHub API's latest object0 release;
#                       a file:// URL works, read as a 2xx answer)
#   GITHUB_TOKEN        sent as a bearer token when set (the workflows pass theirs: the API allows
#                       60 anonymous requests an hour per address, shared on a hosted runner)
set -euo pipefail
O0_REPO="${O0_REPO:-https://github.com/sayedhfatimi/object0.git}"
LATEST_RELEASE_URL="${LATEST_RELEASE_URL:-https://api.github.com/repos/sayedhfatimi/object0/releases/latest}"
MIN_VERSION="2.0.0"
export GIT_TERMINAL_PROMPT=0 # a missing GitHub repo asks for credentials; fail instead

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# The token goes in a header file, so it never shows on a command line.
headers="$tmp/headers"
{
  echo "Accept: application/vnd.github+json"
  echo "X-GitHub-Api-Version: 2022-11-28"
  if [ -n "${GITHUB_TOKEN:-}" ]; then echo "Authorization: Bearer $GITHUB_TOKEN"; fi
} > "$headers"

# No -f: the status is read, so an HTTP error is told apart from a network failure. curl reports
# 000 for a file:// document.
if ! status=$(curl -sS --retry 3 --max-time 30 -H "@$headers" -o "$tmp/body" -w '%{http_code}' "$LATEST_RELEASE_URL"); then
  echo "error: could not read object0's latest release from the GitHub releases API ($LATEST_RELEASE_URL)" >&2
  exit 1
fi
case "$status" in
  2?? | 000) ;;
  *)
    echo "error: the GitHub releases API answered HTTP ${status:0:3} ($LATEST_RELEASE_URL)" >&2
    exit 1
    ;;
esac
tag=$(jq -r '.tag_name // empty' "$tmp/body" 2>/dev/null || true)
# v<major.minor.patch> with an optional prerelease; anything else is not a tag we build
if ! [[ "$tag" =~ ^v([0-9]+)\.([0-9]+)\.([0-9]+)(-[0-9A-Za-z.-]+)?$ ]]; then
  echo "error: the GitHub releases API's answer has no usable tag ($LATEST_RELEASE_URL): '${tag:0:80}'" >&2
  exit 1
fi

# below MIN_VERSION: compare major, minor, patch as numbers; a prerelease of MIN_VERSION is below it
read -r min_major min_minor min_patch <<<"${MIN_VERSION//./ }"
major=$((10#${BASH_REMATCH[1]}))
minor=$((10#${BASH_REMATCH[2]}))
patch=$((10#${BASH_REMATCH[3]}))
prerelease="${BASH_REMATCH[4]}"
below=false
if [ "$major" -ne "$min_major" ]; then
  [ "$major" -lt "$min_major" ] && below=true
elif [ "$minor" -ne "$min_minor" ]; then
  [ "$minor" -lt "$min_minor" ] && below=true
elif [ "$patch" -ne "$min_patch" ]; then
  [ "$patch" -lt "$min_patch" ] && below=true
elif [ -n "$prerelease" ]; then
  below=true
fi
if [ "$below" = true ]; then
  echo "no docs release yet: object0's latest release is $tag, and the docs first ship in v$MIN_VERSION" >&2
  exit 3
fi

if ! refs=$(git ls-remote --tags "$O0_REPO" "refs/tags/$tag"); then
  echo "error: no tag $tag can be confirmed: listing the tags of $O0_REPO failed (the latest release is $tag)" >&2
  exit 1
fi
if ! grep -qE "[[:space:]]refs/tags/${tag//./\\.}$" <<<"$refs"; then
  echo "error: no tag $tag in $O0_REPO (the latest release is $tag); production builds only from that tag" >&2
  exit 1
fi
echo "$tag"
