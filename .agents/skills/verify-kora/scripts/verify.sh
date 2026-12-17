#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/../../../.." && pwd)"
API_DIR="${REPO_ROOT}/api"
WEB_DIR="${REPO_ROOT}/web"
E2E_DIR="${REPO_ROOT}/e2e"

STATE_DIR="${VERIFY_STATE_DIR:-${TMPDIR:-/tmp}/verify-kora/state}"
EVIDENCE_DIR="${VERIFY_EVIDENCE_DIR:-${TMPDIR:-/tmp}/verify-kora/evidence}"
LEARNER_EMAIL="${VERIFY_LEARNER_EMAIL:-learner@example.com}"
LEARNER_PASSWORD="${VERIFY_LEARNER_PASSWORD:-verify-only-learner-password}"
AI_MODE="${VERIFY_AI_MODE:-fake}"
INVITE_CODE="${VERIFY_INVITE_CODE:-}"
VERIFY_DATABASE_URL="${VERIFY_DATABASE_URL:-}"
VERIFY_PG_CONTAINER="${VERIFY_PG_CONTAINER:-kora-verify-pg}"
VERIFY_PG_PORT="${VERIFY_PG_PORT:-55432}"

API_URL="http://localhost:9999"
WEB_URL="http://localhost:3001"

API_PID_FILE="${STATE_DIR}/api.pid"
WEB_PID_FILE="${STATE_DIR}/web.pid"
PG_CONTAINER_FILE="${STATE_DIR}/pg.container"
API_LOG_FILE="${STATE_DIR}/api.log"
WEB_LOG_FILE="${STATE_DIR}/web.log"
FRESH_COOKIE_JAR="${STATE_DIR}/cookies-fresh.txt"
FOUNDER_COOKIE_JAR="${STATE_DIR}/cookies-founder.txt"
FLOW_STATE_FILE="${STATE_DIR}/flow-state.json"

if [[ -n "${COREPACK_HOME:-}" ]]; then
  export COREPACK_HOME
fi

usage() {
  cat <<'EOF' >&2
Usage: verify.sh <command> [args]

Commands:
  launch            Migrate, seed, and start api (:9999) and web (:3001) with AI_MODE=fake
  doctor            Read-only check of api/web pids and endpoints
  drive <feature>   Run feature check:
                      landing-page | login-page | session-redirect | home |
                      auth-and-settings | intake-and-start | study-loop |
                      chapter-summary | path-lifecycle | branching-paths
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

spawn_detached() {
  local log_file="$1"
  local pid_file="$2"
  shift 2
  if command -v setsid >/dev/null 2>&1; then
    setsid nohup "$@" >"$log_file" 2>&1 </dev/null &
  elif command -v perl >/dev/null 2>&1; then
    nohup perl -MPOSIX -e 'POSIX::setsid() or die $!; exec @ARGV or die $!' -- "$@" >"$log_file" 2>&1 </dev/null &
  else
    nohup "$@" >"$log_file" 2>&1 </dev/null &
  fi
  echo $! >"$pid_file"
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

  rm -f "$FRESH_COOKIE_JAR" "$FOUNDER_COOKIE_JAR" "$FLOW_STATE_FILE" "$PG_CONTAINER_FILE"

  local db_url="$VERIFY_DATABASE_URL"
  if [[ -z "$db_url" ]]; then
    if ! command -v docker >/dev/null 2>&1; then
      echo "ERROR: docker is required to launch ephemeral PostgreSQL 17 (or set VERIFY_DATABASE_URL)." >&2
      exit 1
    fi
    docker rm -f "$VERIFY_PG_CONTAINER" >/dev/null 2>&1 || true
    echo "Starting ephemeral PostgreSQL 17 container (${VERIFY_PG_CONTAINER} on 127.0.0.1:${VERIFY_PG_PORT})..."
    printf '%s\n' "$VERIFY_PG_CONTAINER" >"$PG_CONTAINER_FILE"
    if ! docker run -d \
      --name "$VERIFY_PG_CONTAINER" \
      -e POSTGRES_USER=kora \
      -e POSTGRES_PASSWORD=kora \
      -e POSTGRES_DB=kora_verify \
      -p "127.0.0.1:${VERIFY_PG_PORT}:5432" \
      postgres:17-alpine >/dev/null; then
      docker rm -f "$VERIFY_PG_CONTAINER" >/dev/null 2>&1 || true
      rm -f "$PG_CONTAINER_FILE"
      exit 1
    fi

    local pg_ready=0
    local pg_deadline=$((SECONDS + 30))
    while (( SECONDS < pg_deadline )); do
      if docker exec "$VERIFY_PG_CONTAINER" pg_isready -U kora -d kora_verify >/dev/null 2>&1; then
        pg_ready=1
        break
      fi
      sleep 1
    done
    if (( pg_ready == 0 )); then
      echo "ERROR: PostgreSQL container ${VERIFY_PG_CONTAINER} did not become ready within 30s." >&2
      docker logs "$VERIFY_PG_CONTAINER" >&2 || true
      exit 1
    fi
    db_url="postgresql://kora:kora@127.0.0.1:${VERIFY_PG_PORT}/kora_verify"
  fi

  (
    cd "$API_DIR"
    export NODE_ENV=development
    export AI_MODE
    export PORT=9999
    export DATABASE_URL="$db_url"
    export BETTER_AUTH_SECRET="verify-only-secret-0123456789abcdef"
    export BETTER_AUTH_URL="http://localhost:9999"
    export CORS_ORIGINS="http://localhost:3001"
    export LOG_LEVEL=info
    export LEARNER_EMAIL
    export LEARNER_PASSWORD
    if [[ -n "$INVITE_CODE" ]]; then
      export INVITE_CODE
    fi
    pnpm db:migrate
    pnpm db:seed
    spawn_detached "$API_LOG_FILE" "$API_PID_FILE" pnpm dev
  )

  (
    cd "$WEB_DIR"
    export API_INTERNAL_URL="http://localhost:9999"
    spawn_detached "$WEB_LOG_FILE" "$WEB_PID_FILE" pnpm dev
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
      echo "Launched api (pid=$(cat "$API_PID_FILE"), AI_MODE=${AI_MODE}) on ${API_URL} and web (pid=$(cat "$WEB_PID_FILE")) on ${WEB_URL}"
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
  local web_pid=""

  if [[ -f "$API_PID_FILE" ]]; then
    api_pid="$(tr -d '[:space:]' < "$API_PID_FILE")"
  fi
  if [[ -n "$api_pid" && "$api_pid" =~ ^[0-9]+$ ]] && kill -0 "$api_pid" 2>/dev/null; then
    echo "api pid: ${api_pid} (alive)"
  else
    echo "api pid: ${api_pid:-missing} (not alive)"
    failed=1
  fi

  local health_code=""
  health_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "${API_URL}/health" 2>/dev/null || true)"
  echo "api GET /health status: ${health_code:-000}"
  [[ "$health_code" == "200" ]] || failed=1

  local ready_body=""
  ready_body="$(curl -sS --max-time 5 "${API_URL}/ready" 2>/dev/null || true)"
  echo "api GET /ready: ${ready_body}"
  printf '%s' "$ready_body" | grep -Eq '"status"[[:space:]]*:[[:space:]]*"ok"' || failed=1

  if [[ -f "$WEB_PID_FILE" ]]; then
    web_pid="$(tr -d '[:space:]' < "$WEB_PID_FILE")"
  fi
  if [[ -n "$web_pid" && "$web_pid" =~ ^[0-9]+$ ]] && kill -0 "$web_pid" 2>/dev/null; then
    echo "web pid: ${web_pid} (alive)"
  else
    echo "web pid: ${web_pid:-missing} (not alive)"
    failed=1
  fi

  local login_code=""
  login_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "${WEB_URL}/login" 2>/dev/null || true)"
  echo "web GET /login status: ${login_code:-000}"
  [[ "$login_code" == "200" ]] || failed=1

  local signup_code=""
  signup_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "${WEB_URL}/signup" 2>/dev/null || true)"
  echo "web GET /signup status: ${signup_code:-000}"
  [[ "$signup_code" == "200" ]] || failed=1

  exit "$failed"
}

find_browser() {
  if command -v google-chrome >/dev/null 2>&1; then
    echo "google-chrome"
  elif command -v chromium >/dev/null 2>&1; then
    echo "chromium"
  elif command -v chromium-browser >/dev/null 2>&1; then
    echo "chromium-browser"
  elif [[ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]]; then
    echo "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  else
    echo ""
  fi
}

ensure_founder_session() {
  if [[ -f "$FOUNDER_COOKIE_JAR" ]]; then
    return 0
  fi
  local raw="${STATE_DIR}/founder-sign-in.raw.json"
  local code=""
  code="$(curl -sS \
    -c "$FOUNDER_COOKIE_JAR" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$(printf '{"email":"%s","password":"%s"}' "$LEARNER_EMAIL" "$LEARNER_PASSWORD")" \
    -o "$raw" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || { rm -f "$raw"; return 1; }
  rm -f "$raw"
  if [[ "$code" != "200" ]]; then
    echo "FAIL: founding Learner sign-in returned HTTP ${code}" >&2
    return 1
  fi
}

ensure_fresh_session() {
  if [[ -f "$FRESH_COOKIE_JAR" ]]; then
    return 0
  fi
  local email="verify-fresh-$(date +%s)@example.com"
  local raw="${STATE_DIR}/fresh-sign-up.raw.json"
  local payload=""
  if [[ -n "$INVITE_CODE" ]]; then
    payload="$(printf '{"name":"Verify Learner","email":"%s","password":"%s","timezone":"America/New_York","inviteCode":"%s"}' "$email" "$LEARNER_PASSWORD" "$INVITE_CODE")"
  else
    payload="$(printf '{"name":"Verify Learner","email":"%s","password":"%s","timezone":"America/New_York"}' "$email" "$LEARNER_PASSWORD")"
  fi
  local code=""
  code="$(curl -sS \
    -c "$FRESH_COOKIE_JAR" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$payload" \
    -o "$raw" \
    -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-up/email")" || { rm -f "$raw"; return 1; }
  rm -f "$raw"
  if [[ "$code" != "200" ]]; then
    echo "FAIL: fresh Learner sign-up returned HTTP ${code}" >&2
    return 1
  fi
}

drive_landing_page() {
  local run_dir="$1"

  local root_code=""
  root_code="$(curl -sS -D "${run_dir}/headers.txt" -o "${run_dir}/landing.html" -w '%{http_code}' "${WEB_URL}/")" || return 1
  [[ "$root_code" == "200" ]] || { echo "FAIL: unauthenticated GET / returned HTTP ${root_code} (expected 200)" >&2; return 1; }

  grep -q 'data-slot="landing-page"' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing data-slot=\"landing-page\"" >&2; return 1; }
  grep -q 'data-theme="dark"' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing data-theme=\"dark\"" >&2; return 1; }
  grep -q 'data-slot="hero-branching-path"' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing data-slot=\"hero-branching-path\"" >&2; return 1; }
  grep -q 'Turn any topic into a Path you' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing hero headline" >&2; return 1; }
  grep -q 'actually finish.' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing hero headline closing phrase" >&2; return 1; }
  grep -q '<title>Kora — Structured AI learning Paths</title>' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing expected <title>" >&2; return 1; }
  grep -q 'property="og:title"' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing og:title meta tag" >&2; return 1; }
  grep -q '/og-image.png' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing /og-image.png meta tag" >&2; return 1; }
  grep -q '/favicon.svg' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing /favicon.svg link" >&2; return 1; }
  grep -q '/favicon.ico' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing /favicon.ico link" >&2; return 1; }
  grep -q '/apple-touch-icon.png' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing /apple-touch-icon.png link" >&2; return 1; }
  grep -q '/site.webmanifest' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing /site.webmanifest link" >&2; return 1; }
  grep -q 'kora:appearance' "${run_dir}/landing.html" || { echo "FAIL: landing.html missing kora:appearance init script" >&2; return 1; }

  : > "${run_dir}/assets.txt"
  local -a static_assets=(
    "/favicon.svg"
    "/favicon.ico"
    "/apple-touch-icon.png"
    "/icon-192.png"
    "/icon-512.png"
    "/og-image.png"
    "/site.webmanifest"
    "/illustrations/ledger-architecture-light.webp"
    "/illustrations/ledger-architecture-dark.webp"
    "/illustrations/ledger-study-light.webp"
    "/illustrations/ledger-study-dark.webp"
    "/illustrations/ledger-compass-light.webp"
    "/illustrations/ledger-compass-dark.webp"
  )
  for asset in "${static_assets[@]}"; do
    local asset_code=""
    asset_code="$(curl -sS -o /dev/null -w '%{http_code}' "${WEB_URL}${asset}")" || return 1
    printf '%s\t%s\n' "$asset_code" "$asset" >> "${run_dir}/assets.txt"
    [[ "$asset_code" == "200" ]] || { echo "FAIL: static asset ${asset} returned HTTP ${asset_code} (expected 200)" >&2; return 1; }
  done

  local browser=""
  browser="$(find_browser)"
  if [[ -n "$browser" ]]; then
    ensure_deps "$E2E_DIR"
    NODE_PATH="${E2E_DIR}/node_modules" node - "$browser" "$WEB_URL" "$run_dir" <<'NODE'
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("@playwright/test");

