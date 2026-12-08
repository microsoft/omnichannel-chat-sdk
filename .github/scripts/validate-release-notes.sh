#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
    echo "Usage: $0 <changelog-path> <version>" >&2
    exit 2
fi

changelog_path="$1"
version="$2"
heading="## [$version]"

if [[ ! -f "$changelog_path" ]]; then
    echo "Changelog file $changelog_path does not exist." >&2
    exit 1
fi

if ! awk -v heading="$heading" '
    $0 == heading || index($0, heading " - ") == 1 {
        found = 1
        next
    }
    found && /^## \[/ {
        exit
    }
    found && !/^#+[[:space:]]/ && /[^[:space:]]/ {
        has_notes = 1
    }
    END {
        exit !(found && has_notes)
    }
' "$changelog_path"; then
    echo "No non-empty changelog section exists for stable version $version." >&2
    exit 1
fi
