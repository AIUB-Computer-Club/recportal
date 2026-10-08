# AIUBCC Recruitment Dashboard

The viva-board dashboard for AIUB Computer Club recruitment. The super admin uploads the CSV of applicants selected for viva. Each board signs in, looks applicants up by student ID, and records a status and notes. Every board sees the same data, synced roughly every 10 seconds.

- **Frontend:** React + Vite + Tailwind (`frontend/`). Vite runs only on your computer; the server gets static files.
- **Backend:** plain PHP + MySQL on cPanel (`backend/`). Sessions, CSRF protection, roles, and an audit log.

## Roles

| Role | Can do |
|---|---|
| Board | See the **active** season's applicants, set status, write notes |
| PR | **Applicants** workspace: sort/filter by ID, shortlist, log phone calls; prepare emails and send tests. Sending to applicants only when a super admin ticks "Can send emails" |
| Super admin | Everything above, plus create/activate seasons, upload or re-upload CSVs, export evaluations, manage accounts |

## Each recruitment season (every ~4 months)

1. Admin → **Seasons** → create e.g. `Spring 27`.
2. **Upload CSV** for that season. Check the preview (new / updated / removed / rejected rows), then confirm.
3. **Activate** it. Boards now see only this season, and the old season's data stays stored.
4. If the list changes, use **Update CSV**. "Add or update" never removes anyone; "Replace the list" hides students missing from the file. Evaluations and emails are always kept.
5. After the vivas, use **Export** to download a CSV with every original column plus status, note, evaluator and time.
6. **Email applicants** (Admin → Emails):
   1. Write a template with `{{Slot}}`, `{{Venue}}` or any other CSV column.
   2. Click **New email** → **Prepare** and review the drafts, then **Send**. Nothing goes out before Send.
   3. If applicants are added later, upload them (the "Add or update" mode is fine for a file with only the new rows). They get a **New** badge, and each email offers "Prepare for these N".

Admin → **Activity** shows every sign-in, evaluation change, upload and email action.

Rows without a student ID, or with a duplicated ID, are rejected and listed in the preview so you can fix the sheet.

Live: **https://recportal.aiubcc.org**. Every push to `main` is tested and deployed automatically; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Repo layout

```
frontend/                   React app
backend/api/                Public PHP endpoints
backend/private/            bootstrap, CLI tools (migrate, create-admin), migrations/
tests/                      API end-to-end tests + fake fixture CSV
scripts/                    package.mjs (bundle), deploy.mjs + remote-deploy.sh (deploy)
.github/workflows/          CI / Deploy pipeline
docs/DEPLOYMENT.md          Deployment, server layout, rollback, migrations
```

## Commands (repo root, Node 22+)

```bash
npm install --prefix frontend   # once
npm run dev                     # frontend dev server (API proxied to localhost:8000)
npm run lint
npm run test:api                # API tests (needs PHP + MySQL; see docs/DEPLOYMENT.md)
npm run build                   # → release/recportal.tar.gz
npm run deploy                  # manual deploy over SSH (normally CI does this)
```

Applicant data must never be committed. `*.csv` is git-ignored, and so is `backend/private/config.php`.