(async () => {
  const [executablePath, webUrl, runDir] = process.argv.slice(2);
  const browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedResponses = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(`${msg.text()} (${msg.location().url || ""})`);
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      failedResponses.push(`${res.status()} ${res.url()}`);
    }
  });

  await page.goto(`${webUrl}/`, { waitUntil: "networkidle" });
  const landingTheme = await page.locator('[data-slot="landing-page"]').getAttribute("data-theme");
  if (landingTheme !== "dark") {
    throw new Error(`Expected [data-slot="landing-page"] to have data-theme="dark", got: ${landingTheme}`);
  }
  await page.getByRole("heading", { level: 1, name: "Turn any topic into a Path you actually finish." }).waitFor({ state: "visible" });

  // Zero Appearance radio picker on /
  const banner = page.getByRole("banner");
  const bannerRadios = await banner.getByRole("radio").count();
  if (bannerRadios !== 0) {
    throw new Error(`Expected zero Appearance radios in landing banner, found ${bannerRadios}`);
  }

  // Interactive HeroBranchingPath simulation (Merge stage click)
  const heroBranching = page.locator('[data-slot="hero-branching-path"]');
  await heroBranching.waitFor({ state: "visible" });
  await heroBranching.getByRole("button", { name: "Merge", exact: true }).click();
  await heroBranching
    .getByText("Both Branches finished (2/2). Capstone Chapter unlocks.")
    .waitFor({ state: "visible" });
  const heroStage = await heroBranching.getAttribute("data-stage");
  if (heroStage !== "merge") {
    throw new Error(`Expected [data-slot="hero-branching-path"] data-stage="merge", got: ${heroStage}`);
  }

  // Streamlined interactive Tutor follow-up + Quiz Completion (4/4, +50, Unlocked)
  const previewSection = page.locator("#try-it");
  await previewSection.scrollIntoViewIfNeeded();
  await previewSection.getByRole("heading", { level: 3, name: "Your Path" }).waitFor({ state: "visible" });
  const previewTextboxes = await previewSection.getByRole("textbox").count();
  if (previewTextboxes !== 0) {
    throw new Error(`Expected zero textboxes in #try-it preview, found ${previewTextboxes}`);
  }
  const initialPreviewText = await previewSection.innerText();
  if (!initialPreviewText.includes("3/4")) {
    throw new Error(`Expected preview section to contain "3/4", got: ${initialPreviewText.slice(0, 120)}`);
  }

  const toolTablist = previewSection.getByRole("tablist", { name: "Step workspace tools" });
  await toolTablist.getByRole("tab", { name: "Tutor" }).click();
  const tutorPanel = previewSection.getByRole("tabpanel", { name: "Tutor" });
  const tutorPanelText = await tutorPanel.innerText();
  if (!/isolated from Quiz answers/i.test(tutorPanelText)) {
    throw new Error(`Expected Tutor panel text to mention isolated from Quiz answers`);
  }
  await tutorPanel.getByRole("button", { name: "Ask for a simpler analogy" }).click();
  await tutorPanel.getByText(/Think of it like learning a recipe/i).waitFor({ state: "visible" });

  await toolTablist.getByRole("tab", { name: "Quiz" }).click();
  const quizPanel = previewSection.getByRole("tabpanel", { name: "Quiz" });
  await quizPanel
    .getByText("Completing every Prerequisite Chapter before it", { exact: true })
    .click();
  await quizPanel.getByText(/Step complete\./).waitFor({ state: "visible" });
  const updatedPreviewText = await previewSection.innerText();
  if (
    !updatedPreviewText.includes("4/4") ||
    !updatedPreviewText.includes("+50") ||
    !updatedPreviewText.includes("Unlocked")
  ) {
    throw new Error(`Expected preview section to update to "4/4", "+50", and "Unlocked" after Quiz pass`);
  }
  await toolTablist.getByRole("tab", { name: "Study Guide" }).click();

  // Dark animated illustrations visible in #why-kora + landing-dark.png capture
  const contrastSection = page.locator("#why-kora");
  await contrastSection.scrollIntoViewIfNeeded();
  const darkIllustrations = contrastSection.locator("img.kora-art-blend-dark");
  const svgOverlays = contrastSection.locator('svg[aria-hidden="true"]');
  if ((await darkIllustrations.count()) !== 2 || (await svgOverlays.count()) !== 2) {
    throw new Error(`Expected 2 dark editorial illustrations and 2 SVG overlays in #why-kora`);
  }
  for (let i = 0; i < 2; i += 1) {
    await darkIllustrations.nth(i).scrollIntoViewIfNeeded();
    if (!(await darkIllustrations.nth(i).isVisible()) || !(await svgOverlays.nth(i).isVisible())) {
      throw new Error(`Expected dark editorial illustration #${i + 1} and its SVG overlay to be visible`);
    }
  }
  await page.screenshot({ path: path.join(runDir, "landing-dark.png") });

  // Direct Create account CTA -> /signup
  const closingSection = page.locator('[data-slot="landing-starter-topics"]');
  await closingSection.scrollIntoViewIfNeeded();
  await closingSection.getByRole("link", { name: "Create account" }).click();
  await page.getByRole("heading", { level: 1, name: "Create account" }).waitFor({ state: "visible" });
  const currentUrl = new URL(page.url());
  if (currentUrl.pathname !== "/signup") {
    throw new Error(`Unexpected Create account navigation URL: ${page.url()}`);
  }

  if (failedResponses.length > 0) {
    throw new Error(`Failed HTTP responses on Landing: ${failedResponses.join("; ")}`);
  }
  if (consoleErrors.length > 0) {
    throw new Error(`Console errors on Landing: ${consoleErrors.join("; ")}`);
  }
  if (pageErrors.length > 0) {
    throw new Error(`Page errors on Landing: ${pageErrors.join("; ")}`);
  }

  fs.writeFileSync(
    path.join(runDir, "browser-check.json"),
    JSON.stringify(
      {
        ok: true,
        darkOnlyEnforced: true,
        heroBranchingInteractive: true,
        quizCompleted: true,
        signupUrl: page.url(),
      },
      null,
      2,
    ),
  );
  await browser.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
NODE
  else
    echo "Note: Chrome/Chromium not found; skipped interactive landing-page browser verification."
  fi
}

drive_login_page() {
  local run_dir="$1"

  curl -sS -D "${run_dir}/headers.txt" "${WEB_URL}/login" > "${run_dir}/login.html" || return 1
  grep -qi "sign in" "${run_dir}/login.html" || { echo "FAIL: login.html missing 'Sign in'" >&2; return 1; }
  grep -q 'kora:appearance' "${run_dir}/login.html" || { echo "FAIL: login.html missing inline kora:appearance no-FOUC script" >&2; return 1; }
  grep -q 'data-theme="dark"' "${run_dir}/login.html" || { echo 'FAIL: login.html missing SSR data-theme="dark"' >&2; return 1; }
  grep -Eq 'name="theme-color"[^>]*content="#0a0a0a"|content="#0a0a0a"[^>]*name="theme-color"' "${run_dir}/login.html" || { echo 'FAIL: login.html missing SSR dark theme-color="#0a0a0a"' >&2; return 1; }
  grep -Eq 'name="color-scheme"[^>]*content="dark"|content="dark"[^>]*name="color-scheme"' "${run_dir}/login.html" || { echo 'FAIL: login.html missing SSR dark color-scheme' >&2; return 1; }
  grep -q 'data-slot="drafting-frame"' "${run_dir}/login.html" || { echo 'FAIL: login.html missing shared DraftingFrame' >&2; return 1; }

  curl -sS "${WEB_URL}/signup" > "${run_dir}/signup.html" || return 1
  grep -qi "create account" "${run_dir}/signup.html" || { echo "FAIL: signup.html missing 'Create account'" >&2; return 1; }
  grep -q 'data-slot="drafting-frame"' "${run_dir}/signup.html" || { echo 'FAIL: signup.html missing shared DraftingFrame' >&2; return 1; }

  local browser=""
  browser="$(find_browser)"
  if [[ -n "$browser" ]]; then
    "$browser" --headless=new --disable-gpu --no-sandbox --window-size=1280,900 \
      --virtual-time-budget=8000 "--screenshot=${run_dir}/login.png" "${WEB_URL}/login" >/dev/null 2>&1 || return 1
    "$browser" --headless=new --disable-gpu --no-sandbox --window-size=1280,900 \
      --virtual-time-budget=8000 --dump-dom "${WEB_URL}/login" > "${run_dir}/login.dom.html" 2>/dev/null || return 1
    grep -q 'name="email"' "${run_dir}/login.dom.html" || { echo 'FAIL: login.dom.html missing name="email"' >&2; return 1; }
    grep -q 'name="password"' "${run_dir}/login.dom.html" || { echo 'FAIL: login.dom.html missing name="password"' >&2; return 1; }
    grep -q 'aria-label="Show password"' "${run_dir}/login.dom.html" || { echo 'FAIL: login.dom.html missing Show password toggle' >&2; return 1; }
  else
    echo "Note: Chrome/Chromium not found; skipped headless screenshot and DOM dump."
  fi
}

