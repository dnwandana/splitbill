#!/usr/bin/env bash
# Checks the admission gate of /api/parse on a running server.
# Every request is an empty multipart form. The handler rejects it with 400
# before the OpenRouter call, so this script never spends the API key.
# A 400 means "admitted". 413, 429, and 503 mean "stopped".
#
# Start a NEW server process for each run. The 20/hour limit stays in the
# process, so a second run against the same process starts with 429s.
#
# Requirements:
# - Start the app with TRUST_PROXY=true. Without it, all checks share the
#   bucket of 127.0.0.1, and path-spellings and xff-rotation fail.
# - Send the requests to the app directly, not through nginx. nginx accepts
#   the declared 11 MB body and waits for it, and its limit_req adds 429s.
#
# Usage: scripts/smoke-parse-admission.sh <base-url>
set -u

if [ "$#" -ne 1 ]; then
  echo "usage: $0 <base-url>" >&2
  exit 2
fi

BASE="${1%/}"
FAILED=0
BOUNDARY='smoke'
EMPTY_FORM=$'--smoke--\r\n'

# Prints a random first XFF entry. The admission gate must ignore it.
random_ip() {
  echo "198.51.100.$((RANDOM % 254 + 1))"
}

# Sends one empty form to <path> with "X-Forwarded-For: <random>, <last-ip>".
# Extra arguments go to curl. Prints the HTTP status code (000 on a curl error).
post_form() {
  local path="$1" last_ip="$2"
  shift 2
  curl -sS --path-as-is --max-time 30 -o /dev/null -w '%{http_code}' \
    -X POST \
    -H "Content-Type: multipart/form-data; boundary=$BOUNDARY" \
    -H "X-Forwarded-For: $(random_ip), $last_ip" \
    --data-binary "$EMPTY_FORM" \
    "$@" \
    "$BASE$path"
}

# Prints "PASS <check>" or "FAIL <check> (...)". Records a failure.
report() {
  local check="$1" got="$2" want="$3"
  if [ "$got" = "$want" ]; then
    echo "PASS $check"
  else
    echo "FAIL $check (expected: $want; got: $got)"
    FAILED=1
  fi
}

# declared-11mb (last XFF entry 203.0.113.1): a declared 11 MB body gets 413
# before the rate limit. Six requests on one key all get 413, which shows
# that the 413 uses no budget.
check_declared_11mb() {
  local got=''
  for _ in 1 2 3 4 5 6; do
    got="$got $(post_form /api/parse 203.0.113.1 -H 'Content-Length: 11534336')"
  done
  report declared-11mb "${got# }" '413 413 413 413 413 413'
}

# chunked-12mb (last XFF entry 203.0.113.2): a chunked 12 MB body gets 413
# from the capped read.
check_chunked_12mb() {
  local got
  got=$(head -c $((12 * 1024 * 1024)) /dev/zero | curl -sS --path-as-is --max-time 30 \
    -o /dev/null -w '%{http_code}' -X POST -H 'Expect:' -H 'Transfer-Encoding: chunked' \
    -H "Content-Type: multipart/form-data; boundary=$BOUNDARY" \
    -H "X-Forwarded-For: $(random_ip), 203.0.113.2" \
    --data-binary @- "$BASE/api/parse")
  report chunked-12mb "$got" '413'
}

# path-spellings (last XFF entry 203.0.113.3): all spellings that the router
# sends to the parse handler share one bucket. 5 x 400, then 429.
check_path_spellings() {
  local paths=(/api/parse /api/parse/ /%61pi/parse /api/par%73e /api/parse /api/parse/)
  local got='' p
  for p in "${paths[@]}"; do
    got="$got $(post_form "$p" 203.0.113.3)"
  done
  report path-spellings "${got# }" '400 400 400 400 400 429'
}

# xff-rotation (last XFF entry 203.0.113.4): a new first XFF entry on each
# request does not give a new budget. 5 x 400, then 429.
check_xff_rotation() {
  local got=''
  for _ in 1 2 3 4 5 6; do
    got="$got $(post_form /api/parse 203.0.113.4)"
  done
  report xff-rotation "${got# }" '400 400 400 400 400 429'
}

check_declared_11mb
check_chunked_12mb
check_path_spellings
check_xff_rotation

exit "$FAILED"
