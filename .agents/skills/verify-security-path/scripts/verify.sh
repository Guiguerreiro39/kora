#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/../../../.." && pwd)"
API_DIR="${REPO_ROOT}/api"
WEB_DIR="${REPO_ROOT}/web"

STATE_DIR="${VERIFY_STATE_DIR:-${TMPDIR:-/tmp}/verify-security-path/state}"
EVIDENCE_DIR="${VERIFY_EVIDENCE_DIR:-${TMPDIR:-/tmp}/verify-security-path/evidence}"
LEARNER_EMAIL="${VERIFY_LEARNER_EMAIL:-learner@example.com}"
LEARNER_PASSWORD="${VERIFY_LEARNER_PASSWORD:-verify-only-learner-password}"

API_URL="http://localhost:9999"
WEB_URL="http://localhost:3001"

API_PID_FILE="${STATE_DIR}/api.pid"
WEB_PID_FILE="${STATE_DIR}/web.pid"
API_LOG_FILE="${STATE_DIR}/api.log"
WEB_LOG_FILE="${STATE_DIR}/web.log"

if [[ -n "${COREPACK_HOME:-}" ]]; then
  export COREPACK_HOME
fi

usage() {
  cat <<'EOF' >&2
Usage: verify.sh <command> [args]

Commands:
  launch            Migrate, seed, and start api (:9999) and web (:3001)
  doctor            Read-only check of api/web pids, ports, and endpoints
  drive <feature>   Run feature check: login-page | session-redirect | sign-in | home | roadmap | completions | tick-undo | streak | badges | unlock-band
  cleanup           Stop recorded api/web process groups and remove state DB/pids
EOF
  exit 2
}

ensure_deps() {
  local dir="$1"
  if [[ ! -d "${dir}/node_modules" ]]; then
    echo "Installing dependencies in ${dir}..."
    (cd "$dir" && pnpm install --frozen-lockfile)
  fi
}

cmd_launch() {
  mkdir -p "$STATE_DIR" "$EVIDENCE_DIR"

  if curl -s --max-time 2 -o /dev/null "${API_URL}/health" 2>/dev/null \
    || curl -s --max-time 2 -o /dev/null "${API_URL}/" 2>/dev/null; then
    echo "ERROR: Port 9999 is already answering. Run 'doctor' or 'cleanup' first (never double-drive)." >&2
    exit 1
  fi

  if curl -s --max-time 2 -o /dev/null "${WEB_URL}/login" 2>/dev/null \
    || curl -s --max-time 2 -o /dev/null "${WEB_URL}/" 2>/dev/null; then
    echo "ERROR: Port 3001 is already answering. Run 'doctor' or 'cleanup' first (never double-drive)." >&2
    exit 1
  fi

  ensure_deps "$API_DIR"
  ensure_deps "$WEB_DIR"

  rm -f "${STATE_DIR}"/verify.db*

  (
    cd "$API_DIR"
    export NODE_ENV=development
    export PORT=9999
    export DATABASE_URL="file:${STATE_DIR}/verify.db"
    export BETTER_AUTH_SECRET="verify-only-secret-0123456789abcdef"
    export BETTER_AUTH_URL="http://localhost:9999"
    export CORS_ORIGINS="http://localhost:3001"
    export LOG_LEVEL=info
    export LEARNER_EMAIL
    export LEARNER_PASSWORD
    pnpm db:migrate
    pnpm db:seed
    setsid nohup pnpm dev >"$API_LOG_FILE" 2>&1 </dev/null &
    echo $! >"$API_PID_FILE"
  )

  (
    cd "$WEB_DIR"
    export API_INTERNAL_URL="http://localhost:9999"
    setsid nohup pnpm dev >"$WEB_LOG_FILE" 2>&1 </dev/null &
    echo $! >"$WEB_PID_FILE"
  )

  local api_ready=0
  local web_ready=0
  local deadline=$((SECONDS + 60))

  while (( SECONDS < deadline )); do
    if (( api_ready == 0 )); then
      local ready_body=""
      if ready_body="$(curl -fsS --max-time 2 "${API_URL}/ready" 2>/dev/null)" \
        && printf '%s' "$ready_body" | grep -Eq '"status"[[:space:]]*:[[:space:]]*"ok"'; then
        api_ready=1
      fi
    fi

    if (( web_ready == 0 )); then
      local web_code=""
      web_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 "${WEB_URL}/login" 2>/dev/null || true)"
      if [[ "$web_code" == "200" ]]; then
        web_ready=1
      fi
    fi

    if (( api_ready == 1 && web_ready == 1 )); then
      echo "Launched api (pid=$(cat "$API_PID_FILE")) on ${API_URL} and web (pid=$(cat "$WEB_PID_FILE")) on ${WEB_URL}"
      return 0
    fi

    sleep 1
  done

  echo "ERROR: Timed out after 60s waiting for servers (api_ready=${api_ready}, web_ready=${web_ready})." >&2
  echo "--- tail ${API_LOG_FILE} ---" >&2
  tail -n 40 "$API_LOG_FILE" >&2 || true
  echo "--- tail ${WEB_LOG_FILE} ---" >&2
  tail -n 40 "$WEB_LOG_FILE" >&2 || true
  exit 1
}