drive_session_redirect() {
  local run_dir="$1"

  # 1. Unauthenticated GET / serves public Landing page (200)
  curl -sS -o "${run_dir}/root-unauth.html" -w '%{http_code} %{redirect_url}\n' "${WEB_URL}/" > "${run_dir}/root-unauth.txt" || return 1
  local root_code="" root_redirect=""
  read -r root_code root_redirect < "${run_dir}/root-unauth.txt" || true
  [[ "$root_code" == "200" && -z "$root_redirect" ]] || { echo "FAIL: unauthenticated GET / returned code=${root_code} redirect=${root_redirect} (expected 200 Landing)" >&2; return 1; }
  grep -q 'data-slot="landing-page"' "${run_dir}/root-unauth.html" || { echo "FAIL: unauthenticated GET / did not serve Landing page" >&2; return 1; }

  # 2. Unauthenticated protected routes redirect to /login?redirect=...
  : > "${run_dir}/protected-redirects.txt"
  for route_path in "/new" "/settings" "/paths/sample-path-id"; do
    local code="" redir=""
    read -r code redir < <(curl -sS -o "${run_dir}/protected-${route_path//\//_}.html" -w '%{http_code} %{redirect_url}\n' "${WEB_URL}${route_path}") || return 1
    printf '%s\t%s\t%s\n' "$route_path" "$code" "$redir" >> "${run_dir}/protected-redirects.txt"
    if [[ ! "$code" =~ ^3[0-9]{2}$ || "$redir" != *"/login"* || "$redir" != *"redirect="* ]]; then
      echo "FAIL: unauthenticated GET ${route_path} returned code=${code} redirect=${redir} (expected 3xx -> /login?redirect=...)" >&2
      return 1
    fi
  done

  # 3. Authenticated GET / serves permanent Home directly (not Landing, no redirect to /paths/<id>)
  ensure_founder_session
  curl -sS -b "$FOUNDER_COOKIE_JAR" -o "${run_dir}/root-auth.html" -w '%{http_code} %{redirect_url}\n' "${WEB_URL}/" > "${run_dir}/root-auth.txt" || return 1
  local auth_code="" auth_redirect=""
  read -r auth_code auth_redirect < "${run_dir}/root-auth.txt" || true
  [[ "$auth_code" == "200" && -z "$auth_redirect" ]] || { echo "FAIL: authenticated GET / returned code=${auth_code} redirect=${auth_redirect} (expected 200 permanent Home)" >&2; return 1; }
  if grep -q 'data-slot="landing-page"' "${run_dir}/root-auth.html"; then
    echo "FAIL: authenticated GET / rendered Landing page instead of authenticated Home" >&2
    return 1
  fi

  local founder_home_code=""
  founder_home_code="$(curl -sS -b "$FOUNDER_COOKIE_JAR" -o "${run_dir}/home-founder.json" -w '%{http_code}' "${API_URL}/api/v1/home")" || return 1
  [[ "$founder_home_code" == "200" ]] || { echo "FAIL: founder GET /api/v1/home returned ${founder_home_code}" >&2; return 1; }
  node -e '
    const fs = require("node:fs");
    const home = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    if (!home.totals || home.totals.activePathCount < 1) {
      throw new Error("Expected founding Learner Home activePathCount >= 1");
    }
    if (!home.continueStudying || home.continueStudying.pathTitle !== "Application Security") {
      throw new Error(`Expected continueStudying Application Security, got ${JSON.stringify(home.continueStudying)}`);
    }
  ' "${run_dir}/home-founder.json"

  local browser=""
  browser="$(find_browser)"
  if [[ -n "$browser" ]]; then
    ensure_deps "$E2E_DIR"
    NODE_PATH="${E2E_DIR}/node_modules" node - "$browser" "$WEB_URL" "$FOUNDER_COOKIE_JAR" "$run_dir" <<'NODE'
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("@playwright/test");

function loadCookiesFromJar(jarPath, webUrl) {
  const host = new URL(webUrl).hostname;
  return fs
    .readFileSync(jarPath, "utf8")
    .split(/\r?\n/)
    .filter((line) => line && (!line.startsWith("#") || line.startsWith("#HttpOnly_")))
    .map((line) => {
      const clean = line.replace(/^#HttpOnly_/, "");
      const parts = clean.split("\t");
      if (parts.length < 7) return null;
      return {
        name: parts[5],
        value: parts[6],
        domain: host,
        path: parts[2] || "/",
        httpOnly: line.startsWith("#HttpOnly_"),
        secure: parts[3] === "TRUE",
      };
    })
    .filter(Boolean);
}

(async () => {
  const [executablePath, webUrl, jarPath, runDir] = process.argv.slice(2);
  const browser = await chromium.launch({ executablePath, headless: true });

  // Unauthenticated protected route redirects to /login?redirect=...
  const unauthCtx = await browser.newContext();
  const unauthPage = await unauthCtx.newPage();
  await unauthPage.goto(`${webUrl}/settings`, { waitUntil: "networkidle" });
  const loginUrl = new URL(unauthPage.url());
  if (loginUrl.pathname !== "/login" || !loginUrl.searchParams.get("redirect")?.includes("/settings")) {
    throw new Error(`Expected unauthenticated /settings to redirect to /login?redirect=/settings, got ${unauthPage.url()}`);
  }
  await unauthPage.getByRole("heading", { level: 1, name: "Sign in" }).waitFor({ state: "visible" });
  await unauthCtx.close();

  // Authenticated / stays on permanent Home (does not redirect to /paths/<id>), and /login redirects to /
  const authCtx = await browser.newContext();
  await authCtx.addCookies(loadCookiesFromJar(jarPath, webUrl));
  const authPage = await authCtx.newPage();
  await authPage.goto(`${webUrl}/`, { waitUntil: "networkidle" });
  const homeUrl = new URL(authPage.url());
  if (homeUrl.pathname !== "/") {
    throw new Error(`Expected authenticated / to stay on permanent Home (/), got ${authPage.url()}`);
  }
  await authPage.getByRole("heading", { level: 1, name: "Welcome back, Learner" }).waitFor({ state: "visible" });
  await authPage.getByRole("heading", { level: 2, name: "Continue studying" }).waitFor({ state: "visible" });
  await authPage.getByRole("heading", { level: 2, name: "Your Paths" }).waitFor({ state: "visible" });

  await authPage.goto(`${webUrl}/login`, { waitUntil: "networkidle" });
  const postLoginRedirectUrl = new URL(authPage.url());
  if (postLoginRedirectUrl.pathname !== "/") {
    throw new Error(`Expected authenticated /login to redirect to /, got ${authPage.url()}`);
  }

  fs.writeFileSync(
    path.join(runDir, "browser-redirect.json"),
    JSON.stringify(
      {
        ok: true,
        authenticatedRootPath: homeUrl.pathname,
        authenticatedLoginRedirectedTo: postLoginRedirectUrl.pathname,
      },
      null,
      2,
    ),
  );
  await authCtx.close();
  await browser.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
NODE
    local node_rc=$?
    if (( node_rc != 0 )); then
      return "$node_rc"
    fi
  else
    echo "Note: Chrome/Chromium not found; skipped browser session-redirect verification."
  fi
}

drive_home() {
  local run_dir="$1"
  mkdir -p "$STATE_DIR"

  # 1. Unauthenticated GET /api/v1/home returns 401
  local unauth_code=""
  unauth_code="$(curl -sS -o "${run_dir}/home-unauth.json" -w '%{http_code}' "${API_URL}/api/v1/home")" || return 1
  printf '%s\n' "$unauth_code" > "${run_dir}/home-unauth.txt"
  [[ "$unauth_code" == "401" ]] || { echo "FAIL: unauthenticated GET /api/v1/home returned ${unauth_code} (expected 401)" >&2; return 1; }

  # 2. Sign up a disposable Learner for isolated 0-Path -> multi-Path Home verification
  local home_cookie_jar="${STATE_DIR}/cookies-home.txt"
  rm -f "$home_cookie_jar"
  local ts=""
  ts="$(date -u +%s)"
  local home_email="verify-home-${ts}@example.com"
  local home_password="verify-home-password-123"
  local signup_payload=""
  if [[ -n "$INVITE_CODE" ]]; then
    signup_payload="$(node -e 'console.log(JSON.stringify({ name: "Home Verifier", email: process.argv[1], password: process.argv[2], timezone: "UTC", inviteCode: process.argv[3] }))' "$home_email" "$home_password" "$INVITE_CODE")"
  else
    signup_payload="$(node -e 'console.log(JSON.stringify({ name: "Home Verifier", email: process.argv[1], password: process.argv[2], timezone: "UTC" }))' "$home_email" "$home_password")"
  fi
  local signup_code=""
  signup_code="$(curl -sS -c "$home_cookie_jar" -o "${run_dir}/home-signup.json" -w '%{http_code}' \
    -X POST "${API_URL}/api/auth/sign-up/email" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$signup_payload")" || return 1
  [[ "$signup_code" == "200" ]] || { echo "FAIL: home verifier sign-up returned ${signup_code}" >&2; return 1; }

  # 3. Verify 0-Path GET /api/v1/home payload
  local zero_code=""
  zero_code="$(curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-zero-paths.json" -w '%{http_code}' "${API_URL}/api/v1/home")" || return 1
  [[ "$zero_code" == "200" ]] || { echo "FAIL: 0-Path GET /api/v1/home returned ${zero_code}" >&2; return 1; }
  node -e '
    const fs = require("node:fs");
    const home = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    if (home.totals?.activePathCount !== 0 || home.totals?.archivedPathCount !== 0) {
      throw new Error(`Expected 0 active & archived paths, got ${JSON.stringify(home.totals)}`);
    }
    if (home.continueStudying !== null || !Array.isArray(home.paths) || home.paths.length !== 0) {
      throw new Error(`Expected empty 0-Path Home, got ${JSON.stringify(home)}`);
    }
  ' "${run_dir}/home-zero-paths.json"

  local path1_topic="Go Concurrency Patterns"
  local path2_topic="Macroeconomics Basics"
  local draft_topic="Watercolor Landscapes"
  local intake1_id=""

  local browser=""
  browser="$(find_browser)"
  if [[ -n "$browser" ]]; then
    ensure_deps "$E2E_DIR"
    # 4a. Browser 0-Path Home check: Dark-default first paint, DraftingFrame + app-canvas backdrop, starter-topic removal on / and /new, direct inline Intake start on /
    # Reuse the session cookie from home_cookie_jar to avoid extra sign-in calls against auth rate limits.
    intake1_id="$(NODE_PATH="${E2E_DIR}/node_modules" node - "$browser" "$WEB_URL" "$home_cookie_jar" "$path1_topic" "$run_dir" <<'NODE'
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("@playwright/test");

function loadCookiesFromJar(jarPath, webUrl) {
  const host = new URL(webUrl).hostname;
  return fs
    .readFileSync(jarPath, "utf8")
    .split(/\r?\n/)
    .filter((line) => line && (!line.startsWith("#") || line.startsWith("#HttpOnly_")))
    .map((line) => {
      const clean = line.replace(/^#HttpOnly_/, "");
      const parts = clean.split("\t");
      if (parts.length < 7) return null;
      return {
        name: parts[5],
        value: parts[6],
        domain: host,
        path: parts[2] || "/",
        httpOnly: line.startsWith("#HttpOnly_"),
        secure: parts[3] === "TRUE",
      };
    })
    .filter(Boolean);
}

(async () => {
  const [executablePath, webUrl, jarPath, topic, runDir] = process.argv.slice(2);
  const browser = await chromium.launch({ executablePath, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addCookies(loadCookiesFromJar(jarPath, webUrl));
  const page = await ctx.newPage();
  await page.goto(`${webUrl}/`, { waitUntil: "networkidle" });
  if (new URL(page.url()).pathname !== "/") {
    throw new Error(`Expected 0-Path Home on /, got ${page.url()}`);
  }
  await page.getByRole("heading", { level: 1, name: "Welcome, Home" }).waitFor({ state: "visible" });
  await page.getByRole("heading", { level: 2, name: "How Kora works" }).waitFor({ state: "visible" });

  // Verify Dark-default first paint, app-canvas backdrop, and Tier 1 DraftingFrame on 0-Path Home
  const zeroPathCheck = await page.evaluate(() => {
    const backdrop = document.querySelector('[data-slot="app-canvas-backdrop"]');
    const frame = document.querySelector('[data-slot="drafting-frame"]');
    return {
      theme: document.documentElement.dataset.theme ?? null,
      stored: window.localStorage.getItem("kora:appearance"),
      themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null,
      colorScheme: document.querySelector('meta[name="color-scheme"]')?.getAttribute("content") ?? null,
      bg: getComputedStyle(document.body).backgroundColor,
      hasBackdrop: Boolean(backdrop && backdrop.getAttribute("aria-hidden") === "true"),
      frameMarks: frame ? frame.querySelectorAll('[data-slot="registration-mark"]').length : 0,
      hasAccentRule: Boolean(frame?.querySelector('[data-slot="accent-rule-bar"]')),
      hasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  if (
    zeroPathCheck.theme !== "dark" ||
    zeroPathCheck.stored !== null ||
    zeroPathCheck.themeColor !== "#0a0a0a" ||
    zeroPathCheck.colorScheme !== "dark" ||
    zeroPathCheck.bg !== "rgb(10, 10, 10)" ||
    !zeroPathCheck.hasBackdrop ||
    zeroPathCheck.frameMarks !== 4 ||
    !zeroPathCheck.hasAccentRule ||
    zeroPathCheck.hasHorizontalOverflow
  ) {
    throw new Error(`0-Path Home dark-default / DraftingFrame check failed: ${JSON.stringify(zeroPathCheck)}`);
  }
  await page.screenshot({ path: path.join(runDir, "home-zero-dark.png"), fullPage: true });

  if ((await page.getByText("Or start from a topic").count()) !== 0) {
    throw new Error("Hardcoded starter topic label still present on 0-Path Home");
  }
  if ((await page.getByRole("link", { name: "SQL & Database Internals" }).count()) !== 0) {
    throw new Error("Hardcoded starter topic link still present on 0-Path Home");
  }

  // Confirm /new Stage 1 also has no hardcoded starter topic chips
  await page.getByRole("link", { name: "Customize pace & level first" }).click();
  await page.getByRole("heading", { level: 1, name: "New Path" }).waitFor({ state: "visible" });
  if ((await page.getByText("Or start from a topic").count()) !== 0) {
    throw new Error("Hardcoded starter topic label still present on /new Stage 1");
  }
  if ((await page.getByRole("button", { name: "PostgreSQL query tuning" }).count()) !== 0) {
    throw new Error("Hardcoded starter topic chip still present on /new Stage 1");
  }

  // Return to / and create Intake directly via inline Home composer
  await page.getByRole("navigation", { name: "Paths" }).getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Welcome, Home" }).waitFor({ state: "visible" });
  await page.getByLabel("What do you want to learn?").fill(topic);
  await page.getByRole("button", { name: "Start Intake" }).click();
  await page.waitForURL(/\/new\?intakeId=/);
  await page.getByRole("heading", { level: 1, name: `Intake: ${topic}` }).waitFor({ state: "visible" });
  await page.getByRole("textbox", { name: "Your reply" }).waitFor({ state: "visible" });
  const clarifyLockCheck = await page.evaluate(() => ({
    hasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
    hasOuterVerticalOverflow: document.documentElement.scrollHeight > window.innerHeight,
  }));
  if (clarifyLockCheck.hasHorizontalOverflow || clarifyLockCheck.hasOuterVerticalOverflow) {
    throw new Error(`Stage 2 Clarify viewport-lock overflow: ${JSON.stringify(clarifyLockCheck)}`);
  }
  const createdId = new URL(page.url()).searchParams.get("intakeId");
  if (!createdId) {
    throw new Error(`Missing intakeId query param after inline Home start: ${page.url()}`);
  }
  process.stdout.write(createdId);
  await ctx.close();
  await browser.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
NODE
    )" || { rm -f "$home_cookie_jar"; return 1; }
  else
    local i1_code=""
    i1_code="$(curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-intake1.json" -w '%{http_code}' \
      -X POST "${API_URL}/api/v1/intakes" \
      -H "Content-Type: application/json" \
      -H "Origin: ${WEB_URL}" \
      -d "$(node -e 'console.log(JSON.stringify({ topic: process.argv[1] }))' "$path1_topic")")" || return 1
    [[ "$i1_code" == "201" ]] || { echo "FAIL: create intake 1 returned ${i1_code}" >&2; return 1; }
    intake1_id="$(node -e 'console.log(JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).id)' "${run_dir}/home-intake1.json")"
  fi

  # 5. Generate & Start Path 1 and Path 2, complete Step 1 + save Note on Path 1, and create a clarifying Draft for Needs attention
  gen_and_start_home_path() {
    local intake_id="$1"
    local label="$2"
    local g_code=""
    g_code="$(curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-gen-${label}.json" -w '%{http_code}' \
      -X POST "${API_URL}/api/v1/intakes/${intake_id}/generate" \
      -H "Content-Type: application/json" \
      -H "Origin: ${WEB_URL}" \
      -d '{}')" || return 1
    [[ "$g_code" == "202" || "$g_code" == "200" ]] || { echo "FAIL: generate ${label} returned ${g_code}" >&2; return 1; }
    local deadline=$((SECONDS + 30))
    while (( SECONDS < deadline )); do
      curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-poll-${label}.json" "${API_URL}/api/v1/intakes/${intake_id}" || return 1
      local ready=""
      ready="$(node -e '
        const d = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
        if (d.generationStatus === "failed") { console.log("FAILED:" + (d.generationError || "")); }
        else if (d.generationStatus === "idle" && d.draftPath) { console.log("READY"); }
        else { console.log("PENDING"); }
      ' "${run_dir}/home-poll-${label}.json")"
      if [[ "$ready" == "READY" ]]; then
        break
      elif [[ "$ready" == FAILED:* ]]; then
        echo "FAIL: generate ${label} failed (${ready})" >&2
        return 1
      fi
      sleep 0.5
    done
    local s_code=""
    s_code="$(curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-start-${label}.json" -w '%{http_code}' \
      -X POST "${API_URL}/api/v1/intakes/${intake_id}/start" \
      -H "Origin: ${WEB_URL}")" || return 1
    [[ "$s_code" == "201" || "$s_code" == "200" ]] || { echo "FAIL: start ${label} returned ${s_code}" >&2; return 1; }
    node -e 'const d = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")); console.log(d.path?.id ?? d.pathId ?? d.id);' "${run_dir}/home-start-${label}.json"
  }

  local path1_id=""
  path1_id="$(gen_and_start_home_path "$intake1_id" "path1")" || return 1

  local i2_code=""
  i2_code="$(curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-intake2.json" -w '%{http_code}' \
    -X POST "${API_URL}/api/v1/intakes" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$(node -e 'console.log(JSON.stringify({ topic: process.argv[1] }))' "$path2_topic")")" || return 1
  [[ "$i2_code" == "201" ]] || { echo "FAIL: create intake 2 returned ${i2_code}" >&2; return 1; }
  local intake2_id=""
  intake2_id="$(node -e 'console.log(JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).id)' "${run_dir}/home-intake2.json")"
  local path2_id=""
  path2_id="$(gen_and_start_home_path "$intake2_id" "path2")" || return 1

  # Touch Path 1 last (complete Step 1 via override + save Note) so Path 1 outranks newer Path 2 by activity recency!
  curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-path1.json" "${API_URL}/api/v1/paths/${path1_id}" || return 1
  local path1_step1_id=""
  path1_step1_id="$(node -e 'const p = JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")); console.log(p.chapters[0].steps[0].id);' "${run_dir}/home-path1.json")"

  local comp_code=""
  comp_code="$(curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-path1-complete.json" -w '%{http_code}' \
    -X PUT "${API_URL}/api/v1/completions/${path1_step1_id}" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d '{"override":true}')" || return 1
  [[ "$comp_code" == "200" ]] || { echo "FAIL: complete Path 1 Step 1 returned ${comp_code}" >&2; return 1; }

  local note_code=""
  note_code="$(curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-path1-note.json" -w '%{http_code}' \
    -X PUT "${API_URL}/api/v1/steps/${path1_step1_id}/note" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d '{"contentMarkdown":"Channels synchronize goroutines cleanly."}')" || return 1
  [[ "$note_code" == "200" ]] || { echo "FAIL: save Path 1 Step 1 Note returned ${note_code}" >&2; return 1; }

  # Create a clarifying Draft so Needs attention renders on Home
  local i3_code=""
  i3_code="$(curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-draft3.json" -w '%{http_code}' \
    -X POST "${API_URL}/api/v1/intakes" \
    -H "Content-Type: application/json" \
    -H "Origin: ${WEB_URL}" \
    -d "$(node -e 'console.log(JSON.stringify({ topic: process.argv[1] }))' "$draft_topic")")" || return 1
  [[ "$i3_code" == "201" ]] || { echo "FAIL: create clarifying draft returned ${i3_code}" >&2; return 1; }

  # 6. Verify multi-Path GET /api/v1/home JSON payload
  local multi_code=""
  multi_code="$(curl -sS -b "$home_cookie_jar" -o "${run_dir}/home-multi-path.json" -w '%{http_code}' "${API_URL}/api/v1/home")" || return 1
  [[ "$multi_code" == "200" ]] || { echo "FAIL: multi-Path GET /api/v1/home returned ${multi_code}" >&2; return 1; }
  node -e '
    const fs = require("node:fs");
    const home = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const expectedTop = process.argv[2];
    if (home.totals?.activePathCount !== 2) {
      throw new Error(`Expected activePathCount === 2, got ${home.totals?.activePathCount}`);
    }
    if (!Array.isArray(home.paths) || home.paths.length !== 2) {
      throw new Error(`Expected 2 paths, got ${home.paths?.length}`);
    }
    if (home.paths[0].title !== expectedTop) {
      throw new Error(`Expected most recently studied Path "${expectedTop}" first, got "${home.paths[0].title}"`);
    }
    if (!home.continueStudying || home.continueStudying.pathTitle !== expectedTop) {
      throw new Error(`Expected continueStudying "${expectedTop}", got ${JSON.stringify(home.continueStudying)}`);
    }
    if (home.totals.xp < 50 || home.totals.stepsCompletedThisWeek < 1) {
      throw new Error(`Expected xp >= 50 and stepsCompletedThisWeek >= 1, got ${JSON.stringify(home.totals)}`);
    }
    if (!Array.isArray(home.recentActivity) || home.recentActivity.length < 2) {
      throw new Error(`Expected >= 2 recentActivity items, got ${JSON.stringify(home.recentActivity)}`);
    }
    if (!home.closestBadge) {
      throw new Error("Expected closestBadge to be populated");
    }
  ' "${run_dir}/home-multi-path.json" "$path1_topic"

  # 7. Browser verification across desktop (1280x800) and mobile (390x844) viewports
  if [[ -n "$browser" ]]; then
    NODE_PATH="${E2E_DIR}/node_modules" node - "$browser" "$WEB_URL" "$home_cookie_jar" "$path1_topic" "$path2_topic" "$draft_topic" "$run_dir" <<'NODE'
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("@playwright/test");

function loadCookiesFromJar(jarPath, webUrl) {
  const host = new URL(webUrl).hostname;
  return fs
    .readFileSync(jarPath, "utf8")
    .split(/\r?\n/)
    .filter((line) => line && (!line.startsWith("#") || line.startsWith("#HttpOnly_")))
    .map((line) => {
      const clean = line.replace(/^#HttpOnly_/, "");
      const parts = clean.split("\t");
      if (parts.length < 7) return null;
      return {
        name: parts[5],
        value: parts[6],
        domain: host,
        path: parts[2] || "/",
        httpOnly: line.startsWith("#HttpOnly_"),
        secure: parts[3] === "TRUE",
      };
    })
    .filter(Boolean);
}

(async () => {
  const [executablePath, webUrl, jarPath, path1Title, path2Title, draftTitle, runDir] = process.argv.slice(2);
  const cookies = loadCookiesFromJar(jarPath, webUrl);
  const browser = await chromium.launch({ executablePath, headless: true });

  // Desktop 1280x800 check
  const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await desktopCtx.addCookies(cookies);
  const dPage = await desktopCtx.newPage();
  await dPage.goto(`${webUrl}/`, { waitUntil: "networkidle" });
  if (new URL(dPage.url()).pathname !== "/") {
    throw new Error(`Expected desktop Home on /, got ${dPage.url()}`);
  }
  await dPage.getByRole("heading", { level: 1, name: "Welcome back, Home" }).waitFor({ state: "visible" });
  await dPage.getByRole("heading", { level: 2, name: "Continue studying" }).waitFor({ state: "visible" });
  await dPage.getByRole("heading", { level: 2, name: "Needs attention" }).waitFor({ state: "visible" });
  await dPage.getByRole("heading", { level: 2, name: "Your Paths" }).waitFor({ state: "visible" });
  await dPage.getByRole("heading", { level: 2, name: "Recent activity" }).waitFor({ state: "visible" });
  await dPage.getByRole("complementary", { name: "Ledger" }).waitFor({ state: "visible" });
  await dPage.getByText(draftTitle).first().waitFor({ state: "visible" });
  await dPage.getByText(path1Title).first().waitFor({ state: "visible" });
  await dPage.getByText(path2Title).first().waitFor({ state: "visible" });

  const desktopHomeLink = dPage.getByRole("navigation", { name: "Paths" }).getByRole("link", { name: "Home", exact: true });
  const desktopHomeCurrent = await desktopHomeLink.getAttribute("aria-current");
  if (desktopHomeCurrent !== "page") {
    throw new Error(`Expected desktop sidebar Home link aria-current="page", got ${desktopHomeCurrent}`);
  }

  // Verify Dark-default multi-Path Home, Tier 2 Continue studying DraftingFrame, app-canvas backdrop, and zero overflow
  const desktopDarkCheck = await dPage.evaluate(() => {
    const backdrop = document.querySelector('[data-slot="app-canvas-backdrop"]');
    const frame = document.querySelector('[data-slot="drafting-frame"]');
    return {
      theme: document.documentElement.dataset.theme ?? null,
      themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null,
      bg: getComputedStyle(document.body).backgroundColor,
      hasBackdrop: Boolean(backdrop && backdrop.getAttribute("aria-hidden") === "true"),
      frameMarks: frame ? frame.querySelectorAll('[data-slot="registration-mark"]').length : 0,
      hasAccentRule: Boolean(frame?.querySelector('[data-slot="accent-rule-bar"]')),
      hasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  if (
    desktopDarkCheck.theme !== "dark" ||
    desktopDarkCheck.themeColor !== "#0a0a0a" ||
    desktopDarkCheck.bg !== "rgb(10, 10, 10)" ||
    !desktopDarkCheck.hasBackdrop ||
    desktopDarkCheck.frameMarks !== 4 ||
    desktopDarkCheck.hasAccentRule ||
    desktopDarkCheck.hasHorizontalOverflow
  ) {
    throw new Error(`Desktop Dark Home check failed: ${JSON.stringify(desktopDarkCheck)}`);
  }
  await dPage.screenshot({ path: path.join(runDir, "home-desktop.png"), fullPage: true });

  // Switch to Light and System via Quick Switcher (verifying inset Dialog corner marks + 3-way persistence)
  await dPage.getByRole("button", { name: "Open Quick Switcher" }).click();
  const qsDialog = dPage.getByRole("dialog", { name: "Quick Switcher" });
  await qsDialog.waitFor({ state: "visible" });
  const qsMarks = await qsDialog.locator('[data-slot="registration-mark"]').count();
  if (qsMarks !== 4) {
    throw new Error(`Expected Quick Switcher dialog to render 4 inset corner marks, got ${qsMarks}`);
  }
  await qsDialog.getByRole("combobox").fill("Appearance: Light");
  await qsDialog.getByRole("option", { name: "Appearance: Light" }).click();
  await dPage.waitForFunction(() => document.documentElement.dataset.theme === "light");
  const desktopLightCheck = await dPage.evaluate(() => ({
    theme: document.documentElement.dataset.theme ?? null,
    stored: window.localStorage.getItem("kora:appearance"),
    themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null,
    bg: getComputedStyle(document.body).backgroundColor,
    hasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
  }));
  if (
    desktopLightCheck.theme !== "light" ||
    desktopLightCheck.stored !== "light" ||
    desktopLightCheck.themeColor !== "#ffffff" ||
    desktopLightCheck.bg !== "rgb(255, 255, 255)" ||
    desktopLightCheck.hasHorizontalOverflow
  ) {
    throw new Error(`Desktop Light Home check failed: ${JSON.stringify(desktopLightCheck)}`);
  }
  await dPage.screenshot({ path: path.join(runDir, "home-desktop-light.png"), fullPage: true });

  await dPage.getByRole("button", { name: "Open Quick Switcher" }).click();
  await qsDialog.waitFor({ state: "visible" });
  await qsDialog.getByRole("combobox").fill("Appearance: System");
  await qsDialog.getByRole("option", { name: "Appearance: System" }).click();
  await dPage.waitForFunction(() => window.localStorage.getItem("kora:appearance") === "system");
  const systemStoredCheck = await dPage.evaluate(() => ({
    stored: window.localStorage.getItem("kora:appearance"),
    themeAttr: document.documentElement.dataset.theme ?? null,
    colorScheme: document.querySelector('meta[name="color-scheme"]')?.getAttribute("content") ?? null,
  }));
  if (
    systemStoredCheck.stored !== "system" ||
    systemStoredCheck.themeAttr !== null ||
    systemStoredCheck.colorScheme !== "light dark"
  ) {
    throw new Error(`Explicit System persistence check failed: ${JSON.stringify(systemStoredCheck)}`);
  }
  await desktopCtx.close();

  // Mobile 390x844 check
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await mobileCtx.addCookies(cookies);
  const mPage = await mobileCtx.newPage();
  await mPage.goto(`${webUrl}/`, { waitUntil: "networkidle" });
  if (new URL(mPage.url()).pathname !== "/") {
    throw new Error(`Expected mobile Home on /, got ${mPage.url()}`);
  }
  await mPage.getByRole("heading", { level: 1, name: "Welcome back, Home" }).waitFor({ state: "visible" });
  await mPage.getByRole("region", { name: "Progress summary" }).waitFor({ state: "visible" });

  const outsideTabs = await mPage.getByRole("navigation", { name: "Primary" }).getByRole("link").allInnerTexts();
  if (JSON.stringify(outsideTabs) !== JSON.stringify(["Home", "New Path", "Settings"])) {
    throw new Error(`Expected mobile bottom tabs on / to be ["Home","New Path","Settings"], got ${JSON.stringify(outsideTabs)}`);
  }
  const mobileHomeCheck = await mPage.evaluate(() => ({
    theme: document.documentElement.dataset.theme ?? null,
    bg: getComputedStyle(document.body).backgroundColor,
    activeIndicators: document.querySelectorAll('[data-slot="mobile-tab-indicator"]').length,
    hasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
  }));
  if (
    mobileHomeCheck.theme !== "dark" ||
    mobileHomeCheck.bg !== "rgb(10, 10, 10)" ||
    mobileHomeCheck.activeIndicators !== 1 ||
    mobileHomeCheck.hasHorizontalOverflow
  ) {
    throw new Error(`Mobile Dark Home check failed: ${JSON.stringify(mobileHomeCheck)}`);
  }
  await mPage.screenshot({ path: path.join(runDir, "home-mobile.png"), fullPage: true });

  // Open Path -> verify mobile bottom tabs switch to Home | Today | Path | Settings, then tap Home back to /
  await mPage.getByRole("link", { name: "Open Path" }).click();
  await mPage.waitForURL(/\/paths\/[^/]+$/);
  await mPage.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Today", exact: true }).waitFor({ state: "visible" });
  const insideTabs = await mPage.getByRole("navigation", { name: "Primary" }).getByRole("link").allInnerTexts();
  if (JSON.stringify(insideTabs) !== JSON.stringify(["Home", "Today", "Path", "Settings"])) {
    throw new Error(`Expected mobile bottom tabs inside Path to be ["Home","Today","Path","Settings"], got ${JSON.stringify(insideTabs)}`);
  }
  const mobilePathOverflow = await mPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (mobilePathOverflow) {
    throw new Error("Mobile Path Today has horizontal overflow");
  }
  await mPage.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Home", exact: true }).click();
  await mPage.waitForURL(/\/$/);
  await mPage.getByRole("heading", { level: 1, name: "Welcome back, Home" }).waitFor({ state: "visible" });

  fs.writeFileSync(
    path.join(runDir, "home-browser.json"),
    JSON.stringify(
      {
        ok: true,
        desktopDarkCheck,
        desktopLightCheck,
        systemStoredCheck,
        mobileHomeCheck,
        outsideTabs,
        insideTabs,
      },
      null,
      2,
    ),
  );
  await mobileCtx.close();
  await browser.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
NODE
    local browser_rc=$?
    rm -f "$home_cookie_jar"
    if (( browser_rc != 0 )); then
      return "$browser_rc"
    fi
  else
    echo "Note: Chrome/Chromium not found; skipped browser multi-Path Home verification."
    rm -f "$home_cookie_jar"
  fi
}

drive_auth_and_settings() {
  local run_dir="$1"
  mkdir -p "$STATE_DIR"
  rm -f "$FRESH_COOKIE_JAR" "$FOUNDER_COOKIE_JAR"

  local cfg_code=""
  cfg_code="$(curl -sS -o "${run_dir}/auth-config.json" -w '%{http_code}' "${API_URL}/api/auth/config")" || return 1
  [[ "$cfg_code" == "200" ]] || { echo "FAIL: GET /api/auth/config returned ${cfg_code}" >&2; return 1; }

  ensure_fresh_session

  local me_code=""
  me_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/fresh-me.json" -w '%{http_code}' "${API_URL}/api/v1/me")" || return 1
  [[ "$me_code" == "200" ]] || { echo "FAIL: GET /api/v1/me returned ${me_code}" >&2; return 1; }

  local patch_code=""
  patch_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X PATCH \
    -H "Content-Type: application/json" \
    -d '{"timezone":"Europe/Lisbon"}' \
    -o "${run_dir}/fresh-me-updated.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/me")" || return 1
  [[ "$patch_code" == "200" ]] || { echo "FAIL: PATCH /api/v1/me returned ${patch_code}" >&2; return 1; }

  local settings_code=""
  settings_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/settings.html" -w '%{http_code}' "${WEB_URL}/settings")" || return 1
  [[ "$settings_code" == "200" ]] || { echo "FAIL: GET /settings returned ${settings_code}" >&2; return 1; }
  grep -q 'data-theme="dark"' "${run_dir}/settings.html" || { echo 'FAIL: settings.html missing SSR data-theme="dark"' >&2; return 1; }
  grep -Eq 'name="theme-color"[^>]*content="#0a0a0a"|content="#0a0a0a"[^>]*name="theme-color"' "${run_dir}/settings.html" || { echo 'FAIL: settings.html missing SSR dark theme-color' >&2; return 1; }
  grep -q 'Appearance' "${run_dir}/settings.html" || { echo "FAIL: settings.html missing Appearance section" >&2; return 1; }
  grep -q 'Dark is the default' "${run_dir}/settings.html" || { echo "FAIL: settings.html missing Dark-default Appearance description" >&2; return 1; }
  grep -q 'role="combobox"' "${run_dir}/settings.html" || { echo "FAIL: settings.html missing searchable Timezone combobox" >&2; return 1; }

  local wrong_pw_code=""
  wrong_pw_code="$(curl -sS -H "Content-Type: application/json" -H "Origin: ${WEB_URL}" \
    -d "$(printf '{"email":"%s","password":"wrong-password-for-verify"}' "$LEARNER_EMAIL")" \
    -o "${run_dir}/wrong-password.json" -w '%{http_code}' \
    "${WEB_URL}/api/auth/sign-in/email")" || return 1
  [[ "$wrong_pw_code" == "401" ]] || { echo "FAIL: wrong password returned ${wrong_pw_code} (expected 401)" >&2; return 1; }

  ensure_founder_session
  local paths_code=""
  paths_code="$(curl -sS -b "$FOUNDER_COOKIE_JAR" -o "${run_dir}/founder-paths.json" -w '%{http_code}' "${API_URL}/api/v1/paths")" || return 1
  [[ "$paths_code" == "200" ]] || { echo "FAIL: founder GET /api/v1/paths returned ${paths_code}" >&2; return 1; }

  python3 - "$run_dir" <<'PY'
import json, sys
from pathlib import Path
run = Path(sys.argv[1])
fresh_me = json.loads((run / "fresh-me.json").read_text())
updated_me = json.loads((run / "fresh-me-updated.json").read_text())
founder_paths = json.loads((run / "founder-paths.json").read_text())
assert fresh_me["timezone"] == "America/New_York", fresh_me
assert updated_me["timezone"] == "Europe/Lisbon", updated_me
titles = [p["title"] for p in founder_paths.get("paths", [])]
assert "Application Security" in titles, founder_paths
PY
}

drive_intake_and_start() {
  local run_dir="$1"
  ensure_fresh_session

  local empty_topic_code=""
  empty_topic_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -d '{"topic":"   "}' \
    -o "${run_dir}/intake-empty-topic.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/intakes")" || return 1
  [[ "$empty_topic_code" == "422" ]] || { echo "FAIL: POST /api/v1/intakes with empty topic returned ${empty_topic_code} (expected 422)" >&2; return 1; }

  local create_code=""
  create_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -d '{"topic":"Distributed Consensus","experience":"Intermediate","pace":"5–8h","focus":"Balanced"}' \
    -o "${run_dir}/intake-create.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/intakes")" || return 1
  [[ "$create_code" == "201" ]] || { echo "FAIL: POST /api/v1/intakes returned ${create_code}" >&2; return 1; }

  local intake_id=""
  intake_id="$(python3 - "${run_dir}/intake-create.json" <<'PY'
import json, sys
from pathlib import Path
created = json.loads(Path(sys.argv[1]).read_text())
assert len(created["messages"]) == 0, created
brief = created.get("brief")
assert brief is not None, created
assert brief["experience"] == "Intermediate", brief
assert brief["pace"] == "5–8h", brief
assert brief["focus"] == "Balanced", brief
print(created["id"])
PY
)"

  local opener_code=""
  opener_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Accept: text/event-stream" \
    -o "${run_dir}/intake-opener.sse" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/intakes/${intake_id}/opener")" || return 1
  [[ "$opener_code" == "200" ]] || { echo "FAIL: POST /api/v1/intakes/:id/opener returned ${opener_code}" >&2; return 1; }
  grep -q 'event: chunk' "${run_dir}/intake-opener.sse" || { echo "FAIL: intake opener SSE missing chunk event" >&2; return 1; }
  grep -q 'event: brief' "${run_dir}/intake-opener.sse" || { echo "FAIL: intake opener SSE missing brief event" >&2; return 1; }
  grep -q 'event: done' "${run_dir}/intake-opener.sse" || { echo "FAIL: intake opener SSE missing done event" >&2; return 1; }

  local opener_repeat_code=""
  opener_repeat_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Accept: text/event-stream" \
    -o "${run_dir}/intake-opener-repeat.sse" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/intakes/${intake_id}/opener")" || return 1
  [[ "$opener_repeat_code" == "200" ]] || { echo "FAIL: repeat POST /api/v1/intakes/:id/opener returned ${opener_repeat_code}" >&2; return 1; }
  grep -q 'event: done' "${run_dir}/intake-opener-repeat.sse" || { echo "FAIL: repeat intake opener SSE missing done event" >&2; return 1; }

  local after_opener_code=""
  after_opener_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/intake-after-opener.json" -w '%{http_code}' "${API_URL}/api/v1/intakes/${intake_id}")" || return 1
  [[ "$after_opener_code" == "200" ]] || { echo "FAIL: GET /api/v1/intakes/:id after opener returned ${after_opener_code}" >&2; return 1; }

  python3 - "${run_dir}/intake-after-opener.json" <<'PY'
import json, sys
from pathlib import Path
intake = json.loads(Path(sys.argv[1]).read_text())
assert len(intake["messages"]) == 1, intake
assert intake["messages"][0]["role"] == "assistant", intake
assert intake["brief"]["goal"] == "Distributed Consensus", intake["brief"]
PY

  local -a stage2_turns=(
    "I have 3 years of backend Go experience and never used consensus protocols."
    "I want to understand Raft leader election and log replication, and avoid Paxos proofs."
    "I prefer official docs and interactive labs."
    "Use free resources only and evenings only."
  )
  local turn_idx=0
  for turn_text in "${stage2_turns[@]}"; do
    turn_idx=$((turn_idx + 1))
    local msg_code=""
    local payload=""
    payload="$(python3 -c 'import json,sys; print(json.dumps({"content": sys.argv[1]}))' "$turn_text")"
    msg_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
      -H "Content-Type: application/json" \
      -H "Accept: text/event-stream" \
      -d "$payload" \
      -o "${run_dir}/intake-message-${turn_idx}.sse" \
      -w '%{http_code}' \
      "${API_URL}/api/v1/intakes/${intake_id}/messages")" || return 1
    [[ "$msg_code" == "200" ]] || { echo "FAIL: Stage 2 turn ${turn_idx} POST /messages returned ${msg_code}" >&2; return 1; }
    grep -q 'event: brief' "${run_dir}/intake-message-${turn_idx}.sse" || { echo "FAIL: Stage 2 turn ${turn_idx} SSE missing brief event" >&2; return 1; }
    grep -q 'event: done' "${run_dir}/intake-message-${turn_idx}.sse" || { echo "FAIL: Stage 2 turn ${turn_idx} SSE missing done event" >&2; return 1; }
  done

  local after_turn4_code=""
  after_turn4_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/intake-after-turn4.json" -w '%{http_code}' "${API_URL}/api/v1/intakes/${intake_id}")" || return 1
  [[ "$after_turn4_code" == "200" ]] || { echo "FAIL: GET /api/v1/intakes/:id after turn 4 returned ${after_turn4_code}" >&2; return 1; }

  local intake_quota_code=""
  intake_quota_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/intake-quotas.json" -w '%{http_code}' "${API_URL}/api/v1/ai/quotas")" || return 1
  [[ "$intake_quota_code" == "200" ]] || { echo "FAIL: GET /api/v1/ai/quotas returned ${intake_quota_code}" >&2; return 1; }

  python3 - "${run_dir}/intake-after-turn4.json" "${run_dir}/intake-quotas.json" <<'PY'
