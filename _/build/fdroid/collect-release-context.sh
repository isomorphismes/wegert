#!/usr/bin/env bash
# Read-only collection for release promotion; no tag or release writes here.
set -euo pipefail
[[ $# == 1 ]] || { echo 'usage: collect-release-context.sh OUTPUT_DIRECTORY' >&2; exit 2; }
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
: "${AICI_POLICY_CHECKOUT:?pinned AICI checkout required}"
: "${SOURCE_SHA:?exact source required}"
: "${ANDROID_RUN_ID:?Android run required}"
: "${FDROID_RUN_ID:?F-Droid run required}"
[[ $SOURCE_SHA =~ ^[0-9a-f]{40}$ && $ANDROID_RUN_ID =~ ^[1-9][0-9]*$ && $FDROID_RUN_ID =~ ^[1-9][0-9]*$ ]]
: "${DEFAULT_BRANCH:?trusted repository default branch required}"
[[ ${GITHUB_REPOSITORY:-} == isomorphismes/wegert && ${GITHUB_REF:-} == "refs/heads/$DEFAULT_BRANCH" && ${GITHUB_EVENT_NAME:-} == workflow_dispatch ]]
[[ $(git -C "$root" rev-parse HEAD) == "${GITHUB_WORKFLOW_SHA:?workflow policy revision required}" ]]
git -C "$root" merge-base --is-ancestor "$SOURCE_SHA" HEAD
git -C "$AICI_POLICY_CHECKOUT" fetch --no-tags origin HEAD
git -C "$AICI_POLICY_CHECKOUT" merge-base --is-ancestor HEAD FETCH_HEAD
gate="$AICI_POLICY_CHECKOUT/release-promotion/gate.sh"
[[ ! -e $1 ]] || { echo 'Evidence output must be new; stale files are not reusable' >&2; exit 1; }
mkdir -p "$1"
out=$(cd "$1" && pwd)
value() { bash "$gate" property "$1" "$2"; }
run_branch=$DEFAULT_BRANCH
history="_/build/fdroid/history/$SOURCE_SHA.properties"
if git -C "$root" cat-file -e "HEAD:$history" 2>/dev/null; then
    # Read only the record in the reviewed policy commit. Never derive trust
    # from the candidate branch or a user-supplied run response.
    git -C "$root" show "HEAD:$history" > "$out/history.properties"
    run_branch=$(value "$out/history.properties" branch)
fi
verify_push() {
    local lane=$1 record=$2 id=$3 path=$4
    bash "$gate" verify-run "$record" "$GITHUB_REPOSITORY" "$SOURCE_SHA" "$id" "$path" "$run_branch"
    if [[ -f $out/history.properties ]]; then
        [[ $(value "$out/history.properties" "${lane}_run") == "$id" ]]
        [[ $(value "$out/history.properties" "${lane}_attempt") == "$(jq -r '.run_attempt' "$record")" ]]
    fi
}

restore_original_zip() {
    local kind=$1 blob checksum zip="$out/$1.zip"
    blob=$(value "$out/history.properties" "${kind}_blob")
    checksum=$(value "$out/history.properties" "${kind}_sha256")
    [[ $blob =~ ^[0-9a-f]{40}$ && $checksum =~ ^[0-9a-f]{64}$ ]]
    gh api -H 'Accept: application/vnd.github.raw+json' "repos/$GITHUB_REPOSITORY/git/blobs/$blob" > "$zip"
    printf '%s  %s\n' "$checksum" "$zip" | sha256sum --check --strict
    [[ $(git hash-object "$zip") == "$blob" ]]
    unzip -q "$zip" -d "$out/$kind"
}

for lane in android fdroid; do
    if [[ $lane == android ]]; then id=$ANDROID_RUN_ID; path=.github/workflows/android.yml
    else id=$FDROID_RUN_ID; path=.github/workflows/fdroid-build.yml; fi
    gh api "repos/$GITHUB_REPOSITORY/actions/runs/$id" > "$out/$lane-run.json"
    verify_push "$lane" "$out/$lane-run.json" "$id" "$path"
done
git -C "$root" show "$SOURCE_SHA:_/build/fdroid/release.properties" > "$out/release.properties"
version=$(value "$out/release.properties" versionName)
code=$(value "$out/release.properties" versionCode)
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $code =~ ^[1-9][0-9]*$ ]]
case ${RECOVER_ARCHIVES:-false} in
    false)
        gh run download "$FDROID_RUN_ID" --repo "$GITHUB_REPOSITORY" --name wegert-fdroid-device-candidate --dir "$out/candidate"
        gh run download "$FDROID_RUN_ID" --repo "$GITHUB_REPOSITORY" --name wegert-fdroid-unsigned --dir "$out/unsigned" ;;
    true)
        restore_original_zip candidate
        restore_original_zip unsigned ;;
    *) echo 'Invalid archive recovery selection' >&2; exit 1 ;;
