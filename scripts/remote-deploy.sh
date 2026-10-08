#!/usr/bin/env bash
# Runs ON THE SERVER (piped over SSH by scripts/deploy.mjs).
# Usage: bash remote-deploy.sh <bundle.tar.gz> <app_dir> <app_url>
#
#   <app_dir>/public/   web root (swapped in one step; cPanel's PHP settings are carried over)
#   <app_dir>/private/  code + config.php (config.php is never overwritten)
#   <app_dir>/backups/  previous public/ and private/ for rollback
#   <app_dir>/data/     sessions, mail logs, locks — kept across deploys
set -euo pipefail

BUNDLE="$1"
APP_DIR="$2"
APP_URL="$3"

mkdir -p "$HOME/tmp"
STAGE="$(mktemp -d "$HOME/tmp/recportal-deploy.XXXXXX")"
trap 'rm -rf "$STAGE" "$BUNDLE"' EXIT

echo "==> Unpacking bundle"
tar -xzf "$BUNDLE" -C "$STAGE"
if [ ! -f "$STAGE/public/index.html" ] || [ ! -f "$STAGE/private/bootstrap.php" ]; then
  echo "!! Bundle is incomplete" >&2
  exit 1
fi

mkdir -p "$APP_DIR/public" "$APP_DIR/private" "$APP_DIR/backups" "$APP_DIR/data"
if [ ! -f "$APP_DIR/private/config.php" ]; then
  echo "!! Missing $APP_DIR/private/config.php — create it first (docs/DEPLOYMENT.md)" >&2
  exit 1
fi

echo "==> Backing up current version"
rm -rf "$APP_DIR/backups/public.prev" "$APP_DIR/backups/private.prev"
cp -a "$APP_DIR/private" "$APP_DIR/backups/private.prev"
rm -f "$APP_DIR/backups/private.prev/config.php"

rollback() {
  echo "!! $1 — rolling back" >&2
  if [ -d "$APP_DIR/backups/public.prev" ]; then
    rm -rf "$APP_DIR/public"
    mv "$APP_DIR/backups/public.prev" "$APP_DIR/public"
  fi
  find "$APP_DIR/private" -mindepth 1 -maxdepth 1 ! -name config.php -exec rm -rf {} +
  cp -a "$APP_DIR/backups/private.prev/." "$APP_DIR/private/"
  exit 1
}

echo "==> Updating private code"
find "$APP_DIR/private" -mindepth 1 -maxdepth 1 ! -name config.php -exec rm -rf {} +
cp -a "$STAGE/private/." "$APP_DIR/private/"
chmod 700 "$APP_DIR/private"
chmod 600 "$APP_DIR/private/config.php"
cp "$STAGE/app.htaccess" "$APP_DIR/.htaccess"
cp "$STAGE/private/.htaccess" "$APP_DIR/backups/.htaccess"
cp "$STAGE/private/.htaccess" "$APP_DIR/data/.htaccess"
chmod 700 "$APP_DIR/data"

echo "==> Running database migrations"
php "$APP_DIR/private/migrate.php" || rollback "Migration failed"

echo "==> Scheduling email jobs (cron)"
# Only lines tagged with the marker are managed here; every other cron line is left as is.
CRON_MARK="# recportal-cron"
PHP_BIN="$(command -v php)"
{
  { crontab -l 2>/dev/null || true; } | { grep -vF "$CRON_MARK" || true; }
  echo "* * * * * $PHP_BIN $APP_DIR/private/send-mail.php >> $APP_DIR/data/mail-cron.log 2>&1 $CRON_MARK"
  echo "*/10 * * * * $PHP_BIN $APP_DIR/private/check-bounces.php >> $APP_DIR/data/mail-cron.log 2>&1 $CRON_MARK"
} | crontab -

echo "==> Carrying over cPanel PHP settings"
if [ -f "$APP_DIR/public/.htaccess" ]; then
  awk '/^# (php -- )?BEGIN cPanel-generated/{keep=1} keep{print} /^# (php -- )?END cPanel-generated/{keep=0; print ""}' \
    "$APP_DIR/public/.htaccess" > "$STAGE/cpanel.htaccess"
  cat "$STAGE/cpanel.htaccess" "$STAGE/public/.htaccess" > "$STAGE/merged.htaccess"
  mv "$STAGE/merged.htaccess" "$STAGE/public/.htaccess"
fi
for f in .user.ini php.ini; do
  if [ -f "$APP_DIR/public/$f" ]; then cp -p "$APP_DIR/public/$f" "$STAGE/public/$f"; fi
done

echo "==> Switching to new version"
mv "$APP_DIR/public" "$APP_DIR/backups/public.prev"
mv "$STAGE/public" "$APP_DIR/public"

echo "==> Health check"
# -k: the check is about the app answering, not the certificate (AutoSSL may still be issuing it).
api=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 20 "$APP_URL/api/auth.php?action=me" || true)
page=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 20 "$APP_URL/" || true)
if [ "$api" != "401" ] || [ "$page" != "200" ]; then
  rollback "Health check failed (api=$api, page=$page)"
fi

echo "==> Deployed successfully (api=$api, page=$page)"