cmd_doctor() {
  local failed=0
  local api_pid=""
  local api_pgid=""
  local web_pid=""

  if [[ -f "$API_PID_FILE" ]]; then
    api_pid="$(tr -d '[:space:]' < "$API_PID_FILE")"
  fi
  if [[ -n "$api_pid" && "$api_pid" =~ ^[0-9]+$ ]] && kill -0 "$api_pid" 2>/dev/null; then
    api_pgid="$(ps -o pgid= -p "$api_pid" 2>/dev/null | tr -d '[:space:]' || true)"
    echo "api pid: ${api_pid} (alive, pgid=${api_pgid:-unknown})"
  else
    echo "api pid: ${api_pid:-missing} (not alive)"
    failed=1
  fi

  if command -v ss >/dev/null 2>&1; then
    local ss_lines=""
    ss_lines="$(ss -ltnp '( sport = :9999 )' 2>/dev/null | tail -n +2 || true)"
    if [[ -z "$ss_lines" ]]; then
      echo "api port 9999 listener: none found"
      failed=1
    else
      local listener_pids=""
      listener_pids="$(printf '%s\n' "$ss_lines" | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u || true)"
      if [[ -z "$listener_pids" ]]; then
        echo "api port 9999 listener: listening (ss did not expose pid metadata; pgid match skipped)"
      elif [[ -z "$api_pgid" ]]; then
        echo "api port 9999 listener: pids=${listener_pids//$'\n'/,} (cannot match; api pgid unknown)"
        failed=1
      else
        local matched=0
        local lpid=""
        local lpgid=""
        for lpid in $listener_pids; do
          lpgid="$(ps -o pgid= -p "$lpid" 2>/dev/null | tr -d '[:space:]' || true)"
          if [[ "$lpgid" == "$api_pgid" ]]; then
            matched=1
            echo "api port 9999 listener: pid=${lpid} pgid=${lpgid} (matches api pgid=${api_pgid})"
          fi
        done
        if (( matched == 0 )); then
          echo "api port 9999 listener: pids=${listener_pids//$'\n'/,} do NOT match api pgid=${api_pgid}"
          failed=1
        fi
      fi
    fi
  else
    echo "api port 9999 listener check: skipped (ss not available)"
  fi

  local health_resp=""
  local health_code=""
  local health_body=""
  if health_resp="$(curl -sS --max-time 5 -w '\n%{http_code}' "${API_URL}/health" 2>/dev/null)"; then
    health_code="${health_resp##*$'\n'}"
    health_body="${health_resp%$'\n'*}"
  else
    health_code="000"
    health_body="(request failed)"
  fi
  echo "api GET /health (${health_code}): ${health_body}"
  if [[ "$health_code" != "200" ]]; then
    failed=1
  fi

  local ready_resp=""
  local ready_code=""
  local ready_body=""
  if ready_resp="$(curl -sS --max-time 5 -w '\n%{http_code}' "${API_URL}/ready" 2>/dev/null)"; then
    ready_code="${ready_resp##*$'\n'}"
    ready_body="${ready_resp%$'\n'*}"
  else
    ready_code="000"
    ready_body="(request failed)"
  fi
  echo "api GET /ready (${ready_code}): ${ready_body}"
  if [[ "$ready_code" != "200" ]] || ! printf '%s' "$ready_body" | grep -Eq '"status"[[:space:]]*:[[:space:]]*"ok"'; then
    failed=1
  fi

  if [[ -f "$WEB_PID_FILE" ]]; then
    web_pid="$(tr -d '[:space:]' < "$WEB_PID_FILE")"
  fi
  if [[ -n "$web_pid" && "$web_pid" =~ ^[0-9]+$ ]] && kill -0 "$web_pid" 2>/dev/null; then
    echo "web pid: ${web_pid} (alive)"
  else
    echo "web pid: ${web_pid:-missing} (not alive)"
    failed=1
  fi

  local web_code=""
  web_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "${WEB_URL}/login" 2>/dev/null || true)"
  web_code="${web_code:-000}"
  echo "web GET /login status: ${web_code}"
  if [[ "$web_code" != "200" ]]; then
    failed=1
  fi

  exit "$failed"
}

find_browser() {
  if command -v google-chrome >/dev/null 2>&1; then
    echo "google-chrome"
  elif command -v chromium >/dev/null 2>&1; then
    echo "chromium"
  elif command -v chromium-browser >/dev/null 2>&1; then
    echo "chromium-browser"
  else
    echo ""
  fi
}

drive_login_page() {
  local run_dir="$1"

  curl -sS -D "${run_dir}/headers.txt" "${WEB_URL}/login" > "${run_dir}/login.html" || return 1
  if ! grep -qi "sign in" "${run_dir}/login.html"; then
    echo "FAIL: login.html does not contain 'Sign in'" >&2
    return 1
  fi

  local browser=""
  browser="$(find_browser)"
  if [[ -n "$browser" ]]; then
    "$browser" \
      --headless=new \
      --disable-gpu \
      --no-sandbox \
      --window-size=1280,900 \
      --virtual-time-budget=8000 \
      "--screenshot=${run_dir}/login.png" \
      "${WEB_URL}/login" >/dev/null 2>&1 || return 1

    "$browser" \
      --headless=new \
      --disable-gpu \
      --no-sandbox \
      --window-size=1280,900 \
      --virtual-time-budget=8000 \
      --dump-dom \
      "${WEB_URL}/login" > "${run_dir}/login.dom.html" 2>/dev/null || return 1

    if ! grep -q 'name="email"' "${run_dir}/login.dom.html"; then
      echo 'FAIL: login.dom.html does not contain name="email"' >&2
      return 1
    fi
    if ! grep -q 'name="password"' "${run_dir}/login.dom.html"; then
      echo 'FAIL: login.dom.html does not contain name="password"' >&2
      return 1
    fi
  else
    echo "Note: google-chrome/chromium not found on PATH; skipped headless screenshot and DOM dump."
  fi
}

drive_session_redirect() {
  local run_dir="$1"

  curl -sS -o "${run_dir}/root.html" -w '%{http_code} %{redirect_url}\n' "${WEB_URL}/" > "${run_dir}/result.txt" || return 1

  local http_code=""
  local redirect_url=""
  read -r http_code redirect_url < "${run_dir}/result.txt" || true

  local contains_sign_in="false"
  if grep -qi "sign in" "${run_dir}/root.html"; then
    contains_sign_in="true"
  fi

  {
    echo "http_code=${http_code}"
    echo "redirect_url=${redirect_url}"
    echo "contains_sign_in=${contains_sign_in}"
  } > "${run_dir}/analysis.txt"

  if [[ "$http_code" =~ ^3[0-9]{2}$ && "$redirect_url" == *"/login"* ]]; then
    return 0
  fi

  if [[ "$http_code" == "200" && "$contains_sign_in" == "true" ]]; then
    return 0
  fi

  echo "FAIL: GET ${WEB_URL}/ returned http_code=${http_code}, redirect_url=${redirect_url}, contains_sign_in=${contains_sign_in}" >&2
  return 1
}

