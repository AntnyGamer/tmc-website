#!/bin/bash
set -euo pipefail
base=http://127.0.0.1:4174
curl_opts=(--max-time 6 -H 'Host: www.themoralcoalition.org' -H 'X-Forwarded-Proto: https')
fail() { printf '%s\n' "$*" >&2; exit 1; }

systemctl is-active --quiet tmc-website.service || fail 'Production website service is inactive.'
[[ "$(curl -fsS "${curl_opts[@]}" "$base/healthz")" == ok ]] || fail 'Production website health response is incorrect.'
headers="$(curl -fsSI "${curl_opts[@]}" "$base/")"
if grep -qi '^x-robots-tag:.*noindex' <<<"$headers"; then fail 'Production home is marked noindex.'; fi
[[ "$(curl -sS "${curl_opts[@]}" -o /dev/null -w '%{http_code}' "$base/_manage/")" == 404 ]] || fail 'The public editor route is accessible.'
test "$(df -P /var/lib/tmc-website | awk 'NR==2 {gsub(/%/,"",$5); print $5}')" -lt 85 || fail 'Website state filesystem reached 85% capacity.'
marker=/var/lib/tmc-website-backup/latest.json
if (( "$(date +%s)" - "$(stat -c %Y "$marker" 2>/dev/null || echo 0)" > 12600 )); then fail 'No verified production website backup within three and a half hours.'; fi
printf '%s\n' 'Production website, editor isolation, disk, and backup checks passed.'
