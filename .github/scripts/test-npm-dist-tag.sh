#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
routing_script="$script_dir/npm-dist-tag.sh"
workflow_file="$script_dir/../workflows/npm-release.yml"

assert_tag() {
    local ref="$1"
    local expected="$2"
    local actual

    actual="$(bash "$routing_script" "$ref")"
    if [[ "$actual" != "$expected" ]]; then
        printf 'Expected %s for %s, got %s\n' "$expected" "$ref" "$actual" >&2
        exit 1
    fi
}

assert_tag refs/heads/main next
assert_tag refs/heads/hotfix/fix hotfix
assert_tag refs/tags/v1.2.3 latest

if bash "$routing_script" refs/heads/feature/test >/dev/null 2>&1; then
    echo "Unsupported publish refs must fail" >&2
    exit 1
fi

if ! grep -Fq 'workflow_dispatch:' "$workflow_file" ||
    ! grep -Fq 'bash .github/scripts/npm-dist-tag.sh "$GITHUB_REF"' "$workflow_file"; then
    echo "The release workflow must route dispatch refs through the dist-tag helper" >&2
    exit 1
fi

publish_tag_uses="$(grep -Fc -- '--tag ${{ steps.dist-tag.outputs.tag }}' "$workflow_file")"
if [[ "$publish_tag_uses" != 2 ]]; then
    echo "Both publish steps must use the dist-tag helper output" >&2
    exit 1
fi