drive_sign_in() {
  local run_dir="$1"
  mkdir -p "$STATE_DIR"
  local cookie_jar="${STATE_DIR}/cookies.txt"
  local raw_sign_in="${STATE_DIR}/sign-in.raw.json"
  rm -f "$cookie_jar" "$raw_sign_in"

  local sign_in_body=""
  sign_in_body="$(printf '{"email":"%s","password":"%s"}' "$LEARNER_EMAIL" "$LEARNER_PASSWORD")"

  local sign_in_code=""
  sign_in_code="$(curl -sS \
    -c "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$sign_in_body" \
    -o "$raw_sign_in" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || { rm -f "$raw_sign_in"; return 1; }

  sed -E 's/"token"[[:space:]]*:[[:space:]]*"[^"]*"/"token":"<redacted>"/g' "$raw_sign_in" > "${run_dir}/sign-in.json"
  rm -f "$raw_sign_in"

  if [[ "$sign_in_code" != "200" ]]; then
    echo "FAIL: POST ${WEB_URL}/api/auth/sign-in/email returned HTTP ${sign_in_code}" >&2
    return 1
  fi

  local dash_code=""
  dash_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/dashboard.html" \
    -w '%{http_code}' \
    "${WEB_URL}/")" || return 1

  if [[ "$dash_code" != "200" ]]; then
    echo "FAIL: GET ${WEB_URL}/ with session cookie returned HTTP ${dash_code}" >&2
    return 1
  fi

  if ! grep -Fqi -- "$LEARNER_EMAIL" "${run_dir}/dashboard.html" \
    && ! grep -Fq "Learner" "${run_dir}/dashboard.html"; then
    echo "FAIL: dashboard.html does not contain '${LEARNER_EMAIL}' or 'Learner'" >&2
    return 1
  fi

  local me_code=""
  me_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/me.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/me")" || return 1

  if [[ "$me_code" != "200" ]]; then
    echo "FAIL: GET ${API_URL}/api/v1/me returned HTTP ${me_code}" >&2
    return 1
  fi

  if ! grep -Fqi -- "$LEARNER_EMAIL" "${run_dir}/me.json"; then
    echo "FAIL: me.json does not contain '${LEARNER_EMAIL}'" >&2
    return 1
  fi

  local wrong_pw_body=""
  wrong_pw_body="$(printf '{"email":"%s","password":"wrong-password-for-verify"}' "$LEARNER_EMAIL")"

  local wrong_pw_code=""
  wrong_pw_code="$(curl -sS \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$wrong_pw_body" \
    -o "${run_dir}/sign-in-wrong-password.json" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || return 1

  if [[ "$wrong_pw_code" != "401" ]]; then
    echo "FAIL: POST ${WEB_URL}/api/auth/sign-in/email with wrong password returned HTTP ${wrong_pw_code} (expected 401)" >&2
    return 1
  fi

  local sign_up_code=""
  sign_up_code="$(curl -sS \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d '{"email":"new-user@example.com","password":"new-user-password-123","name":"New User"}' \
    -o "${run_dir}/sign-up.json" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-up/email")" || return 1

  if [[ ! "$sign_up_code" =~ ^4[0-9]{2}$ ]]; then
    echo "FAIL: POST ${WEB_URL}/api/auth/sign-up/email returned HTTP ${sign_up_code} (expected 4xx)" >&2
    return 1
  fi
}

drive_home() {
  local run_dir="$1"
  mkdir -p "$STATE_DIR"
  local cookie_jar="${STATE_DIR}/cookies.txt"
  local raw_sign_in="${STATE_DIR}/sign-in.raw.json"
  rm -f "$cookie_jar" "$raw_sign_in"

  local sign_in_body=""
  sign_in_body="$(printf '{"email":"%s","password":"%s"}' "$LEARNER_EMAIL" "$LEARNER_PASSWORD")"

  local sign_in_code=""
  sign_in_code="$(curl -sS \
    -c "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$sign_in_body" \
    -o "$raw_sign_in" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || { rm -f "$raw_sign_in"; return 1; }
  rm -f "$raw_sign_in"

  if [[ "$sign_in_code" != "200" ]]; then
    echo "FAIL: POST ${WEB_URL}/api/auth/sign-in/email returned HTTP ${sign_in_code}" >&2
    return 1
  fi

  local progress_code=""
  progress_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/progress.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/progress")" || return 1

  if [[ "$progress_code" != "200" ]]; then
    echo "FAIL: GET ${API_URL}/api/v1/progress returned HTTP ${progress_code}" >&2
    return 1
  fi

  python3 - "$run_dir/progress.json" <<'PY'
import json, sys
from pathlib import Path
data = json.loads(Path(sys.argv[1]).read_text())
totals = data.get("totals") or {}
current = data.get("current") or {}
first = ((data.get("phases") or [{}])[0].get("steps") or [{}])[0]
errors = []
if totals.get("done") != 0:
    errors.append(f"totals.done={totals.get('done')} (expected 0)")
if totals.get("xp") != 0:
    errors.append(f"totals.xp={totals.get('xp')} (expected 0)")
if current.get("stepId") != "apprentice-sql-injection":
    errors.append(f"current.stepId={current.get('stepId')} (expected apprentice-sql-injection)")
if first.get("title") != "Apprentice labs: SQL injection":
    errors.append(f"first step title={first.get('title')!r}")
if errors:
    print("FAIL: empty Home progress fixture mismatch: " + "; ".join(errors), file=sys.stderr)
    sys.exit(1)
PY
}


drive_roadmap() {
  local run_dir="$1"
  mkdir -p "$STATE_DIR"
  local cookie_jar="${STATE_DIR}/cookies.txt"
  local raw_sign_in="${STATE_DIR}/sign-in.raw.json"
  rm -f "$cookie_jar" "$raw_sign_in"

  local sign_in_body=""
  sign_in_body="$(printf '{"email":"%s","password":"%s"}' "$LEARNER_EMAIL" "$LEARNER_PASSWORD")"

  local sign_in_code=""
  sign_in_code="$(curl -sS \
    -c "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$sign_in_body" \
    -o "$raw_sign_in" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || { rm -f "$raw_sign_in"; return 1; }
  rm -f "$raw_sign_in"

  if [[ "$sign_in_code" != "200" ]]; then
    echo "FAIL: POST ${WEB_URL}/api/auth/sign-in/email returned HTTP ${sign_in_code}" >&2
    return 1
  fi

  local page_code=""
  page_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/roadmap.html" \
    -w '%{http_code}' \
    "${WEB_URL}/roadmap")" || return 1

  if [[ "$page_code" != "200" ]]; then
    echo "FAIL: GET ${WEB_URL}/roadmap returned HTTP ${page_code}" >&2
    return 1
  fi

  if ! grep -Fqi "Security Path" "${run_dir}/roadmap.html"; then
    echo "FAIL: roadmap.html does not contain the app shell wordmark" >&2
    return 1
  fi

  # Must stay on /roadmap (not bounce to /login).
  if grep -Fqi 'href="/login"' "${run_dir}/roadmap.html" && ! grep -Fqi 'Roadmap' "${run_dir}/roadmap.html"; then
    echo "FAIL: GET ${WEB_URL}/roadmap looks like an unauthenticated login bounce" >&2
    return 1
  fi

  local progress_code=""
  progress_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/progress.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/progress")" || return 1

  if [[ "$progress_code" != "200" ]]; then
    echo "FAIL: GET ${API_URL}/api/v1/progress returned HTTP ${progress_code}" >&2
    return 1
  fi

  python3 - "$run_dir/progress.json" <<'PY'
import json, sys
from pathlib import Path
data = json.loads(Path(sys.argv[1]).read_text())
phases = data.get("phases") or []
if len(phases) != 4:
    print(f"FAIL: expected 4 Phases, got {len(phases)}", file=sys.stderr)
    sys.exit(1)
totals = data.get("totals") or {}
if totals.get("total") != 48:
    print(f"FAIL: totals.total={totals.get('total')} (expected 48)", file=sys.stderr)
    sys.exit(1)
counts = [(p.get("number"), p.get("done"), p.get("total")) for p in phases]
# Fresh seed: all zero done; mid-roadmap screenshots may have already inserted completions.
if not all(isinstance(item[2], int) and item[2] > 0 for item in counts):
    print(f"FAIL: Phase totals missing: {counts}", file=sys.stderr)
    sys.exit(1)
expected_totals = [28, 9, 8, 3]
actual_totals = [p.get("total") for p in phases]
if actual_totals != expected_totals:
    print(f"FAIL: Phase totals {actual_totals} (expected {expected_totals})", file=sys.stderr)
    sys.exit(1)
PY
}


