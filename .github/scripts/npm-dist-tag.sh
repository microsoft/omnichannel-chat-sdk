#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
    refs/heads/main)
        printf 'next\n'
        ;;
    refs/heads/hotfix/*)
        printf 'hotfix\n'
        ;;
    refs/tags/v*)
        printf 'latest\n'
        ;;
    *)
        exit 1
        ;;
esac