import json, os, sys
from pathlib import Path
intake = json.loads(Path(sys.argv[1]).read_text())
assert len(intake["messages"]) == 9, intake
assert intake["generationStatus"] == "idle", intake
assert intake["draftPath"] is None, intake
brief = intake["brief"]
assert brief["readyToGenerate"] is True, brief
assert "horizon" in brief and "depth" in brief, brief
assert brief["currentBaseline"], brief
assert "Raft leader election" in brief["inScope"], brief
assert "Paxos proofs" in brief["outOfScope"], brief
assert "docs" in brief["preferredFormats"], brief
assert "free resources only" in brief["constraints"], brief

quotas = json.loads(Path(sys.argv[2]).read_text())
by_op = {q["operation"]: q for q in quotas["quotas"]}
expected_limit = int(os.environ.get("AI_QUOTA_INTAKE_CHAT_LIMIT", "120"))
assert by_op["intake_chat"]["limit"] == expected_limit, by_op["intake_chat"]
assert by_op["intake_chat"]["used"] >= 5, by_op["intake_chat"]
PY

  local gen_code=""
  gen_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -d '{}' \
    -o "${run_dir}/intake-generate.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/intakes/${intake_id}/generate")" || return 1
  [[ "$gen_code" == "202" ]] || { echo "FAIL: POST /api/v1/intakes/:id/generate returned ${gen_code} (expected 202)" >&2; return 1; }

  local doc_code=""
  doc_code="$(curl -sS -o "${run_dir}/openapi-doc.json" -w '%{http_code}' "${API_URL}/doc")" || return 1
  [[ "$doc_code" == "200" ]] || { echo "FAIL: GET /doc returned ${doc_code}" >&2; return 1; }

  python3 - "${run_dir}/openapi-doc.json" "${run_dir}/intake-generate.json" <<'PY'
