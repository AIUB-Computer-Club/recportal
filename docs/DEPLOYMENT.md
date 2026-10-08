# Deploying to cPanel

Target: `https://recruitment.aiubcc.org`. The steps work for any subdomain.

## Server layout

```
/home/<cpanel-user>/
  recruitment.aiubcc.org/      ← document root of the subdomain  (= release/public)
    index.html, assets/, .htaccess
    api/*.php
  recruitment_private/         ← NOT web-accessible              (= release/private)
    bootstrap.php
    config.php                 ← database credentials, created on the server
```

If your document root is somewhere else (e.g. `public_html/recruitment`), edit the single path in `api/_init.php` so it points at `recruitment_private/bootstrap.php`.

## First deployment

1. **Subdomain:** in cPanel → Domains, create `recruitment.aiubcc.org`. Note its document root. Make sure SSL/TLS Status shows a valid AutoSSL certificate.
2. **Database:**
   1. In cPanel → MySQL Databases, create a database and a user, and give the user *All Privileges* on that database.
   2. In phpMyAdmin, select the database → Import → `release/schema.sql`.
3. **Build** (on your computer, repo root, Node 22+):
   ```bash
   npm install --prefix frontend
   npm run build
   ```
4. **Upload** with File Manager. Upload `release/public.zip` / `release/private.zip` and extract them, or upload the folders directly:
   - `release/public/*` goes into the subdomain document root. Show hidden files so you can see that `.htaccess` was uploaded.
   - `release/private/*` goes into `/home/<cpanel-user>/recruitment_private/`.
5. **Config:** in `recruitment_private/`, copy `config.php.example` to `config.php` and fill in the database name, user and password.
6. **Super admin:** open `https://recruitment.aiubcc.org/api/install.php`, then create your account (password at least 10 characters).
7. **Delete `api/install.php` from the server.**
8. Sign in at `https://recruitment.aiubcc.org`. In the Admin panel, add one account per viva board.

## Updating the code later

Run `npm run build` again, then re-upload `release/public/*` (skip `api/install.php`) and `release/private/bootstrap.php`. Never overwrite `config.php`.
If `schema.sql` changed, apply only the new statements in phpMyAdmin. Don't re-import the whole file over live data.

## Smoke test after every deploy

Without being signed in, these should all fail:

| URL | Expected |
|---|---|
| `/api/applicants.php` | 401 |
| `/api/evaluations.php` | 401 |
| `/api/export.php` | 401 |
| `/api/install.php` | 404 (deleted) |
| `/api/_init.php` | 403 |

Then sign in and check that the dashboard loads and that a status change appears in a second browser within about 10 seconds.

## Local development (optional)

The frontend dev server forwards `/api` to `http://localhost:8000`. To run the API locally, install PHP 8 and MySQL, create `backend/private/config.php`, copy `backend/api` and `backend/private` into the layout above, and serve it with `php -S localhost:8000`. If you don't need to touch the backend, you can test against the deployed server instead.
