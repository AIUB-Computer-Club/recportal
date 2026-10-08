#!/usr/bin/env bash
# Runs the API end-to-end tests against a throwaway database.
# Needs PHP 8 (pdo_mysql, mbstring), a MySQL/MariaDB server, and Node.
#
#   CI:      bash tests/run-api-tests.sh
#   XAMPP:   PHP=/c/xampp/php/php.exe MYSQL=/c/xampp/mysql/bin/mysql.exe bash tests/run-api-tests.sh
#            (start MySQL in the XAMPP control panel first)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PHP="${PHP:-php}"
MYSQL="${MYSQL:-mysql}"
DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-3306}"
DB_USER="${DB_USER:-root}"
export MYSQL_PWD="${DB_PASSWORD:-}"
DB_NAME="${DB_NAME:-recportal_test}"
PORT="${PORT:-8000}"
export ADMIN_PASSWORD="${ADMIN_PASSWORD:-SuperSecret123}"

WORK="$(mktemp -d)"
SERVER_PID=""
SHORT_PID=""
cleanup() {
  [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null || true
  [ -n "$SHORT_PID" ] && kill "$SHORT_PID" 2>/dev/null || true
  "$MYSQL" -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -e "DROP DATABASE IF EXISTS \`$DB_NAME\`" || true
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "==> Fresh database $DB_NAME"
"$MYSQL" -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -e \
  "DROP DATABASE IF EXISTS \`$DB_NAME\`; CREATE DATABASE \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

echo "==> Server layout in $WORK"
mkdir -p "$WORK/public"
cp -r "$ROOT/backend/api" "$WORK/public/api"
cp -r "$ROOT/backend/private" "$WORK/private"
cat > "$WORK/private/config.php" <<EOF
<?php
define('DB_HOST', '$DB_HOST;port=$DB_PORT');
define('DB_NAME', '$DB_NAME');
define('DB_USER', '$DB_USER');
define('DB_PASSWORD', '${DB_PASSWORD:-}');
// The second test server sets TEST_SESSION_IDLE to check session expiry quickly. It gets its own
// data folder: its 2-second session cleanup must not delete the main server's sessions.
if (getenv('TEST_SESSION_IDLE')) {
    define('SESSION_IDLE_SECONDS', (int) getenv('TEST_SESSION_IDLE'));
    define('APP_DATA_DIR', __DIR__ . '/../data-short-session');
}
// Emails are written to data/mail-log/ instead of being sent, with no pacing.
define('MAIL_TRANSPORT', 'log');
define('MAIL_PER_MINUTE', 1000);
define('MAIL_MIN_GAP_SECONDS', 0);
define('MAIL_MAX_GAP_SECONDS', 0);
EOF

echo "==> Migrations (twice, to check they are idempotent)"
"$PHP" "$WORK/private/migrate.php"
"$PHP" "$WORK/private/migrate.php"

echo "==> Super admin via CLI"
printf '%s\n' "$ADMIN_PASSWORD" | "$PHP" "$WORK/private/create-admin.php" admin "Super Admin" > /dev/null

echo "==> PHP server on :$PORT"
"$PHP" -d display_errors=0 -d log_errors=1 -d error_log="$WORK/php-errors.log" -S "127.0.0.1:$PORT" -t "$WORK/public" > "$WORK/server.log" 2>&1 &
SERVER_PID=$!
SHORT_PORT=$((PORT + 1))
TEST_SESSION_IDLE=2 "$PHP" -d display_errors=0 -d log_errors=1 -d error_log="$WORK/php-errors.log" -S "127.0.0.1:$SHORT_PORT" -t "$WORK/public" > "$WORK/server-short.log" 2>&1 &
SHORT_PID=$!
for p in "$PORT" "$SHORT_PORT"; do
  for _ in $(seq 1 30); do
    curl -s -o /dev/null "http://127.0.0.1:$p/api/auth.php?action=me" && break
    sleep 0.5
  done
done

echo "==> Bounce parser tests"
status=0
"$PHP" "$ROOT/tests/bounce.test.php" || status=$?

echo "==> API tests"
PHP_BIN="$PHP" WORK_DIR="$WORK" API_BASE="http://127.0.0.1:$PORT" SHORT_SESSION_BASE="http://127.0.0.1:$SHORT_PORT" node "$ROOT/tests/api.test.mjs" || status=$?

echo "==> Cleanup command tests"
bash "$ROOT/tests/cleanup.test.sh" "$PHP" "$MYSQL" "$WORK" "$DB_HOST" "$DB_PORT" "$DB_USER" "$DB_NAME" || status=1

if [ -s "$WORK/php-errors.log" ]; then
  echo "==> PHP error log"
  cat "$WORK/php-errors.log"
  status=1
fi
exit $status