import json, sys
from pathlib import Path
doc = json.loads(Path(sys.argv[1]).read_text())
schemas = doc.get("components", {}).get("schemas", {})
progress_schema = schemas.get("IntakeGenerationProgress", {})
progress_props = progress_schema.get("properties", {})
for key in (
    "draftTitle",
    "sourcesFound",
    "totalUrls",
    "verifiedUrls",
    "keptUrls",
    "droppedUrls",
    "blueprintRetryReason",
    "repairingChapterCount",
    "repairReason",
    "chapters",
    "updatedAt",
):
    assert key in progress_props, f"Missing {key} in IntakeGenerationProgress: {progress_props}"
intake_view_props = schemas.get("IntakeView", {}).get("properties", {})
assert "generationProgress" in intake_view_props, intake_view_props

gen = json.loads(Path(sys.argv[2]).read_text())
assert gen["generationStatus"] == "generating", gen
assert "generationStage" in gen and "generationChaptersCompleted" in gen and "generationChaptersTotal" in gen, gen
assert "generationProgress" in gen, gen
assert gen["generationAttempts"] == 1, gen
assert gen["generationError"] is None, gen
assert gen["generationStartedAt"] is not None, gen
PY

  local poll_ready=0
  for _ in $(seq 1 30); do
    local poll_code=""
    poll_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/intake-poll.json" -w '%{http_code}' "${API_URL}/api/v1/intakes/${intake_id}")" || return 1
    [[ "$poll_code" == "200" ]] || { echo "FAIL: GET /api/v1/intakes/:id returned ${poll_code}" >&2; return 1; }

    local poll_state=""
    poll_state="$(python3 - "${run_dir}/intake-poll.json" "${run_dir}/intake-poll-progress.json" <<'PY'
import json, sys
from pathlib import Path
data = json.loads(Path(sys.argv[1]).read_text())
status = data.get("generationStatus")
prog = data.get("generationProgress")
if status == "generating" and prog is not None:
    for key in ("draftTitle", "sourcesFound", "totalUrls", "verifiedUrls", "keptUrls", "droppedUrls", "chapters", "updatedAt"):
        assert key in prog, prog
    for ch in prog.get("chapters", []):
        for ckey in ("key", "title", "targetStepCount", "stepCount", "status"):
            assert ckey in ch, ch
    Path(sys.argv[2]).write_text(json.dumps(data, indent=2))
if status == "failed":
    print("failed")
elif status == "idle" and data.get("draftPath") is not None:
    print("ready")
else:
    print("pending")
