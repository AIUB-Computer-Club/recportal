# AIUBCC Recruitment Dashboard

The viva-board dashboard for AIUB Computer Club recruitment. The super admin uploads the CSV of applicants selected for viva. Each board signs in, looks applicants up by student ID, and records a status and notes. Every board sees the same data, synced roughly every 10 seconds.

- **Frontend:** React + Vite + Tailwind (`frontend/`). Vite runs only on your computer; the server gets static files.
- **Backend:** plain PHP + MySQL on cPanel (`backend/`). Sessions, CSRF protection, roles, and an audit log.

## Roles

| Role | Can do |
|---|---|
| Board | See the **active** season's applicants, set status, write notes |
| Super admin | Everything above, plus create/activate seasons, upload or re-upload CSVs, export evaluations, manage accounts |

## Each recruitment season (every ~4 months)

1. Admin → **Seasons** → create e.g. `Spring 27`.
2. **Upload CSV** for that season. Check the preview (new / updated / removed / rejected rows), then confirm.
3. **Activate** it. Boards now see only this season, and the old season's data stays stored.
4. If the list changes, use **Update CSV** with the new file. Evaluations are kept by student ID. Students missing from the new file are hidden, not deleted.
5. After the vivas, use **Export** to download a CSV with every original column plus status, note, evaluator and time.

Rows without a student ID, or with a duplicated ID, are rejected and listed in the preview so you can fix the sheet.

## Repo layout

```
frontend/          React app (npm run dev / build inside here)
backend/api/       Public PHP endpoints → <docroot>/api/
backend/private/   bootstrap.php + config.php → outside the docroot
backend/schema.sql Database schema
scripts/           package.mjs: builds release/ for upload
docs/DEPLOYMENT.md How to deploy to cPanel
```

## Commands (repo root, Node 22+)

```bash
npm install --prefix frontend   # once
npm run dev                     # frontend dev server (API proxied to localhost:8000)
npm run lint
npm run build                   # → release/public, release/private, release/schema.sql
```

Applicant data must never be committed. `*.csv` is git-ignored, and so is `backend/private/config.php`.