drive_completions() {
  local run_dir="$1"
  mkdir -p "$STATE_DIR"
  local cookie_jar="${STATE_DIR}/cookies.txt"
  local raw_sign_in="${STATE_DIR}/sign-in.raw.json"
  rm -f "$cookie_jar" "$raw_sign_in"

  local sign_in_body=""
  sign_in_body="$(printf '{"email":"%s","password":"%s"}' "$LEARNER_EMAIL" "$LEARNER_PASSWORD")"

  local sign_in_code=""
  sign_in_code="$(curl -sS \
    -c "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$sign_in_body" \
    -o "$raw_sign_in" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || { rm -f "$raw_sign_in"; return 1; }
  rm -f "$raw_sign_in"

  if [[ "$sign_in_code" != "200" ]]; then
    echo "FAIL: POST ${WEB_URL}/api/auth/sign-in/email returned HTTP ${sign_in_code}" >&2
    return 1
  fi

  local unauth_code=""
  unauth_code="$(curl -sS \
    -o "${run_dir}/unauth.json" \
    -w '%{http_code}' \
    -X PUT \
    "${API_URL}/api/v1/completions/apprentice-sql-injection")" || return 1
  if [[ "$unauth_code" != "401" ]]; then
    echo "FAIL: unauthenticated PUT returned HTTP ${unauth_code} (expected 401)" >&2
    return 1
  fi

  local unknown_code=""
  unknown_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/unknown.json" \
    -w '%{http_code}' \
    -X PUT \
    "${API_URL}/api/v1/completions/not-a-real-step")" || return 1
  if [[ "$unknown_code" != "404" ]]; then
    echo "FAIL: unknown stepId PUT returned HTTP ${unknown_code} (expected 404)" >&2
    return 1
  fi

  local first_code=""
  first_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/put-1.json" \
    -w '%{http_code}' \
    -X PUT \
    "${API_URL}/api/v1/completions/apprentice-sql-injection")" || return 1
  if [[ "$first_code" != "200" ]]; then
    echo "FAIL: first PUT returned HTTP ${first_code}" >&2
    return 1
  fi

  local second_code=""
  second_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/put-2.json" \
    -w '%{http_code}' \
    -X PUT \
    "${API_URL}/api/v1/completions/apprentice-sql-injection")" || return 1
  if [[ "$second_code" != "200" ]]; then
    echo "FAIL: second PUT returned HTTP ${second_code}" >&2
    return 1
  fi

  local future=""
  future="$(python3 -c 'from datetime import datetime, timedelta, timezone; print((datetime.now(timezone.utc)+timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%S.000Z"))')"
  local future_code=""
  future_code="$(curl -sS \
    -b "$cookie_jar" \
    -H "Content-Type: application/json" \
    -d "{\"completedAt\":\"${future}\"}" \
    -o "${run_dir}/future.json" \
    -w '%{http_code}' \
    -X PUT \
    "${API_URL}/api/v1/completions/apprentice-sql-injection")" || return 1
  if [[ "$future_code" != "422" ]]; then
    echo "FAIL: future completedAt PUT returned HTTP ${future_code} (expected 422)" >&2
    return 1
  fi

  local old_code=""
  old_code="$(curl -sS \
    -b "$cookie_jar" \
    -H "Content-Type: application/json" \
    -d '{"completedAt":"0001-01-01T00:00:00.000Z"}' \
    -o "${run_dir}/too-old.json" \
    -w '%{http_code}' \
    -X PUT \
    "${API_URL}/api/v1/completions/apprentice-sql-injection")" || return 1
  if [[ "$old_code" != "422" ]]; then
    echo "FAIL: completedAt before 2020 PUT returned HTTP ${old_code} (expected 422)" >&2
    return 1
  fi

  local del1_code=""
  del1_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/delete-1.json" \
    -w '%{http_code}' \
    -X DELETE \
    "${API_URL}/api/v1/completions/apprentice-sql-injection")" || return 1
  if [[ "$del1_code" != "200" ]]; then
    echo "FAIL: first DELETE returned HTTP ${del1_code}" >&2
    return 1
  fi

  local del2_code=""
  del2_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/delete-2.json" \
    -w '%{http_code}' \
    -X DELETE \
    "${API_URL}/api/v1/completions/apprentice-sql-injection")" || return 1
  if [[ "$del2_code" != "200" ]]; then
    echo "FAIL: second DELETE returned HTTP ${del2_code}" >&2
    return 1
  fi

  python3 - "$run_dir" <<'PY'
import json, sys
from pathlib import Path
run = Path(sys.argv[1])

def load(name):
    return json.loads((run / name).read_text())

unauth = load("unauth.json")
if unauth.get("error", {}).get("code") != "UNAUTHORIZED":
    print(f"FAIL: unauth body {unauth}", file=sys.stderr)
    sys.exit(1)

unknown = load("unknown.json")
if unknown.get("error", {}).get("code") != "NOT_FOUND":
    print(f"FAIL: unknown body {unknown}", file=sys.stderr)
    sys.exit(1)

first = load("put-1.json")
if first.get("xpDelta") != 50 or first.get("view", {}).get("totals") != {"xp": 50, "done": 1, "total": 48}:
    print(f"FAIL: first PUT {first.get('xpDelta')} {first.get('view', {}).get('totals')}", file=sys.stderr)
    sys.exit(1)
if first.get("newlyEarnedBadgeIds") != ["first-step"] or first.get("streakChanged") is not True:
    print(f"FAIL: first PUT badges/streakChanged {first.get('newlyEarnedBadgeIds')} {first.get('streakChanged')}", file=sys.stderr)
    sys.exit(1)
streak = first["view"]["streak"]
if (streak["current"], streak["longest"], streak["thisWeekCounted"]) != (1, 1, True):
    print(f"FAIL: first PUT streak {streak}", file=sys.stderr)
    sys.exit(1)
if len(streak["weeks"]) != 12 or not streak["weeks"][-1]["counted"] or any(w["counted"] for w in streak["weeks"][:-1]):
    print(f"FAIL: first PUT streak weeks {streak['weeks']}", file=sys.stderr)
    sys.exit(1)
if not streak["weekClosesAt"].endswith(("T00:00:00.000Z", "T23:00:00.000Z")):
    print(f"FAIL: first PUT weekClosesAt {streak['weekClosesAt']}", file=sys.stderr)
    sys.exit(1)
stored = None
for step in first["view"]["phases"][0]["steps"]:
    if step["id"] == "apprentice-sql-injection":
        stored = step["completedAt"]
        break
if not stored:
    print("FAIL: first PUT did not store completedAt", file=sys.stderr)
    sys.exit(1)