PY
)"
    if [[ "$poll_state" == "ready" ]]; then
      poll_ready=1
      break
    elif [[ "$poll_state" == "failed" ]]; then
      echo "FAIL: Draft Path generation transitioned to failed: $(cat "${run_dir}/intake-poll.json")" >&2
      return 1
    fi
    sleep 0.5
  done
  [[ "$poll_ready" == "1" ]] || { echo "FAIL: Timed out polling GET /api/v1/intakes/:id for ready Draft Path" >&2; return 1; }

  local list_code=""
  list_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/intakes-list.json" -w '%{http_code}' "${API_URL}/api/v1/intakes?status=in_progress")" || return 1
  [[ "$list_code" == "200" ]] || { echo "FAIL: GET /api/v1/intakes?status=in_progress returned ${list_code}" >&2; return 1; }

  python3 - "$intake_id" "${run_dir}/intake-poll.json" "${run_dir}/intakes-list.json" <<'PY'
import json, sys
from pathlib import Path
intake_id = sys.argv[1]
polled = json.loads(Path(sys.argv[2]).read_text())
listed = json.loads(Path(sys.argv[3]).read_text())

assert polled["generationStatus"] == "idle", polled
assert polled["generationStage"] is None, polled
assert polled["generationProgress"] is None, polled
assert "generationChaptersCompleted" in polled and "generationChaptersTotal" in polled, polled
assert polled["draftPath"] is not None, polled
for ch in polled["draftPath"]["chapters"]:
    for step in ch["steps"]:
        for res in step["resources"]:
            assert "ogImageUrl" in res, res

matching = [item for item in listed.get("intakes", []) if item["id"] == intake_id]
assert len(matching) == 1, listed
assert matching[0]["generationStatus"] == "idle" and matching[0]["hasDraftPath"] is True, matching[0]
assert "generationStage" in matching[0], matching[0]
PY

  # Stage 3 Q&A via /messages must reply grounded in Draft Path while keeping generationStatus == "idle"
  local qa_code=""
  qa_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -H "Accept: text/event-stream" \
    -d '{"content":"Why is Chapter 1 first, and is Step 1 a quiz?"}' \
    -o "${run_dir}/intake-stage3-qa.sse" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/intakes/${intake_id}/messages")" || return 1
  [[ "$qa_code" == "200" ]] || { echo "FAIL: Stage 3 Q&A POST /messages returned ${qa_code}" >&2; return 1; }
  grep -q 'event: done' "${run_dir}/intake-stage3-qa.sse" || { echo "FAIL: Stage 3 Q&A SSE missing done event" >&2; return 1; }
  grep -q 'Foundations of Distributed Consensus' "${run_dir}/intake-stage3-qa.sse" || { echo "FAIL: Stage 3 Q&A reply not grounded in Step 1" >&2; return 1; }

  local after_qa_code=""
  after_qa_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/intake-after-stage3-qa.json" -w '%{http_code}' "${API_URL}/api/v1/intakes/${intake_id}")" || return 1
  [[ "$after_qa_code" == "200" ]] || { echo "FAIL: GET /api/v1/intakes/:id after Stage 3 Q&A returned ${after_qa_code}" >&2; return 1; }

  python3 - "${run_dir}/intake-poll.json" "${run_dir}/intake-after-stage3-qa.json" <<'PY'
import json, sys
from pathlib import Path
before = json.loads(Path(sys.argv[1]).read_text())
after = json.loads(Path(sys.argv[2]).read_text())
assert after["generationStatus"] == "idle", after
assert after["draftPath"] == before["draftPath"], after
assert len(after["messages"]) == len(before["messages"]) + 2, after
PY

  local start_code=""
  start_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -o "${run_dir}/intake-start.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/intakes/${intake_id}/start")" || return 1
  [[ "$start_code" == "201" ]] || { echo "FAIL: POST /api/v1/intakes/:id/start returned ${start_code}" >&2; return 1; }

  local path_id=""
  path_id="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["pathId"])' "${run_dir}/intake-start.json")"

  local path_code=""
  path_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/path.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${path_id}")" || return 1
  [[ "$path_code" == "200" ]] || { echo "FAIL: GET /api/v1/paths/:id returned ${path_code}" >&2; return 1; }

  local new_topic_code=""
  new_topic_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o /dev/null -w '%{http_code}' "${WEB_URL}/new?topic=Distributed%20Consensus")" || return 1
  [[ "$new_topic_code" == "200" ]] || { echo "FAIL: GET /new?topic=... returned ${new_topic_code}" >&2; return 1; }

  local resume_intake_code=""
  resume_intake_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o /dev/null -w '%{http_code}' "${WEB_URL}/new?intakeId=${intake_id}")" || return 1
  [[ "$resume_intake_code" == "200" ]] || { echo "FAIL: GET /new?intakeId=... returned ${resume_intake_code}" >&2; return 1; }

  for sub in "" "/plan" "/badges" "/notes" "/intake"; do
    local ssr_code=""
    ssr_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o /dev/null -w '%{http_code}' "${WEB_URL}/paths/${path_id}${sub}")" || return 1
    [[ "$ssr_code" == "200" ]] || { echo "FAIL: GET /paths/${path_id}${sub} returned ${ssr_code}" >&2; return 1; }
  done

  python3 - "$FLOW_STATE_FILE" "$intake_id" "${run_dir}/path.json" <<'PY'
import json, sys
from pathlib import Path
data = json.loads(Path(sys.argv[3]).read_text())
ch1 = data["chapters"][0]
ch2 = data["chapters"][1]
step1 = ch1["steps"][0]
step2 = ch1["steps"][1]
assert data["path"]["title"] == "Distributed Consensus", data["path"]
assert step1["lockState"] == "unlocked" and step2["lockState"] == "locked"
for res in step1["resources"]:
    assert "ogImageUrl" in res and res["ogImageUrl"] is None, res
Path(sys.argv[1]).write_text(json.dumps({
    "intakeId": sys.argv[2],
    "pathId": data["path"]["id"],
    "chapter1Id": ch1["id"],
    "chapter2Id": ch2["id"],
    "step1Id": step1["id"],
    "step2Id": step2["id"],
}, indent=2))
PY

  read -r chapter1_id step1_id < <(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d["chapter1Id"], d["step1Id"])' "$FLOW_STATE_FILE")

  # Verify manual + Add Resource YouTube auto-tagging (kind: "video") and ogImageUrl: null fallback
  local yt_add_code=""
  yt_add_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -d '{"title":"Raft Consensus Walkthrough","url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}' \
    -o "${run_dir}/resource-add-youtube.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/steps/${step1_id}/resources")" || return 1
  [[ "$yt_add_code" == "201" ]] || { echo "FAIL: POST /api/v1/steps/:stepId/resources returned ${yt_add_code}" >&2; return 1; }

  local step_yt_code=""
  step_yt_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/step1-youtube.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}")" || return 1
  [[ "$step_yt_code" == "200" ]] || { echo "FAIL: GET step1 after adding YouTube resource returned ${step_yt_code}" >&2; return 1; }

  local yt_res_id=""
  yt_res_id="$(python3 - "${run_dir}/resource-add-youtube.json" "${run_dir}/step1-youtube.json" <<'PY'
import json, sys
from pathlib import Path
added = json.loads(Path(sys.argv[1]).read_text())
step_detail = json.loads(Path(sys.argv[2]).read_text())
assert added["kind"] == "video", added
assert added["domain"] == "www.youtube.com", added
assert added["ogImageUrl"] is None, added
persisted = [r for r in step_detail["step"]["resources"] if r["id"] == added["id"]]
assert len(persisted) == 1 and persisted[0]["kind"] == "video" and persisted[0]["ogImageUrl"] is None, step_detail
print(added["id"])
PY
)"

  local yt_del_code=""
  yt_del_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X DELETE \
    -o "${run_dir}/resource-delete-youtube.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/steps/${step1_id}/resources/${yt_res_id}")" || return 1
  [[ "$yt_del_code" == "200" ]] || { echo "FAIL: DELETE temporary YouTube resource returned ${yt_del_code}" >&2; return 1; }

  for sub in "/plan?open=${chapter1_id}" "/steps/${step1_id}" "/steps/${step1_id}?tab=tutor" "/steps/${step1_id}?tab=notes" "/steps/${step1_id}?tab=quiz"; do
    local param_code=""
    param_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o /dev/null -w '%{http_code}' "${WEB_URL}/paths/${path_id}${sub}")" || return 1
    [[ "$param_code" == "200" ]] || { echo "FAIL: GET /paths/${path_id}${sub} returned ${param_code}" >&2; return 1; }
  done
}

drive_study_loop() {
  local run_dir="$1"
  ensure_fresh_session
  [[ -f "$FLOW_STATE_FILE" ]] || drive_intake_and_start "$run_dir"

  read -r path_id step1_id step2_id < <(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d["pathId"], d["step1Id"], d["step2Id"])' "$FLOW_STATE_FILE")

  local step_code=""
  step_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/step1.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}")" || return 1
  [[ "$step_code" == "200" ]] || { echo "FAIL: GET step1 returned ${step_code}" >&2; return 1; }

  local note_marker="Verify note marker: majority quorum prevents split-brain."
  local note_code=""
  note_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X PUT \
    -H "Content-Type: application/json" \
    -d "{\"contentMarkdown\":\"${note_marker}\"}" \
    -o "${run_dir}/note-put.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/steps/${step1_id}/note")" || return 1
  [[ "$note_code" == "200" ]] || { echo "FAIL: PUT note returned ${note_code}" >&2; return 1; }

  local notes_code=""
  notes_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/path-notes.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${path_id}/notes")" || return 1
  [[ "$notes_code" == "200" ]] || { echo "FAIL: GET path notes returned ${notes_code}" >&2; return 1; }

  local locked_code=""
  locked_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X PUT \
    -H "Content-Type: application/json" \
    -d '{"override":true}' \
    -o "${run_dir}/step2-locked.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/completions/${step2_id}")" || return 1
  [[ "$locked_code" == "409" ]] || { echo "FAIL: locked step2 PUT returned ${locked_code} (expected 409)" >&2; return 1; }

  # Locked Step 2 returns 409 on Study Guide and Tutor mutations
  local locked_guide_code=""
  locked_guide_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -o "${run_dir}/step2-guide-locked.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step2_id}/study-guide")" || return 1
  [[ "$locked_guide_code" == "409" ]] || { echo "FAIL: locked step2 POST study-guide returned ${locked_guide_code} (expected 409)" >&2; return 1; }

  local locked_tutor_post_code=""
  locked_tutor_post_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -d '{"content":"Skip ahead"}' \
    -o "${run_dir}/step2-tutor-post-locked.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step2_id}/tutor/messages")" || return 1
  [[ "$locked_tutor_post_code" == "409" ]] || { echo "FAIL: locked step2 POST tutor returned ${locked_tutor_post_code} (expected 409)" >&2; return 1; }

  local locked_tutor_del_code=""
  locked_tutor_del_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X DELETE \
    -o "${run_dir}/step2-tutor-del-locked.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step2_id}/tutor/messages")" || return 1
  [[ "$locked_tutor_del_code" == "409" ]] || { echo "FAIL: locked step2 DELETE tutor returned ${locked_tutor_del_code} (expected 409)" >&2; return 1; }

  # Stream on-demand Study Guide for Step 1 and verify persistence on StepDetailView
  local guide_code=""
  guide_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Accept: text/event-stream" \
    -o "${run_dir}/study-guide.sse" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}/study-guide")" || return 1
  [[ "$guide_code" == "200" ]] || { echo "FAIL: POST study-guide returned ${guide_code}" >&2; return 1; }
  grep -q 'event: done' "${run_dir}/study-guide.sse" || { echo "FAIL: study-guide SSE missing done event" >&2; return 1; }

  local step_after_guide_code=""
  step_after_guide_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/step1-after-guide.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}")" || return 1
  [[ "$step_after_guide_code" == "200" ]] || { echo "FAIL: GET step1 after guide returned ${step_after_guide_code}" >&2; return 1; }

  # Regenerate cached Study Guide (modal header Regenerate flow) and verify persistence
  local guide_regen_code=""
  guide_regen_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Accept: text/event-stream" \
    -o "${run_dir}/study-guide-regen.sse" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}/study-guide")" || return 1
  [[ "$guide_regen_code" == "200" ]] || { echo "FAIL: POST study-guide regenerate returned ${guide_regen_code}" >&2; return 1; }
  grep -q 'event: done' "${run_dir}/study-guide-regen.sse" || { echo "FAIL: study-guide regenerate SSE missing done event" >&2; return 1; }

  # Stream Step 1 Tutor turn, verify persistence, and reset thread cleanly without affecting Study Guide or Notes
  local tutor_post_code=""
  tutor_post_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -H "Accept: text/event-stream" \
    -d '{"content":"Explain why randomized election timeouts prevent split votes."}' \
    -o "${run_dir}/tutor.sse" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}/tutor/messages")" || return 1
  [[ "$tutor_post_code" == "200" ]] || { echo "FAIL: POST tutor message returned ${tutor_post_code}" >&2; return 1; }
  grep -q 'event: done' "${run_dir}/tutor.sse" || { echo "FAIL: tutor SSE missing done event" >&2; return 1; }

  local tutor_get_code=""
  tutor_get_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/tutor-thread.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}/tutor/messages")" || return 1
  [[ "$tutor_get_code" == "200" ]] || { echo "FAIL: GET tutor messages returned ${tutor_get_code}" >&2; return 1; }

  local tutor_del_code=""
  tutor_del_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X DELETE \
    -o "${run_dir}/tutor-reset.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}/tutor/messages")" || return 1
  [[ "$tutor_del_code" == "200" ]] || { echo "FAIL: DELETE tutor messages returned ${tutor_del_code}" >&2; return 1; }

  local sl_quota_code=""
  sl_quota_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/step-learning-quotas.json" -w '%{http_code}' "${API_URL}/api/v1/ai/quotas")" || return 1
  [[ "$sl_quota_code" == "200" ]] || { echo "FAIL: GET /api/v1/ai/quotas returned ${sl_quota_code}" >&2; return 1; }

  local quiz_code=""
  quiz_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -d '{}' \
    -o "${run_dir}/quiz.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}/quiz")" || return 1
  [[ "$quiz_code" == "200" ]] || { echo "FAIL: POST quiz returned ${quiz_code}" >&2; return 1; }

  local quiz_id=""
  quiz_id="$(python3 -c 'import json,sys; q=json.load(open(sys.argv[1])); assert 6 <= len(q["questions"]) <= 8, q; print(q["id"])' "${run_dir}/quiz.json")"

  local attempt_code=""
  attempt_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -d "{\"quizId\":\"${quiz_id}\",\"answers\":[[0],[0,2],[1],[1,3],[0],[1,2]]}" \
    -o "${run_dir}/quiz-attempt.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}/quiz/attempts")" || return 1
  [[ "$attempt_code" == "200" ]] || { echo "FAIL: POST quiz attempt returned ${attempt_code}" >&2; return 1; }

  local sticky_code=""
  sticky_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X DELETE \
    -o "${run_dir}/sticky-delete.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/completions/${step1_id}")" || return 1
  [[ "$sticky_code" == "409" ]] || { echo "FAIL: DELETE sticky quiz completion returned ${sticky_code} (expected 409)" >&2; return 1; }

  python3 - "$run_dir" "$note_marker" <<'PY'
