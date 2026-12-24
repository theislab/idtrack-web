#!/usr/bin/env bash
# Print the commit of these files as a build names it (IDTRACK_WEB_COMMIT; `commit` of /api/v1/version): the whole
# commit, with "-dirty" after it where a file git does not ignore was changed or added since. Files exported by
# `git archive` (GitHub's archives of a release are) name the commit they were exported from, which git writes below
# (.gitattributes). Files that are neither: nothing is printed, and why is said; the build then states no commit.
#
#   deploy/commit.sh
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck disable=SC2016 # git's own mark, which nothing expands here
exported='$Format:%H$'
if [[ "$exported" =~ ^[0-9a-f]{40}$ ]]; then
    echo "$exported"
elif [[ "$(git -C "$root" rev-parse --show-prefix 2>/dev/null || echo none)" != "" ]]; then
    echo "commit: $root is no checkout git can read, and no export of one: its commit is not known" >&2
else
    commit="$(git -C "$root" rev-parse --verify HEAD)"
    [[ -z "$(git -C "$root" status --porcelain)" ]] || commit+=-dirty
    echo "$commit"
fi