second = load("put-2.json")
if second.get("xpDelta") != 0 or second.get("view", {}).get("totals") != {"xp": 50, "done": 1, "total": 48}:
    print(f"FAIL: second PUT {second.get('xpDelta')} {second.get('view', {}).get('totals')}", file=sys.stderr)
    sys.exit(1)
if second.get("streakChanged") is not False:
    print(f"FAIL: second PUT streakChanged {second.get('streakChanged')}", file=sys.stderr)
    sys.exit(1)
second_date = None
for step in second["view"]["phases"][0]["steps"]:
    if step["id"] == "apprentice-sql-injection":
        second_date = step["completedAt"]
        break
if second_date != stored:
    print(f"FAIL: second PUT changed completedAt from {stored} to {second_date}", file=sys.stderr)
    sys.exit(1)
if second.get("newlyEarnedBadgeIds") != []:
    print(f"FAIL: second PUT newlyEarnedBadgeIds {second.get('newlyEarnedBadgeIds')}", file=sys.stderr)
    sys.exit(1)
first_step = next(b for b in first["view"]["badges"] if b["id"] == "first-step")
if first_step["earnedAt"] != stored:
    print(f"FAIL: first-step earnedAt {first_step['earnedAt']} != {stored}", file=sys.stderr)
    sys.exit(1)

future = load("future.json")
if future.get("error", {}).get("code") != "VALIDATION_ERROR":
    print(f"FAIL: future body {future}", file=sys.stderr)
    sys.exit(1)

delete1 = load("delete-1.json")
if delete1.get("xpDelta") != -50 or delete1.get("view", {}).get("totals") != {"xp": 0, "done": 0, "total": 48}:
    print(f"FAIL: first DELETE {delete1.get('xpDelta')} {delete1.get('view', {}).get('totals')}", file=sys.stderr)
    sys.exit(1)

if delete1.get("streakChanged") is not True or delete1["view"]["streak"]["current"] != 0 or delete1["view"]["streak"]["thisWeekCounted"]:
    print(f"FAIL: first DELETE streak {delete1.get('streakChanged')} {delete1['view']['streak']}", file=sys.stderr)
    sys.exit(1)

too_old = load("too-old.json")
if too_old.get("error", {}).get("code") != "VALIDATION_ERROR":
    print(f"FAIL: too-old body {too_old}", file=sys.stderr)
    sys.exit(1)

delete2 = load("delete-2.json")
if delete2.get("xpDelta") != 0 or delete2.get("view", {}).get("totals") != {"xp": 0, "done": 0, "total": 48} or delete2.get("streakChanged") is not False:
    print(f"FAIL: second DELETE {delete2.get('xpDelta')} {delete2.get('view', {}).get('totals')} {delete2.get('streakChanged')}", file=sys.stderr)
    sys.exit(1)
PY
}


drive_tick_undo() {
  local run_dir="$1"
  mkdir -p "$STATE_DIR"
  local cookie_jar="${STATE_DIR}/cookies.txt"
  local raw_sign_in="${STATE_DIR}/sign-in.raw.json"
  rm -f "$cookie_jar" "$raw_sign_in"

  local sign_in_body=""
  sign_in_body="$(printf '{"email":"%s","password":"%s"}' "$LEARNER_EMAIL" "$LEARNER_PASSWORD")"
  local sign_in_code=""
  sign_in_code="$(curl -sS \
    -c "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$sign_in_body" \
    -o "$raw_sign_in" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || { rm -f "$raw_sign_in"; return 1; }
  rm -f "$raw_sign_in"
  if [[ "$sign_in_code" != "200" ]]; then
    echo "FAIL: POST ${WEB_URL}/api/auth/sign-in/email returned HTTP ${sign_in_code}" >&2
    return 1
  fi

  # Same origin and headers the browser sends: JSON content type through the web proxy.
  local step_url="${WEB_URL}/api/v1/completions/apprentice-sql-injection"
  local original="2026-11-19T08:30:00.000Z"
  local code=""

  completion_call() {
    local name="$1" method="$2" body="${3-}"
    local args=(-sS -b "$cookie_jar" -H "Content-Type: application/json" -H "Origin: ${WEB_URL}" -o "${run_dir}/${name}.json" -w '%{http_code}' -X "$method")
    if [[ -n "$body" ]]; then args+=(-d "$body"); fi
    curl "${args[@]}" "$step_url"
  }

  code="$(completion_call clean DELETE)" || return 1
  [[ "$code" == "200" ]] || { echo "FAIL: clean DELETE returned HTTP ${code}" >&2; return 1; }

  code="$(completion_call tick PUT '{}')" || return 1
  [[ "$code" == "200" ]] || { echo "FAIL: tick (PUT with {}) returned HTTP ${code}" >&2; return 1; }

  code="$(completion_call empty-body PUT)" || return 1
  [[ "$code" == "400" ]] || { echo "FAIL: PUT with a JSON content type and no body returned HTTP ${code} (expected 400, which is why the UI always sends a body)" >&2; return 1; }

  code="$(completion_call undo-tick DELETE)" || return 1
  [[ "$code" == "200" ]] || { echo "FAIL: undo-after-tick DELETE returned HTTP ${code}" >&2; return 1; }

  code="$(completion_call dated-tick PUT "{\"completedAt\":\"${original}\"}")" || return 1
  [[ "$code" == "200" ]] || { echo "FAIL: dated tick returned HTTP ${code}" >&2; return 1; }

  code="$(completion_call untick DELETE)" || return 1
  [[ "$code" == "200" ]] || { echo "FAIL: untick DELETE returned HTTP ${code}" >&2; return 1; }

  code="$(completion_call undo-untick PUT "{\"completedAt\":\"${original}\"}")" || return 1
  [[ "$code" == "200" ]] || { echo "FAIL: undo-after-untick PUT returned HTTP ${code}" >&2; return 1; }

  local rc=0
  python3 - "$run_dir" "$original" <<'PY' || rc=$?
import json, sys
from pathlib import Path
run = Path(sys.argv[1])
original = sys.argv[2]

def load(name):
    return json.loads((run / name).read_text())

def step(view):
    return next(s for p in view["phases"] for s in p["steps"] if s["id"] == "apprentice-sql-injection")

tick = load("tick.json")
if tick["xpDelta"] != 50 or not step(tick["view"])["completedAt"]:
    print(f"FAIL: tick {tick['xpDelta']} {step(tick['view'])}", file=sys.stderr)
    sys.exit(1)
if load("empty-body.json").get("error", {}).get("code") != "BAD_REQUEST":
    print("FAIL: empty-body error code is not BAD_REQUEST", file=sys.stderr)
    sys.exit(1)
undo = load("undo-tick.json")
if undo["xpDelta"] != -50 or step(undo["view"])["completedAt"] is not None:
    print(f"FAIL: undo-after-tick {undo['xpDelta']} {step(undo['view'])}", file=sys.stderr)
    sys.exit(1)
if step(load("dated-tick.json")["view"])["completedAt"] != original:
    print("FAIL: dated tick did not store the given completedAt", file=sys.stderr)
    sys.exit(1)
if step(load("untick.json")["view"])["completedAt"] is not None:
    print("FAIL: untick left a completedAt", file=sys.stderr)
    sys.exit(1)
restored = load("undo-untick.json")
if step(restored["view"])["completedAt"] != original or restored["xpDelta"] != 50:
    print(f"FAIL: undo-after-untick {restored['xpDelta']} {step(restored['view'])}", file=sys.stderr)
    sys.exit(1)
PY
  completion_call cleanup DELETE >/dev/null || true
  return "$rc"
}