import json, os, sys
from pathlib import Path
run = Path(sys.argv[1])
marker = sys.argv[2]
step_after_guide = json.loads((run / "step1-after-guide.json").read_text())
assert step_after_guide["studyGuideMarkdown"] and step_after_guide["studyGuideGeneratedAt"], step_after_guide
thread = json.loads((run / "tutor-thread.json").read_text())
assert len(thread["messages"]) == 2, thread
reset = json.loads((run / "tutor-reset.json").read_text())
assert reset["deletedCount"] == 2, reset
quotas = json.loads((run / "step-learning-quotas.json").read_text())
by_op = {q["operation"]: q for q in quotas["quotas"]}
assert by_op["study_guide"]["limit"] == int(os.environ.get("AI_QUOTA_STUDY_GUIDE_LIMIT", "30")), by_op["study_guide"]
assert by_op["study_guide"]["used"] >= 1, by_op["study_guide"]
assert by_op["step_tutor"]["limit"] == int(os.environ.get("AI_QUOTA_STEP_TUTOR_LIMIT", "100")), by_op["step_tutor"]
assert by_op["step_tutor"]["used"] >= 1, by_op["step_tutor"]
notes = json.loads((run / "path-notes.json").read_text())
assert notes["totalNotes"] == 1 and marker in notes["chapters"][0]["notes"][0]["contentMarkdown"], notes
attempt = json.loads((run / "quiz-attempt.json").read_text())
assert attempt["passed"] is True and attempt["scorePercent"] == 100, attempt
comp = attempt["completion"]
assert comp["xpDelta"] == 50 and "first-step" in comp["newlyEarnedBadgeIds"] and comp["streakChanged"] is True, comp
step2 = comp["view"]["chapters"][0]["steps"][1]
assert step2["lockState"] == "unlocked", step2
PY
}

drive_chapter_summary() {
  local run_dir="$1"
  ensure_fresh_session
  [[ -f "$FLOW_STATE_FILE" ]] || drive_study_loop "$run_dir"

  local chapter1_id="" chapter2_id=""
  read -r chapter1_id chapter2_id < <(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d["chapter1Id"], d["chapter2Id"])' "$FLOW_STATE_FILE")

  local unreached_code=""
  unreached_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -H "Accept: text/event-stream" \
    -d '{"regenerate":false}' \
    -o "${run_dir}/summary-unreached.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/chapters/${chapter2_id}/summary")" || return 1
  [[ "$unreached_code" == "409" ]] || { echo "FAIL: unreached Chapter 2 summary returned ${unreached_code} (expected 409)" >&2; return 1; }

  local sum_code=""
  sum_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -H "Accept: text/event-stream" \
    -d '{"regenerate":false}' \
    -o "${run_dir}/summary.sse" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/chapters/${chapter1_id}/summary")" || return 1
  [[ "$sum_code" == "200" ]] || { echo "FAIL: POST chapter summary returned ${sum_code}" >&2; return 1; }
  grep -q 'majority quorum prevents split-brain' "${run_dir}/summary.sse" || { echo "FAIL: streamed summary did not include saved Note" >&2; return 1; }

  local cached_code=""
  cached_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/summary-cached.json" -w '%{http_code}' "${API_URL}/api/v1/chapters/${chapter1_id}/summary")" || return 1
  [[ "$cached_code" == "200" ]] || { echo "FAIL: GET cached summary returned ${cached_code}" >&2; return 1; }

  # Regenerate cached Chapter Summary (modal header Regenerate flow) and verify Path summaryGeneratedAt sync
  local regen_sum_code=""
  regen_sum_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -H "Accept: text/event-stream" \
    -d '{"regenerate":true}' \
    -o "${run_dir}/summary-regen.sse" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/chapters/${chapter1_id}/summary")" || return 1
  [[ "$regen_sum_code" == "200" ]] || { echo "FAIL: POST chapter summary regenerate returned ${regen_sum_code}" >&2; return 1; }
  grep -q 'event: done' "${run_dir}/summary-regen.sse" || { echo "FAIL: chapter summary regenerate SSE missing done event" >&2; return 1; }

  local path_id=""
  read -r path_id < <(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["pathId"])' "$FLOW_STATE_FILE")
  local path_after_sum_code=""
  path_after_sum_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/path-after-summary.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${path_id}")" || return 1
  [[ "$path_after_sum_code" == "200" ]] || { echo "FAIL: GET path after summary returned ${path_after_sum_code}" >&2; return 1; }

  local quota_code=""
  quota_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/quotas.json" -w '%{http_code}' "${API_URL}/api/v1/ai/quotas")" || return 1
  [[ "$quota_code" == "200" ]] || { echo "FAIL: GET /api/v1/ai/quotas returned ${quota_code}" >&2; return 1; }

  python3 - "$run_dir" <<'PY'
import json, sys
from pathlib import Path
run = Path(sys.argv[1])
cached = json.loads((run / "summary-cached.json").read_text())
assert cached["summaryMarkdown"] and "majority quorum prevents split-brain" in cached["summaryMarkdown"], cached
path_view = json.loads((run / "path-after-summary.json").read_text())
assert path_view["chapters"][0]["summaryGeneratedAt"] is not None, path_view["chapters"][0]
quotas = json.loads((run / "quotas.json").read_text())
by_op = {q["operation"]: q["used"] for q in quotas["quotas"]}
assert by_op.get("chapter_summary", 0) >= 2, quotas
PY
}

drive_path_lifecycle() {
  local run_dir="$1"
  ensure_fresh_session
  ensure_founder_session
  [[ -f "$FLOW_STATE_FILE" ]] || drive_study_loop "$run_dir"

  read -r intake_id path_id chapter1_id step1_id < <(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d["intakeId"], d["pathId"], d["chapter1Id"], d["step1Id"])' "$FLOW_STATE_FILE")

  # Cross-Learner isolation: founding Learner must receive 404 on fresh Learner's resources
  for url in \
    "${API_URL}/api/v1/paths/${path_id}" \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}" \
    "${API_URL}/api/v1/paths/${path_id}/steps/${step1_id}/tutor/messages" \
    "${API_URL}/api/v1/steps/${step1_id}/note" \
    "${API_URL}/api/v1/chapters/${chapter1_id}/summary" \
    "${API_URL}/api/v1/intakes/${intake_id}"; do
    local iso_code=""
    iso_code="$(curl -sS -b "$FOUNDER_COOKIE_JAR" -o /dev/null -w '%{http_code}' "$url")" || return 1
    [[ "$iso_code" == "404" ]] || { echo "FAIL: cross-Learner GET ${url} returned ${iso_code} (expected 404)" >&2; return 1; }
  done

  # Archive & unarchive Path (preserves completions and global XP)
  local arch_code=""
  arch_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X PATCH \
    -H "Content-Type: application/json" \
    -d '{"status":"archived"}' \
    -o "${run_dir}/archive.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}")" || return 1
  [[ "$arch_code" == "200" ]] || { echo "FAIL: archive PATCH returned ${arch_code}" >&2; return 1; }

  local unarch_code=""
  unarch_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X PATCH \
    -H "Content-Type: application/json" \
    -d '{"status":"active"}' \
    -o "${run_dir}/unarchive.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}")" || return 1
  [[ "$unarch_code" == "200" ]] || { echo "FAIL: unarchive PATCH returned ${unarch_code}" >&2; return 1; }

  # Permanent delete cascades
  local del_code=""
  del_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X DELETE \
    -o "${run_dir}/delete.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${path_id}")" || return 1
  [[ "$del_code" == "200" ]] || { echo "FAIL: DELETE path returned ${del_code}" >&2; return 1; }

  rm -f "$FLOW_STATE_FILE"

  python3 - "$run_dir" <<'PY'
import json, sys
from pathlib import Path
run = Path(sys.argv[1])
arch = json.loads((run / "archive.json").read_text())
unarch = json.loads((run / "unarchive.json").read_text())
deleted = json.loads((run / "delete.json").read_text())
assert arch["path"]["status"] == "archived" and arch["learnerTotals"]["xp"] == 50, arch
assert unarch["path"]["status"] == "active" and unarch["learnerTotals"]["xp"] == 50, unarch
assert deleted["deletedPathId"] == arch["path"]["id"] and deleted["totals"]["xp"] == 0, deleted
PY
}

branch_generate_poll() {
  local intake_id="$1"
  local payload="$2"
  local out_file="$3"
  local req_file="${out_file%.json}.req.json"

  local gen_code=""
  gen_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -d "$payload" \
    -o "$req_file" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/intakes/${intake_id}/generate")" || return 1
  [[ "$gen_code" == "202" ]] || { echo "FAIL: POST /api/v1/intakes/${intake_id}/generate returned ${gen_code} (expected 202)" >&2; return 1; }

  local poll_ready=0
  for _ in $(seq 1 40); do
    local poll_code=""
    poll_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "$out_file" -w '%{http_code}' "${API_URL}/api/v1/intakes/${intake_id}")" || return 1
    [[ "$poll_code" == "200" ]] || { echo "FAIL: GET /api/v1/intakes/${intake_id} returned ${poll_code}" >&2; return 1; }

    local poll_state=""
    poll_state="$(python3 - "$out_file" <<'PY'
import json, sys
from pathlib import Path
data = json.loads(Path(sys.argv[1]).read_text())
status = data.get("generationStatus")
if status == "failed":
    print("failed")
elif status == "idle" and data.get("draftPath") is not None:
    print("ready")
else:
    print("pending")
PY
)"
    if [[ "$poll_state" == "ready" ]]; then
      poll_ready=1
      break
    elif [[ "$poll_state" == "failed" ]]; then
      echo "FAIL: Branching Draft Path generation failed: $(cat "$out_file")" >&2
      return 1
    fi
    sleep 0.5
  done
  [[ "$poll_ready" == "1" ]] || { echo "FAIL: Timed out polling GET /api/v1/intakes/${intake_id}" >&2; return 1; }
}

drive_branching_paths() {
  local run_dir="$1"
  ensure_founder_session
  ensure_fresh_session

  # 1. Seeded AppSec Path linear prerequisiteChapterIds backfill
  local founder_paths_code=""
  founder_paths_code="$(curl -sS -b "$FOUNDER_COOKIE_JAR" -o "${run_dir}/founder-paths.json" -w '%{http_code}' "${API_URL}/api/v1/paths")" || return 1
  [[ "$founder_paths_code" == "200" ]] || { echo "FAIL: founder GET /api/v1/paths returned ${founder_paths_code}" >&2; return 1; }

  local seeded_path_id=""
  seeded_path_id="$(python3 - "${run_dir}/founder-paths.json" <<'PY'
import json, sys
from pathlib import Path
data = json.loads(Path(sys.argv[1]).read_text())
appsec = [p for p in data.get("paths", []) if p["title"] == "Application Security"]
assert len(appsec) == 1, data
assert appsec[0]["openBranchCount"] == 1, appsec[0]
print(appsec[0]["id"])
PY
)" || return 1

  local seeded_prog_code=""
  seeded_prog_code="$(curl -sS -b "$FOUNDER_COOKIE_JAR" -o "${run_dir}/seeded-progress.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${seeded_path_id}")" || return 1
  [[ "$seeded_prog_code" == "200" ]] || { echo "FAIL: founder GET /api/v1/paths/${seeded_path_id} returned ${seeded_prog_code}" >&2; return 1; }

  python3 - "${run_dir}/seeded-progress.json" <<'PY' || return 1
import json, sys
from pathlib import Path
prog = json.loads(Path(sys.argv[1]).read_text())
chapters = prog["chapters"]
assert len(chapters) >= 2, chapters
assert chapters[0]["prerequisiteChapterIds"] == [], chapters[0]
for i in range(1, len(chapters)):
    assert chapters[i]["prerequisiteChapterIds"] == [chapters[i - 1]["id"]], chapters[i]
PY

  # 2. Branching Intake creation + initial 4-Chapter diamond DAG + structurePreference toggle
  local create_code=""
  create_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -d '{"topic":"Application Security Engineering"}' \
    -o "${run_dir}/branch-intake-create.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/intakes")" || return 1
  [[ "$create_code" == "201" ]] || { echo "FAIL: branching POST /api/v1/intakes returned ${create_code}" >&2; return 1; }

  local branch_intake_id=""
  branch_intake_id="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["id"])' "${run_dir}/branch-intake-create.json")" || return 1

  branch_generate_poll "$branch_intake_id" '{}' "${run_dir}/branch-draft-initial.json" || return 1
  python3 - "${run_dir}/branch-draft-initial.json" <<'PY' || return 1
