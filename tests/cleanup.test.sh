#!/usr/bin/env bash
# Tests for private/cleanup.php. Called by run-api-tests.sh after the API tests, on the same test DB.
# Usage: cleanup.test.sh <php> <mysql> <work_dir> <db_host> <db_port> <db_user> <db_name>
set -uo pipefail
PHP="$1"; MYSQL="$2"; WORK="$3"; HOST="$4"; PORT="$5"; USER_="$6"; DB="$7"
CLEANUP="$WORK/private/cleanup.php"
failures=0

q() { "$MYSQL" -N -h "$HOST" -P "$PORT" -u "$USER_" "$DB" -e "$1"; }
check() {
  if [ "$2" = "0" ]; then echo "PASS  cleanup: $1"; else echo "FAIL  cleanup: $1 ${3:-}"; failures=$((failures + 1)); fi
}

out=$("$PHP" "$CLEANUP" 2>&1); code=$?
[ $code -ne 0 ] && echo "$out" | grep -q -- "--everything"; check "no option prints usage" $?

"$PHP" "$CLEANUP" --accounts >/dev/null 2>&1; [ $? -ne 0 ]; check "--accounts requires --keep" $?
"$PHP" "$CLEANUP" --accounts --keep=nobody >/dev/null 2>&1; [ $? -ne 0 ]; check "--keep must name a real account" $?
"$PHP" "$CLEANUP" --accounts --keep=board1 >/dev/null 2>&1; [ $? -ne 0 ]; check "must keep a super admin" $?
"$PHP" "$CLEANUP" --season="No Such Season" >/dev/null 2>&1; [ $? -ne 0 ]; check "unknown season is refused" $?

seasons_before=$(q "SELECT COUNT(*) FROM seasons")
out=$(echo "no" | "$PHP" "$CLEANUP" --season="Spring 27" 2>&1)
echo "$out" | grep -q 'Season "Spring 27"' && echo "$out" | grep -q "Cancelled"; check "shows the plan and cancels without DELETE" $?
[ "$(q "SELECT COUNT(*) FROM seasons")" = "$seasons_before" ]; check "cancel changes nothing" $?

echo "DELETE" | "$PHP" "$CLEANUP" --season="PR sheet import" >/dev/null 2>&1
[ "$(q "SELECT COUNT(*) FROM seasons WHERE name = 'PR sheet import'")" = "0" ] && [ "$(q "SELECT COUNT(*) FROM applicants a LEFT JOIN seasons s ON s.id = a.season_id WHERE s.id IS NULL")" = "0" ]
check "typing DELETE removes one season and its applicants" $?
[ "$(q "SELECT COUNT(*) FROM seasons")" = "$((seasons_before - 1))" ]; check "other seasons are kept" $?

"$PHP" "$CLEANUP" --everything --keep=admin --yes >/dev/null 2>&1
[ "$(q "SELECT GROUP_CONCAT(username) FROM users")" = "admin" ]; check "--everything keeps only the listed account" $?
[ "$(q "SELECT COUNT(*) FROM seasons")" = "0" ] && [ "$(q "SELECT COUNT(*) FROM applicants")" = "0" ] && [ "$(q "SELECT COUNT(*) FROM email_messages")" = "0" ] && [ "$(q "SELECT COUNT(*) FROM call_logs")" = "0" ]
check "--everything removes seasons, applicants, emails and calls" $?
[ "$(q "SELECT COUNT(*) FROM email_templates")" = "0" ] && [ "$(q "SELECT COUNT(*) FROM login_attempts")" = "0" ]; check "templates and failed logins cleared" $?
[ "$(q "SELECT GROUP_CONCAT(action) FROM audit_log")" = "cleanup" ]; check "activity log keeps one 'cleanup' record" $?

exit $failures