drive_streak() {
  local run_dir="$1"
  mkdir -p "$STATE_DIR"
  local cookie_jar="${STATE_DIR}/cookies.txt"
  local raw_sign_in="${STATE_DIR}/sign-in.raw.json"
  rm -f "$cookie_jar" "$raw_sign_in"

  local sign_in_body=""
  sign_in_body="$(printf '{"email":"%s","password":"%s"}' "$LEARNER_EMAIL" "$LEARNER_PASSWORD")"
  local sign_in_code=""
  sign_in_code="$(curl -sS \
    -c "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$sign_in_body" \
    -o "$raw_sign_in" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || { rm -f "$raw_sign_in"; return 1; }
  rm -f "$raw_sign_in"
  if [[ "$sign_in_code" != "200" ]]; then
    echo "FAIL: POST ${WEB_URL}/api/auth/sign-in/email returned HTTP ${sign_in_code}" >&2
    return 1
  fi

  local step_url="${WEB_URL}/api/v1/completions/apprentice-sql-injection"
  curl -sS -b "$cookie_jar" -H "Content-Type: application/json" -H "Origin: ${WEB_URL}" \
    -o /dev/null -X DELETE "$step_url" || true

  local progress_code=""
  progress_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/progress-before.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/progress")" || return 1
  if [[ "$progress_code" != "200" ]]; then
    echo "FAIL: GET progress before tick returned HTTP ${progress_code}" >&2
    return 1
  fi

  local tick_code=""
  tick_code="$(curl -sS \
    -b "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d '{}' \
    -o "${run_dir}/first-tick.json" \
    -w '%{http_code}' \
    -X PUT \
    "$step_url")" || return 1
  if [[ "$tick_code" != "200" ]]; then
    echo "FAIL: first tick returned HTTP ${tick_code}" >&2
    return 1
  fi

  local again_code=""
  again_code="$(curl -sS \
    -b "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d '{}' \
    -o "${run_dir}/second-tick.json" \
    -w '%{http_code}' \
    -X PUT \
    "$step_url")" || return 1
  if [[ "$again_code" != "200" ]]; then
    echo "FAIL: second tick returned HTTP ${again_code}" >&2
    return 1
  fi

  python3 - "$run_dir" <<'PY' || return 1
import json, sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

run = Path(sys.argv[1])

def load(name):
    return json.loads((run / name).read_text())

before = load("progress-before.json")
streak = before.get("streak") or {}
weeks = streak.get("weeks") or []
if len(weeks) != 12:
    print(f"FAIL: expected 12 weeks, got {len(weeks)}", file=sys.stderr)
    sys.exit(1)
if streak.get("thisWeekCounted") is not False:
    print(f"FAIL: fresh seed thisWeekCounted={streak.get('thisWeekCounted')}", file=sys.stderr)
    sys.exit(1)
closes = datetime.fromisoformat(streak["weekClosesAt"].replace("Z", "+00:00")).astimezone(
    ZoneInfo("Europe/Lisbon")
)
if closes.weekday() != 0 or closes.hour != 0 or closes.minute != 0 or closes.second != 0:
    print(f"FAIL: weekClosesAt is not Monday 00:00 Lisbon: {closes.isoformat()}", file=sys.stderr)
    sys.exit(1)

first = load("first-tick.json")
if first.get("streakChanged") is not True:
    print(f"FAIL: first tick streakChanged={first.get('streakChanged')}", file=sys.stderr)
    sys.exit(1)
after = first.get("view", {}).get("streak") or {}
if after.get("thisWeekCounted") is not True or after.get("current") < 1:
    print(f"FAIL: first tick streak {after}", file=sys.stderr)
    sys.exit(1)
if len(after.get("weeks") or []) != 12 or not after["weeks"][-1]["counted"]:
    print(f"FAIL: this week was not marked counted: {after.get('weeks')}", file=sys.stderr)
    sys.exit(1)

second = load("second-tick.json")
if second.get("streakChanged") is not False:
    print(f"FAIL: second tick streakChanged={second.get('streakChanged')}", file=sys.stderr)
    sys.exit(1)
if second.get("view", {}).get("streak") != after:
    print("FAIL: second tick changed the Streak view", file=sys.stderr)
    sys.exit(1)
PY

  curl -sS -b "$cookie_jar" -H "Content-Type: application/json" -H "Origin: ${WEB_URL}" \
    -o "${run_dir}/cleanup.json" -X DELETE "$step_url" >/dev/null || true
}

drive_badges() {
  local run_dir="$1"
  mkdir -p "$STATE_DIR"
  local cookie_jar="${STATE_DIR}/cookies.txt"
  local raw_sign_in="${STATE_DIR}/sign-in.raw.json"
  rm -f "$cookie_jar" "$raw_sign_in"

  local sign_in_body=""
  sign_in_body="$(printf '{"email":"%s","password":"%s"}' "$LEARNER_EMAIL" "$LEARNER_PASSWORD")"
  local sign_in_code=""
  sign_in_code="$(curl -sS \
    -c "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$sign_in_body" \
    -o "$raw_sign_in" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || { rm -f "$raw_sign_in"; return 1; }
  rm -f "$raw_sign_in"
  if [[ "$sign_in_code" != "200" ]]; then
    echo "FAIL: POST ${WEB_URL}/api/auth/sign-in/email returned HTTP ${sign_in_code}" >&2
    return 1
  fi

  local step_url="${WEB_URL}/api/v1/completions/apprentice-sql-injection"
  curl -sS -b "$cookie_jar" -H "Content-Type: application/json" -H "Origin: ${WEB_URL}" \
    -o /dev/null -X DELETE "$step_url" || true

  local badges_page_code=""
  badges_page_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/badges-page.html" \
    -w '%{http_code}' \
    "${WEB_URL}/badges")" || return 1
  if [[ "$badges_page_code" != "200" ]]; then
    echo "FAIL: GET ${WEB_URL}/badges returned HTTP ${badges_page_code}" >&2
    return 1
  fi

  local progress_code=""
  progress_code="$(curl -sS \
    -b "$cookie_jar" \
    -o "${run_dir}/progress-before.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/progress")" || return 1
  if [[ "$progress_code" != "200" ]]; then
    echo "FAIL: GET progress before tick returned HTTP ${progress_code}" >&2
    return 1
  fi

  local tick_code=""
  tick_code="$(curl -sS \
    -b "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d '{}' \
    -o "${run_dir}/first-tick.json" \
    -w '%{http_code}' \
    -X PUT \
    "$step_url")" || return 1
  if [[ "$tick_code" != "200" ]]; then
    echo "FAIL: first tick returned HTTP ${tick_code}" >&2
    return 1
  fi

  local again_code=""
  again_code="$(curl -sS \
    -b "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d '{}' \
    -o "${run_dir}/second-tick.json" \
    -w '%{http_code}' \
    -X PUT \
    "$step_url")" || return 1
  if [[ "$again_code" != "200" ]]; then
    echo "FAIL: second tick returned HTTP ${again_code}" >&2
    return 1
  fi

  local undo_code=""
  undo_code="$(curl -sS \
    -b "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -o "${run_dir}/undo.json" \
    -w '%{http_code}' \
    -X DELETE \
    "$step_url")" || return 1
  if [[ "$undo_code" != "200" ]]; then
    echo "FAIL: untick returned HTTP ${undo_code}" >&2
    return 1
  fi

  python3 - "$run_dir" <<'PY' || return 1
