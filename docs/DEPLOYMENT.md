# Deployment

Live at **https://recportal.aiubcc.org**. Deploys are automatic: **push to `main` → tests run → if they pass, the site updates.** A failed deploy rolls itself back.

## How it works

```
git push main ──► GitHub Actions
                   ├─ test:   lint, PHP syntax check, API tests against a real MariaDB, build bundle
                   └─ deploy: scp bundle → server runs scripts/remote-deploy.sh
                                ├─ back up current version
                                ├─ update private code (config.php never touched)
                                ├─ run new database migrations
                                ├─ swap in the new public/ folder (cPanel PHP settings kept)
                                └─ health check → roll back automatically if it fails
```

Pull requests run only the test job. You can also start a run by hand from the Actions tab ("Run workflow").

## Server layout (cPanel account `<user>`)

```
~/public_html/recportal/       (also reachable as aiubcc.org/recportal/ — everything there returns 403)
  .htaccess    no directory listing
  public/      web root of recportal.aiubcc.org — refuses any other hostname
  private/     bootstrap.php, migrate.php, create-admin.php, migrations/, config.php   (deny all)
  backups/     public.prev/ + private.prev/ from the previous deploy                   (deny all)
  data/        sessions (12 h idle limit), mail locks, mail-cron.log — kept across deploys (deny all)
```

Cron (installed by every deploy; only lines ending in `# recportal-cron` are managed):

```
* * * * *     php …/private/send-mail.php      sends queued emails, ~3 per minute
*/10 * * * *  php …/private/check-bounces.php  marks bounced emails (needs the mailbox below)
```

- Database: `<db_name>`, user `<db_user>`. The credentials exist only in `private/config.php` on the server.
- PHP 8.2 (set in cPanel → MultiPHP Manager).

## One-time setup (already done unless noted)

- [x] Subdomain `recportal.aiubcc.org` → `public_html/recportal/public`, PHP 8.2, AutoSSL
- [x] Database + user + `private/config.php`
- [x] Deploy key: a public key with the `restrict` option in `~/.ssh/authorized_keys` (comment `github-actions-recportal-deploy`)
- [x] **GitHub repo secrets.** In the repo, go to Settings → Secrets and variables → Actions → *New repository secret*:

  | Secret | Value |
  |---|---|
  | `DEPLOY_SSH_KEY` | the whole contents of your deploy private key |
  | `DEPLOY_KNOWN_HOSTS` | the known_hosts entry for the deployment server |
  | `DEPLOY_SSH_HOST` | your server host or IP (e.g. `aiubcc.org`) |
  | `DEPLOY_SSH_PORT` | your SSH port (e.g. `22` or custom port) |
  | `DEPLOY_SSH_USER` | your SSH user account |

- [ ] **Optional: an approval gate.** Settings → Environments → `production` → *Required reviewers*. With this on, every deploy waits for a click.
- [x] **First super admin.** Run this over SSH; it prompts for the password:
  ```bash
  ssh -t host php ~/public_html/recportal/private/create-admin.php <username> Your Name
  ```
  The same command resets the password of an existing account, for example if someone gets locked out. Board accounts are created in the web Admin panel.

## Email to applicants

Emails are sent from `noreply@recruitment.aiubcc.org` with PHP `mail()`, which is the same way the WordPress site's Forminator sends its confirmations. The server's mail system adds DKIM and relays through MailChannels, and SPF and DKIM for `recruitment.aiubcc.org` already pass.

- **Nothing is sent until a super admin clicks Send.** "Prepare" only creates drafts to review.
- **The pace is about 3 per minute,** with random gaps. Change it with `MAIL_PER_MINUTE` in `private/config.php`.
- **Each email is tracked:** queued, then sent, bounced or failed. Admin → Emails → *Open tracking*, or export the CSV.
- **Bounce detection** needs the mailbox `noreply@recruitment.aiubcc.org` (cPanel → Email Accounts). Put its password in `private/config.php`:
  ```php
  define('MAIL_IMAP_USER', 'noreply@recruitment.aiubcc.org');
  define('MAIL_IMAP_PASSWORD', '…');
  ```
  Bounces are then filed into `INBOX.Bounces`, and anything else (replies) into `INBOX.Other`.
- **Before each real batch,** send a test to a Gmail address and check "Show original" for SPF, DKIM and DMARC: PASS.

## Cleaning up test or old data

Over SSH (`ssh host`, then `cd ~/public_html/recportal`). The command first shows what it would remove, and only goes ahead once you type `DELETE`:

```bash
php private/cleanup.php                                  # list the options
php private/cleanup.php --season="Fall 2026-27"          # one season + its applicants, evaluations, slots, calls, emails
php private/cleanup.php --activity                       # activity log + failed logins (also signs everyone out)
php private/cleanup.php --accounts --keep=admin1,admin2   # every account except these
php private/cleanup.php --everything --keep=admin1         # all of the above + templates; only "admin1" remains
```

It always keeps at least one super admin, and it writes one "cleanup" entry to the activity log. Deleting a single season is also possible in Admin → Seasons (type the name to confirm).

## Manual deploy (fallback)

From the repo root, on a PC with the `aiubcc` SSH alias and Node 22+:

```bash
npm run deploy
```

This runs the same script the pipeline uses.

## Rolling back by hand

```bash
ssh host
cd ~/public_html/recportal
mv public public.bad && mv backups/public.prev public
```

The database is not rolled back. Migrations should only add things (new tables or columns), so older code keeps working.

## Database changes

Add a new file `backend/private/migrations/002_<what>.sql`. It runs automatically on the next deploy, and once only. **Never edit a migration that has already been deployed.** End each statement with `;` at the end of a line.

## Running the tests locally (XAMPP)

Start MySQL in the XAMPP control panel, then:

```bash
npm install --prefix frontend
PHP=/c/xampp/php/php.exe MYSQL=/c/xampp/mysql/bin/mysql.exe npm run test:api
```

The tests use `tests/fixtures/applicants.csv` (fake data) and a throwaway `recportal_test` database. **Never put real applicant data in the repo.**

## Revoking pipeline access

Remove the `github-actions-recportal-deploy` line from `~/.ssh/authorized_keys` on the server, and delete the GitHub secrets.
