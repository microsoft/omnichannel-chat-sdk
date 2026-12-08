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
    function strip_empty_links(s,    start, rest, i, depth, c) {
        while ((start = index(s, "[](")) > 0) {
            rest = substr(s, start + 3)
            depth = 1
            for (i = 1; i <= length(rest) && depth > 0; i++) {
                c = substr(rest, i, 1)
                if (c == "(") {
                    depth++
                } else if (c == ")") {
                    depth--
                }
            }
            s = substr(s, 1, start - 1) substr(rest, i)
        }
        return s
    }
    BEGIN {
        out = ENVIRON["NOTES_PATH"]
        title_line = "^[ \t]*[\"(" sprintf("%c", 39) "]"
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
        gsub(/&[#0-9A-Za-z]+;/, "", visible)
        visible = strip_empty_links(visible)
        counted = 0
        is_item = (visible ~ /^ ? ? ?([-*+]|[0-9]+[.)])([[:space:]]|$)/)
        if (last_counted && !para_item && visible ~ /^ ? ? ?(=+|-+)[ \t]*$/) {
            notes -= para
            para = 0
        } else if (!(last_ref && visible ~ title_line) && visible !~ /^ ? ? ?#+([[:space:]]|$)/ && visible !~ /^ ? ? ?\[.*\]:/ && visible ~ /[[:alnum:]]/) {
            notes++
            counted = 1
            if (last_counted && !is_item) {
                para++
            } else {
                para = 1
                para_item = is_item
            }
        }
        last_counted = counted
        last_ref = (visible ~ /^ ? ? ?\[.*\]:/)
    }
    END {
        exit !(found && notes > 0)
    }
' "$changelog_path"; then
    echo "No non-empty changelog section exists for stable version $version." >&2
    exit 1
fi