import json, sys
from pathlib import Path
draft = json.loads(Path(sys.argv[1]).read_text())["draftPath"]
chapters = draft["chapters"]
assert [c["key"] for c in chapters] == [
    "core-foundations",
    "defensive-engineering",
    "hands-on-verification",
    "capstone-synthesis",
], chapters
assert chapters[0]["prerequisiteKeys"] == [], chapters
assert chapters[1]["prerequisiteKeys"] == ["core-foundations"], chapters
assert chapters[2]["prerequisiteKeys"] == ["core-foundations"], chapters
assert chapters[3]["prerequisiteKeys"] == ["defensive-engineering", "hands-on-verification"], chapters
PY

  branch_generate_poll "$branch_intake_id" '{"instruction":"Flatten this to linear","structurePreference":"linear"}' "${run_dir}/branch-draft-linear.json" || return 1
  python3 - "${run_dir}/branch-draft-linear.json" <<'PY' || return 1
import json, sys
from pathlib import Path
intake = json.loads(Path(sys.argv[1]).read_text())
chapters = intake["draftPath"]["chapters"]
assert intake["brief"]["structurePreference"] == "linear", intake["brief"]
assert len(chapters) == 4, chapters
assert chapters[0]["prerequisiteKeys"] == [], chapters
for i in range(1, len(chapters)):
    assert chapters[i]["prerequisiteKeys"] == [chapters[i - 1]["key"]], chapters
PY

  branch_generate_poll "$branch_intake_id" '{"instruction":"Split into parallel Branches","structurePreference":"branching"}' "${run_dir}/branch-draft-restored.json" || return 1
  python3 - "${run_dir}/branch-draft-restored.json" <<'PY' || return 1
import json, sys
from pathlib import Path
intake = json.loads(Path(sys.argv[1]).read_text())
chapters = intake["draftPath"]["chapters"]
assert intake["brief"]["structurePreference"] == "branching", intake["brief"]
assert len(chapters) == 4, chapters
assert chapters[0]["prerequisiteKeys"] == [], chapters
assert chapters[1]["prerequisiteKeys"] == [chapters[0]["key"]], chapters
assert chapters[2]["prerequisiteKeys"] == [chapters[0]["key"]], chapters
assert chapters[3]["prerequisiteKeys"] == [chapters[1]["key"], chapters[2]["key"]], chapters
PY

  # 3. Start Path & verify root completion fork -> activeFrontiers / openBranchCount / chapterTransition / SSR
  local start_code=""
  start_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X POST \
    -o "${run_dir}/branch-start.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/intakes/${branch_intake_id}/start")" || return 1
  [[ "$start_code" == "201" ]] || { echo "FAIL: branching POST /start returned ${start_code}" >&2; return 1; }

  local branch_path_id=""
  branch_path_id="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["pathId"])' "${run_dir}/branch-start.json")" || return 1

  local init_prog_code=""
  init_prog_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/branch-path-initial.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${branch_path_id}")" || return 1
  [[ "$init_prog_code" == "200" ]] || { echo "FAIL: GET branching path returned ${init_prog_code}" >&2; return 1; }

  local root_step_id="" branch1_id="" branch1_step_id="" branch2_id="" branch2_step_id="" capstone_step_id=""
  local dag_ids=""
  dag_ids="$(
    python3 - "${run_dir}/branch-path-initial.json" <<'PY'
import json, sys
from pathlib import Path
prog = json.loads(Path(sys.argv[1]).read_text())
ch0, ch1, ch2, ch3 = prog["chapters"]
assert ch0["lockState"] == "unlocked", ch0
assert ch1["lockState"] == "locked" and ch1["prerequisiteChapterIds"] == [ch0["id"]], ch1
assert ch2["lockState"] == "locked" and ch2["prerequisiteChapterIds"] == [ch0["id"]], ch2
assert ch3["lockState"] == "locked" and set(ch3["prerequisiteChapterIds"]) == {ch1["id"], ch2["id"]}, ch3
print(
    ch0["steps"][0]["id"],
    ch1["id"],
    ch1["steps"][0]["id"],
    ch2["id"],
    ch2["steps"][0]["id"],
    ch3["steps"][0]["id"],
)
PY
  )" || { echo "FAIL: initial branching DAG assertions failed" >&2; return 1; }
  read -r root_step_id branch1_id branch1_step_id branch2_id branch2_step_id capstone_step_id <<< "$dag_ids"
  [[ -n "$root_step_id" && -n "$capstone_step_id" ]] || { echo "FAIL: initial branching DAG assertions failed" >&2; return 1; }

  local root_done_code=""
  root_done_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X PUT \
    -H "Content-Type: application/json" \
    -d '{"override":true}' \
    -o "${run_dir}/branch-root-complete.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/completions/${root_step_id}")" || return 1
  [[ "$root_done_code" == "200" ]] || { echo "FAIL: complete root step returned ${root_done_code}" >&2; return 1; }

  local list_after_fork_code=""
  list_after_fork_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/branch-list-fork.json" -w '%{http_code}' "${API_URL}/api/v1/paths")" || return 1
  [[ "$list_after_fork_code" == "200" ]] || { echo "FAIL: GET /api/v1/paths after fork returned ${list_after_fork_code}" >&2; return 1; }

  local fork_prog_code=""
  fork_prog_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/branch-prog-fork.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${branch_path_id}")" || return 1
  [[ "$fork_prog_code" == "200" ]] || { echo "FAIL: GET path after fork returned ${fork_prog_code}" >&2; return 1; }

  local root_step_code=""
  root_step_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/branch-root-step.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${branch_path_id}/steps/${root_step_id}")" || return 1
  [[ "$root_step_code" == "200" ]] || { echo "FAIL: GET root step after fork returned ${root_step_code}" >&2; return 1; }

  python3 - "$branch_path_id" "$branch1_id" "$branch2_id" \
    "${run_dir}/branch-list-fork.json" "${run_dir}/branch-prog-fork.json" "${run_dir}/branch-root-step.json" <<'PY' || return 1
import json, sys
from pathlib import Path
path_id, b1_id, b2_id = sys.argv[1:4]
listed = json.loads(Path(sys.argv[4]).read_text())
prog = json.loads(Path(sys.argv[5]).read_text())
step_detail = json.loads(Path(sys.argv[6]).read_text())

summary = [p for p in listed["paths"] if p["id"] == path_id]
assert len(summary) == 1 and summary[0]["openBranchCount"] == 2, listed
assert len(prog["activeFrontiers"]) == 2, prog["activeFrontiers"]
assert {f["chapterId"] for f in prog["activeFrontiers"]} == {b1_id, b2_id}, prog["activeFrontiers"]
assert prog["chapters"][3]["lockState"] == "locked", prog["chapters"][3]

trans = step_detail["chapterTransition"]
assert trans is not None and trans["kind"] == "fork", step_detail
assert {c["id"] for c in trans["chapters"]} == {b1_id, b2_id}, trans
PY

  for sub in "/plan" "/plan?chapter=${branch2_id}" "?chapter=${branch2_id}"; do
    local ssr_code=""
    ssr_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o /dev/null -w '%{http_code}' "${WEB_URL}/paths/${branch_path_id}${sub}")" || return 1
    [[ "$ssr_code" == "200" ]] || { echo "FAIL: SSR GET /paths/${branch_path_id}${sub} returned ${ssr_code}" >&2; return 1; }
  done

  # 4. Complete Branch 1 (Capstone stays locked -> strict AND), complete Branch 2 + Capstone, then untick Branch 2
  local b1_done_code=""
  b1_done_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X PUT \
    -H "Content-Type: application/json" \
    -d '{"override":true}' \
    -o "${run_dir}/branch-b1-complete.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/completions/${branch1_step_id}")" || return 1
  [[ "$b1_done_code" == "200" ]] || { echo "FAIL: complete branch 1 returned ${b1_done_code}" >&2; return 1; }

  local mid_prog_code=""
  mid_prog_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/branch-prog-mid.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${branch_path_id}")" || return 1
  [[ "$mid_prog_code" == "200" ]] || { echo "FAIL: GET path after branch 1 returned ${mid_prog_code}" >&2; return 1; }
  python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert d["chapters"][3]["lockState"]=="locked", d["chapters"][3]' "${run_dir}/branch-prog-mid.json" || return 1

  local b2_done_code=""
  b2_done_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X PUT \
    -H "Content-Type: application/json" \
    -d '{}' \
    -o "${run_dir}/branch-b2-complete.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/completions/${branch2_step_id}")" || return 1
  [[ "$b2_done_code" == "200" ]] || { echo "FAIL: complete branch 2 returned ${b2_done_code}" >&2; return 1; }

  local cap_done_code=""
  cap_done_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X PUT \
    -H "Content-Type: application/json" \
    -d '{}' \
    -o "${run_dir}/branch-cap-complete.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/completions/${capstone_step_id}")" || return 1
  [[ "$cap_done_code" == "200" ]] || { echo "FAIL: complete capstone returned ${cap_done_code}" >&2; return 1; }

  local b2_untick_code=""
  b2_untick_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X DELETE \
    -o "${run_dir}/branch-b2-untick.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/completions/${branch2_step_id}")" || return 1
  [[ "$b2_untick_code" == "200" ]] || { echo "FAIL: untick branch 2 returned ${b2_untick_code}" >&2; return 1; }

  local relock_prog_code=""
  relock_prog_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -o "${run_dir}/branch-prog-relock.json" -w '%{http_code}' "${API_URL}/api/v1/paths/${branch_path_id}")" || return 1
  [[ "$relock_prog_code" == "200" ]] || { echo "FAIL: GET path after untick returned ${relock_prog_code}" >&2; return 1; }

  python3 - "${run_dir}/branch-prog-relock.json" <<'PY' || return 1
import json, sys
from pathlib import Path
prog = json.loads(Path(sys.argv[1]).read_text())
cap = prog["chapters"][3]
assert cap["lockState"] == "locked", cap
assert cap["done"] == 1, cap
assert cap["steps"][0]["completedAt"] is not None, cap["steps"][0]
assert cap["steps"][0]["lockState"] == "unlocked", cap["steps"][0]
PY

  # Clean up temporary branching Path
  local del_code=""
  del_code="$(curl -sS -b "$FRESH_COOKIE_JAR" -X DELETE \
    -o "${run_dir}/branch-delete.json" \
    -w '%{http_code}' \
    "${API_URL}/api/v1/paths/${branch_path_id}")" || return 1
  [[ "$del_code" == "200" ]] || { echo "FAIL: cleanup DELETE branching path returned ${del_code}" >&2; return 1; }
}

cmd_drive() {
  local feature="${1:-}"
  case "$feature" in
    landing-page|login-page|session-redirect|home|auth-and-settings|intake-and-start|study-loop|chapter-summary|path-lifecycle|branching-paths)
      ;;
    *)
      echo "ERROR: Unknown feature '${feature}'." >&2
      usage
      ;;
  esac

  mkdir -p "$EVIDENCE_DIR"
  local ts=""
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  local run_dir="${EVIDENCE_DIR}/${ts}-${feature}"
  mkdir -p "$run_dir"

  local rc=0
  case "$feature" in
    landing-page) drive_landing_page "$run_dir" || rc=$? ;;
    login-page) drive_login_page "$run_dir" || rc=$? ;;
    session-redirect) drive_session_redirect "$run_dir" || rc=$? ;;
    home) drive_home "$run_dir" || rc=$? ;;
    auth-and-settings) drive_auth_and_settings "$run_dir" || rc=$? ;;
    intake-and-start) drive_intake_and_start "$run_dir" || rc=$? ;;
    study-loop) drive_study_loop "$run_dir" || rc=$? ;;
    chapter-summary) drive_chapter_summary "$run_dir" || rc=$? ;;
    path-lifecycle) drive_path_lifecycle "$run_dir" || rc=$? ;;
    branching-paths) drive_branching_paths "$run_dir" || rc=$? ;;
  esac

  local status="PASS"
  (( rc == 0 )) || status="FAIL"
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
    rm -f "$pid_file"
    return 0
  fi

  local pgid=""
  pgid="$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d '[:space:]' || true)"
  [[ -n "$pgid" ]] || pgid="$pid"

  if kill -0 -- "-${pgid}" 2>/dev/null; then
    kill -TERM -- "-${pgid}" 2>/dev/null || true
    local waited=0
    while (( waited < 10 )); do
      kill -0 -- "-${pgid}" 2>/dev/null || break
      sleep 1
      waited=$((waited + 1))
    done
    kill -0 -- "-${pgid}" 2>/dev/null && kill -KILL -- "-${pgid}" 2>/dev/null || true
  elif kill -0 "$pid" 2>/dev/null; then
    kill -TERM "$pid" 2>/dev/null || true
  fi

  rm -f "$pid_file"
}

cmd_cleanup() {
  stop_pid_file "api" "$API_PID_FILE"
  stop_pid_file "web" "$WEB_PID_FILE"
  if [[ -f "$PG_CONTAINER_FILE" ]]; then
    local pg_container=""
    pg_container="$(tr -d '[:space:]' < "$PG_CONTAINER_FILE")"
    if [[ -n "$pg_container" ]] && command -v docker >/dev/null 2>&1; then
      docker rm -f "$pg_container" >/dev/null 2>&1 || true
    fi
    rm -f "$PG_CONTAINER_FILE"
  fi
  rm -f "$FRESH_COOKIE_JAR" "$FOUNDER_COOKIE_JAR" "$FLOW_STATE_FILE" \
    "${STATE_DIR}/founder-sign-in.raw.json" "${STATE_DIR}/fresh-sign-up.raw.json"
  echo "Cleanup complete (evidence preserved at ${EVIDENCE_DIR})."
}

main() {
  local cmd="${1:-}"
  shift || true
  case "$cmd" in
    launch) cmd_launch "$@" ;;
    doctor) cmd_doctor "$@" ;;
    drive) cmd_drive "$@" ;;
    cleanup) cmd_cleanup "$@" ;;
    *) usage ;;
  esac
}

main "$@"