import json, sys
from pathlib import Path

run = Path(sys.argv[1])

def load(name):
    return json.loads((run / name).read_text())

ORDER = [
    "first-step",
    "learned-the-attacks",
    "proved-it",
    "bscp-passed",
    "first-report",
    "first-write-up",
    "got-the-title",
    "kept-going",
]

def earned(view):
    return [b["id"] for b in view["badges"] if b["earnedAt"] is not None]

before = load("progress-before.json")
badges = before.get("badges") or []
if [b["id"] for b in badges] != ORDER:
    print(f"FAIL: badge order {[b['id'] for b in badges]}", file=sys.stderr)
    sys.exit(1)
if earned(before):
    print(f"FAIL: fresh seed already has earned badges {earned(before)}", file=sys.stderr)
    sys.exit(1)
by_id = {b["id"]: b for b in badges}
if by_id["learned-the-attacks"]["progress"] != {"done": 0, "total": 28}:
    print(f"FAIL: phase 1 badge progress {by_id['learned-the-attacks']['progress']}", file=sys.stderr)
    sys.exit(1)
if any(by_id[i]["progress"] is not None for i in ("first-step", "bscp-passed", "first-report", "first-write-up")):
    print("FAIL: a milestone badge carries progress", file=sys.stderr)
    sys.exit(1)
if any(not b["ruleLabel"].startswith("Unlocks when you complete") for b in badges):
    print("FAIL: a ruleLabel does not start with 'Unlocks when you complete'", file=sys.stderr)
    sys.exit(1)

first = load("first-tick.json")
if first.get("newlyEarnedBadgeIds") != ["first-step"]:
    print(f"FAIL: first tick newlyEarnedBadgeIds {first.get('newlyEarnedBadgeIds')}", file=sys.stderr)
    sys.exit(1)
after = first["view"]
if earned(after) != ["first-step"]:
    print(f"FAIL: first tick earned {earned(after)}", file=sys.stderr)
    sys.exit(1)
by_id = {b["id"]: b for b in after["badges"]}
if by_id["learned-the-attacks"]["progress"] != {"done": 1, "total": 28}:
    print(f"FAIL: phase 1 progress after tick {by_id['learned-the-attacks']['progress']}", file=sys.stderr)
    sys.exit(1)
first_earned_at = by_id["first-step"]["earnedAt"]

second = load("second-tick.json")
if second.get("newlyEarnedBadgeIds") != []:
    print(f"FAIL: second tick newlyEarnedBadgeIds {second.get('newlyEarnedBadgeIds')}", file=sys.stderr)
    sys.exit(1)
second_by_id = {b["id"]: b for b in second["view"]["badges"]}
if second_by_id["first-step"]["earnedAt"] != first_earned_at:
    print("FAIL: second tick moved the First Step date", file=sys.stderr)
    sys.exit(1)

undo = load("undo.json")
if earned(undo["view"]):
    print(f"FAIL: untick left earned badges {earned(undo['view'])}", file=sys.stderr)
    sys.exit(1)
PY
}

