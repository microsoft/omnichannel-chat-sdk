#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 ]]; then
    echo "Usage: $0 <changelog-path> <version> [notes-output-path]" >&2
    exit 2
fi

changelog_path="$1"
version="$2"
notes_path="${3:-}"
heading="## [$version]"

if [[ ! -f "$changelog_path" ]]; then
    echo "Changelog file $changelog_path does not exist." >&2
    exit 1
fi

if ! NOTES_PATH="$notes_path" awk -v heading="$heading" '
    BEGIN {
        out = ENVIRON["NOTES_PATH"]
        if (out != "") {
            printf "" > out
        }
    }
    found && !in_comment && /^## \[/ {
        exit
    }
    {
        was_in_comment = in_comment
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
        if (!found) {
            if (!was_in_comment && ($0 == heading || index($0, heading " - ") == 1)) {
                found = 1
            }
            next
        }
        if (out != "") {
            print text > out
        }
        visible = text
        gsub(/<[^>]*>/, "", visible)
        if (visible !~ /^ ? ? ?#+([[:space:]]|$)/ && visible !~ /^ ? ? ?\[.*\]:/ && visible ~ /[[:alnum:]]/) {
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
