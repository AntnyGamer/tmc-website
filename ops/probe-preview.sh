#!/bin/bash
set -euo pipefail
base=http://127.0.0.1:4173
limit=12600
fail() { printf '%s\n' "$*" >&2; exit 1; }
systemctl is-active --quiet tmc-website-preview.service || fail 'Website preview service is inactive.'
[[ "$(curl -fsS --max-time 5 "$base/healthz")" == ok ]] || fail 'Website health response is incorrect.'
headers=$(curl -fsSI --max-time 8 "$base/")
grep -qi '^x-robots-tag: noindex' <<<"$headers" || fail 'Website preview is missing its noindex header.'
[[ "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$base/_manage/")" == 404 ]] || fail 'Direct website editor access is unexpectedly available.'
test "$(df -P /var/lib/tmc-website-preview | awk 'NR==2 {gsub(/%/,"",$5); print $5}')" -lt 85 || fail 'Website state filesystem is at or above 85% capacity.'
if (( "$(date +%s)" - "$(stat -c %Y /var/lib/tmc-website-preview-backup/latest.json 2>/dev/null || echo 0)" > limit )); then
 fail 'No verified website backup within the last three and a half hours.'
fi
printf '%s\n' 'Website preview, editor isolation, disk and backup freshness checks passed.'