esac
properties="$out/candidate/candidate.properties"
candidate="$out/candidate/zero-infinity-$version-device-candidate.apk"
unsigned="$out/unsigned/wegert-$version-fdroid-unsigned.apk"
[[ -s $candidate && -f $candidate && ! -L $candidate && -s $unsigned && -f $unsigned && ! -L $unsigned ]]
[[ $(value "$properties" source_sha) == "$SOURCE_SHA" ]]
[[ $(value "$properties" version_name) == "$version" && $(value "$properties" version_code) == "$code" ]]
[[ $(value "$properties" ndk_revision) == "$(value "$out/release.properties" ndk)" ]]
[[ $(value "$properties" signing) == test-only && $(value "$properties" payload_comparison) == PASS ]]
signed_hash=$(sha256sum "$candidate" | awk '{print $1}')
unsigned_hash=$(sha256sum "$unsigned" | awk '{print $1}')
[[ $(value "$properties" candidate_apk_sha256) == "$signed_hash" && $(value "$properties" unsigned_apk_sha256) == "$unsigned_hash" ]]
attempt=$(jq -r '.run_attempt|tostring' "$out/fdroid-run.json")
# Detect a rerun started while artifacts were being collected.
gh api "repos/$GITHUB_REPOSITORY/actions/runs/$FDROID_RUN_ID" > "$out/fdroid-run-after.json"
verify_push fdroid "$out/fdroid-run-after.json" "$FDROID_RUN_ID" .github/workflows/fdroid-build.yml
[[ $(jq -r '.run_attempt|tostring' "$out/fdroid-run-after.json") == "$attempt" ]]
jq -n --arg repo "$GITHUB_REPOSITORY" --arg source "$SOURCE_SHA" \
    --arg run "$FDROID_RUN_ID" --arg attempt "$attempt" --arg version "$version" --arg code "$code" \
    --arg signed "$signed_hash" --arg unsigned "$unsigned_hash" \
    --arg built "$(jq -r '.created_at' "$out/fdroid-run.json")" \
    '{schema:"release-context-v1",built_at:$built,
      binding:{repository:$repo,source_sha:$source,fdroid_run_id:$run,fdroid_run_attempt:$attempt,
        package_id:"org.isomorphisms.wegert",version_name:$version,version_code:$code,
        candidate_apk_sha256:$signed,unsigned_apk_sha256:$unsigned},
      required_checks:["replacement_install","launcher_identity","zero_placement","pole_placement",
        "factor_drag","pan","pinch","clear","android_back","render","background_resume","relaunch"]}' > "$out/context.json"
jq '{schema:"physical-acceptance-v1",binding,decision:"NOT_RUN",observed_by:"",report_reference:"",
    observed_at:null,device:{kind:"physical",model:"",android_version:""},
    checks:(.required_checks | map({key:.,value:{result:"NOT_RUN",detail:""}}) | from_entries)}' \
    "$out/context.json" > "$out/acceptance-draft.json"
printf 'Collected exact candidate %s; physical acceptance remains NOT_RUN\n' "$signed_hash"
