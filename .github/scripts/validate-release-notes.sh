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
    found {
        line = $0
        text = ""
        while (line != "") {
            if (in_comment) {
                end = index(line, "-->")
                if (end == 0) {
                    line = ""
                } else {
                    line = substr(line, end + 3)
                    in_comment = 0
                }
            } else {
                start = index(line, "<!--")
                if (start == 0) {
                    text = text line
                    line = ""
                } else {
                    text = text substr(line, 1, start - 1)
                    line = substr(line, start + 4)
                    in_comment = 1
                }
            }
        }
        if (text !~ /^ ? ? ?#+([[:space:]]|$)/ && text ~ /[^[:space:]]/) {
            has_notes = 1
        }
    }
    END {
        exit !(found && has_notes)
    }
' "$changelog_path"; then
    echo "No non-empty changelog section exists for stable version $version." >&2
    exit 1
fi