drive_unlock_band() {
  local run_dir="$1"
  mkdir -p "$STATE_DIR"
  local cookie_jar="${STATE_DIR}/cookies.txt"
  local raw_sign_in="${STATE_DIR}/sign-in.raw.json"
  rm -f "$cookie_jar" "$raw_sign_in"

  local sign_in_body=""
  sign_in_body="$(printf '{"email":"%s","password":"%s"}' "$LEARNER_EMAIL" "$LEARNER_PASSWORD")"
  local sign_in_code=""
  sign_in_code="$(curl -sS \
    -c "$cookie_jar" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$sign_in_body" \
    -o "$raw_sign_in" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || { rm -f "$raw_sign_in"; return 1; }
  rm -f "$raw_sign_in"
  if [[ "$sign_in_code" != "200" ]]; then
    echo "FAIL: POST ${WEB_URL}/api/auth/sign-in/email returned HTTP ${sign_in_code}" >&2
    return 1
  fi

  local home_code=""
  home_code="$(curl -sS -b "$cookie_jar" -o "${run_dir}/home.html" -w '%{http_code}' "${WEB_URL}/")" || return 1
  if [[ "$home_code" != "200" ]]; then
    echo "FAIL: GET ${WEB_URL}/ returned HTTP ${home_code}" >&2
    return 1
  fi

  python3 - "$run_dir" "$cookie_jar" "$WEB_URL" <<'PY' || return 1
import json, sys, urllib.error, urllib.request
from pathlib import Path

run, jar, web = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
cookie = "; ".join(
    f"{f[5]}={f[6]}"
    for f in (line.rstrip("\n").replace("#HttpOnly_", "").split("\t") for line in open(jar))
    if len(f) == 7
)

def call(method, path):
    request = urllib.request.Request(
        f"{web}{path}",
        method=method,
        data=(b"{}" if method == "PUT" else None),
        headers={"Cookie": cookie, "Origin": web, "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as error:
        hint = " (rate limited: about 85 requests per run against 100 per minute; wait a minute)" if error.code == 429 else ""
        fail(f"{method} {path} returned HTTP {error.code}{hint}")

def fail(message):
    print(f"FAIL: {message}", file=sys.stderr)
    sys.exit(1)

def tick(step_id):
    return call("PUT", f"/api/v1/completions/{step_id}")

def untick(step_id):
    return call("DELETE", f"/api/v1/completions/{step_id}")

def earned(view):
    return [b["id"] for b in view["badges"] if b["earnedAt"] is not None]

progress = call("GET", "/api/v1/progress")
phases = progress["phases"]
(run / "progress-before.json").write_text(json.dumps(progress))
if progress["totals"]["done"] != 0:
    fail("needs a fresh seed (0 Completions); run launch again")

p1 = [s["id"] for s in phases[0]["steps"]]
p2 = [s["id"] for s in phases[1]["steps"]]
if len(p1) != 28 or len(p2) != 9 or p2[3] != "pass-bscp-exam":
    fail(f"unexpected roadmap shape {len(p1)}/{len(p2)}")

done = []
try:
    for step_id in p1[:-1]:
        tick(step_id)
        done.append(step_id)

    last = tick(p1[-1])
    done.append(p1[-1])
    (run / "last-p1-tick.json").write_text(json.dumps(last))
    if last["newlyEarnedBadgeIds"] != ["learned-the-attacks"]:
        fail(f"last Phase 1 tick newlyEarnedBadgeIds {last['newlyEarnedBadgeIds']}")
    view = last["view"]
    if view["current"]["phaseId"] != phases[1]["id"] or phases[1]["title"] != "Prove it":
        fail(f"Home should move to Phase 2 'Prove it', current {view['current']}")
    if view["phases"][0]["done"] != 28:
        fail("Phase 1 is not 28/28 after the last tick")

    undo = untick(p1[-1])
    done.remove(p1[-1])
    (run / "undo-p1.json").write_text(json.dumps(undo))
    if "learned-the-attacks" in earned(undo["view"]):
        fail("Undo left 'Learned the attacks' earned")
    if undo["newlyEarnedBadgeIds"] != []:
        fail(f"Undo newlyEarnedBadgeIds {undo['newlyEarnedBadgeIds']}")

    tick(p1[-1])
    done.append(p1[-1])
    for step_id in p2:
        if step_id == "pass-bscp-exam":
            continue
        tick(step_id)
        done.append(step_id)

    both = tick("pass-bscp-exam")
    done.append("pass-bscp-exam")
    (run / "two-badges-tick.json").write_text(json.dumps(both))
    if both["newlyEarnedBadgeIds"] != ["proved-it", "bscp-passed"]:
        fail(f"BSCP tick newlyEarnedBadgeIds {both['newlyEarnedBadgeIds']}")
    order = [b["id"] for b in both["view"]["badges"] if b["id"] in both["newlyEarnedBadgeIds"]]
    if order != both["newlyEarnedBadgeIds"]:
        fail(f"newly earned Badges are not in file order {order}")

    undo = untick("pass-bscp-exam")
    done.remove("pass-bscp-exam")
    if {"proved-it", "bscp-passed"} & set(earned(undo["view"])):
        fail(f"Undo of the two-Badge tick left {earned(undo['view'])}")
finally:
    for step_id in done:
        untick(step_id)
    left = call("GET", "/api/v1/progress")
    (run / "progress-after.json").write_text(json.dumps(left))
    if left["totals"]["done"] != 0 or earned(left):
        print("FAIL: cleanup left Completions or Badges behind", file=sys.stderr)
        sys.exit(1)
PY
}

cmd_drive() {
  local feature="${1:-}"
  if [[ -z "$feature" ]]; then
    usage
  fi

  case "$feature" in
    login-page|session-redirect|sign-in|home|roadmap|completions|tick-undo|streak|badges|unlock-band) ;;
    *)
      echo "ERROR: Unknown feature '${feature}'. Expected: login-page, session-redirect, sign-in, home, roadmap, completions, tick-undo, streak, badges, or unlock-band." >&2
      exit 2
      ;;
  esac

  mkdir -p "$EVIDENCE_DIR"
  local ts=""
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  local run_dir="${EVIDENCE_DIR}/${ts}-${feature}"
  mkdir -p "$run_dir"

  local rc=0
  case "$feature" in
    login-page)
      drive_login_page "$run_dir" || rc=$?
      ;;
    session-redirect)
      drive_session_redirect "$run_dir" || rc=$?
      ;;
    sign-in)
      drive_sign_in "$run_dir" || rc=$?
      ;;
    home)
      drive_home "$run_dir" || rc=$?
      ;;
    roadmap)
      drive_roadmap "$run_dir" || rc=$?
      ;;
    completions)
      drive_completions "$run_dir" || rc=$?
      ;;
    tick-undo)
      drive_tick_undo "$run_dir" || rc=$?
      ;;
    streak)
      drive_streak "$run_dir" || rc=$?
      ;;
    badges)
      drive_badges "$run_dir" || rc=$?
      ;;
    unlock-band)
      drive_unlock_band "$run_dir" || rc=$?
      ;;
  esac

  local status="PASS"
  if (( rc != 0 )); then
    status="FAIL"
  fi

  printf '%s\t%s\t%s\t%s\n' "$ts" "$feature" "$status" "$run_dir" >> "${EVIDENCE_DIR}/summary.txt"
  echo "Evidence (${status}): ${run_dir}"
  exit "$rc"
}

stop_pid_file() {
  local label="$1"
  local pid_file="$2"

  if [[ ! -f "$pid_file" ]]; then
    echo "${label}: no pid file (${pid_file})"
    return 0
  fi

  local pid=""
  pid="$(tr -d '[:space:]' < "$pid_file")"
  if [[ -z "$pid" || ! "$pid" =~ ^[0-9]+$ ]]; then
    echo "${label}: invalid pid file; removing ${pid_file}" >&2
    rm -f "$pid_file"
    return 0
  fi

  local pgid=""
  pgid="$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d '[:space:]' || true)"
  if [[ -z "$pgid" ]]; then
    pgid="$pid"
  fi

  if kill -0 -- "-${pgid}" 2>/dev/null; then
    echo "${label}: sending SIGTERM to process group -${pgid}"
    kill -TERM -- "-${pgid}" 2>/dev/null || true

    local waited=0
    while (( waited < 10 )); do
      if ! kill -0 -- "-${pgid}" 2>/dev/null; then
        break
      fi
      sleep 1
      waited=$((waited + 1))
    done

    if kill -0 -- "-${pgid}" 2>/dev/null; then
      echo "${label}: escalating to SIGKILL for process group -${pgid}"
      kill -KILL -- "-${pgid}" 2>/dev/null || true
    fi
  else
    echo "${label}: process group -${pgid} already stopped"
  fi

  rm -f "$pid_file"
}

cmd_cleanup() {
  stop_pid_file "api" "$API_PID_FILE"
  stop_pid_file "web" "$WEB_PID_FILE"
  rm -f "${STATE_DIR}"/verify.db* "${STATE_DIR}/cookies.txt" "${STATE_DIR}/sign-in.raw.json"
  echo "Cleanup complete (evidence preserved at ${EVIDENCE_DIR})."
}

main() {
  local cmd="${1:-}"
  shift || true

  case "$cmd" in
    launch)
      cmd_launch "$@"
      ;;
    doctor)
      cmd_doctor "$@"
      ;;
    drive)
      cmd_drive "$@"
      ;;
    cleanup)
      cmd_cleanup "$@"
      ;;
    *)
      usage
      ;;
  esac
}

main "$@"
