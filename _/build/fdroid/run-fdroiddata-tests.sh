#!/usr/bin/env bash
set -euo pipefail

# Run the relevant fdroiddata merge-request checks in the same production-like
# buildserver image used by fdroid/fdroiddata. This wrapper intentionally uses
# the image instead of embedding fdroidserver as a submodule: the repository
# alone does not include F-Droid's Android SDK, NDK, scanner, or Debian build
# environment.

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
output_dir="${FDROID_OUTPUT_DIR:-$repo_root/build/fdroiddata}"
# fdroiddata buildserver-trixie, https://gitlab.com/fdroid/fdroiddata/-/jobs/19012876183
readonly digest=sha256:dee12d536b891127ee984a699ce6542486f652b740f9f8ed56a9fa5b9c8a2bf2
image="${FDROID_BUILDSERVER_IMAGE:-registry.gitlab.com/fdroid/fdroidserver@$digest}"
[[ $image == ?*@"$digest" && $image != -* && $image != *[[:space:]]* ]] || {
    echo "Buildserver mirror must preserve the approved digest $digest" >&2
    exit 1
}
source_revision="${SOURCE_REVISION:-$(git -C "$repo_root" rev-parse HEAD)}"
source_repo="${SOURCE_REPO:-https://github.com/isomorphismes/wegert.git}"

command -v docker >/dev/null 2>&1 || {
    echo "docker is required to run F-Droid's production buildserver image" >&2
    exit 1
}
[[ "$source_revision" =~ ^[0-9a-f]{40}$ ]]
if [[ $# == 1 && $1 == --check-image ]]; then
    exec docker buildx imagetools inspect "$image"
fi
[[ $# == 0 ]] || { echo 'Expected no arguments or --check-image' >&2; exit 2; }

# Fail before pulling the large build image when the exact immutable source is
# not available from the repository that fdroidserver will clone.
remote_refs="$(git ls-remote "$source_repo")"
awk -v source="$source_revision" '$1 == source { seen = 1 } END { exit !seen }' <<< "$remote_refs" || {
    echo "source revision is not the tip of a public ref: $source_revision" >&2
    echo "push the branch first, then rerun this test" >&2
    exit 1
}

mkdir -p "$output_dir"
output_dir="$(cd "$output_dir" && pwd)"

docker pull "$image"
image_id=$(docker image inspect --format '{{.Id}}' "$image")
printf 'source=%s\nimage=%s\nimage_id=%s\n' "$source_revision" "$image" "$image_id" | tee "$output_dir/buildserver.properties"
docker run --pull=never --rm \
    --volume "$repo_root:/workspace/wegert:ro" \
    --volume "$output_dir:/output" \
    --env SOURCE_REPO="$source_repo" \
    --env SOURCE_REVISION="$source_revision" \
    --env RELEASE_MODE="${RELEASE_MODE:-candidate}" \
    "$image" \
    /workspace/wegert/fdroid/test-inside-buildserver.sh
