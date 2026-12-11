#!/usr/bin/env bash
# Smoke test: is the deployed app up and are the major pieces alive? Sends NO emails.
URL="${1:-https://gl-creator-outreach-radhi2.vercel.app}"
fail=0
check() { # name, ok
  if [ "$2" = "1" ]; then echo "✓ $1"; else echo "✗ $1"; fail=1; fi
}
code() { curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$@"; }
ms() { curl -s -o /dev/null -w '%{time_total}' --max-time 15 "$@" | awk '{printf "%d", $1*1000}'; }

check "home page 200"            "$([ "$(code $URL/)" = 200 ] && echo 1)"
check "status page 200"          "$([ "$(code $URL/status)" = 200 ] && echo 1)"
check "how-it-works page 200"    "$([ "$(code $URL/how-it-works)" = 200 ] && echo 1)"
H=$(curl -s --max-time 15 $URL/api/health)
check "health ok"                "$(echo "$H" | grep -q '"ok":true' && echo 1)"
check "email mode live"          "$(echo "$H" | grep -q '"email_mode":"live"' && echo 1)"
check "database is neon"         "$(echo "$H" | grep -q '"database":"neon"' && echo 1)"
check "AI configured"            "$(echo "$H" | grep -q '"ai":"gemini' && echo 1)"
check "Gmail sending healthy"    "$(echo "$H" | grep -q '"gmail":"ok"' && echo 1)"
check "status API returns checks" "$(curl -s --max-time 15 $URL/api/status | grep -q '"checks"' && echo 1)"
check "bad upload rejected (400)" "$([ "$(code -X POST -F file=@/etc/hosts $URL/api/campaigns)" = 400 ] && echo 1)"
T=$(ms $URL/api/health); check "health responds under 2000 ms (${T} ms)" "$([ "$T" -lt 2000 ] && echo 1)"
exit $fail
