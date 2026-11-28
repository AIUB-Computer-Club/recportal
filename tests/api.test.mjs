// End-to-end API tests. Run via tests/run-api-tests.sh (sets up DB, admin user and PHP server).
// Uses only the synthetic fixture CSV — never real applicant data.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { parseApplicantsCsv } from '../frontend/src/utils/csvParser.js';

const here = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.API_BASE || 'http://127.0.0.1:8000';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'SuperSecret123';
const SHORT_SESSION_BASE = process.env.SHORT_SESSION_BASE || '';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const csvText = readFileSync(join(here, 'fixtures', 'applicants.csv'), 'utf8');

let failures = 0;
const failedList = [];
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`);
  if (!cond) {
    failures++;
    failedList.push(`${name}${extra ? ' (' + extra + ')' : ''}`);
  }
};

class Client {
  constructor(base = BASE) { this.base = base; this.cookie = ''; this.csrf = ''; }
  async req(path, { method = 'GET', body, form, csrf = true } = {}) {
    const headers = {};
    if (this.cookie) headers.Cookie = this.cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (method !== 'GET' && csrf && this.csrf) headers['X-CSRF-Token'] = this.csrf;
    const res = await fetch(this.base + path, {
      method, headers, redirect: 'manual',
      body: form ? new URLSearchParams(form) : body !== undefined ? JSON.stringify(body) : undefined
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const m = setCookie.match(/aiubcc_recruit=([^;]+)/g);
      if (m) this.cookie = m[m.length - 1];
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  async login(username, password) {
    const r = await this.req('/api/auth.php?action=login', { method: 'POST', body: { username, password }, csrf: false });
    if (r.json?.csrfToken) this.csrf = r.json.csrfToken;
    return r;
  }
}

// --- install.php must not exist any more (admins are created over SSH) ---
const anon = new Client();
let r = await anon.req('/api/install.php');
check('install.php is gone', r.status === 404, r.status);

// --- unauthenticated access ---
for (const p of ['/api/applicants.php', '/api/evaluations.php', '/api/export.php', '/api/seasons.php', '/api/users.php', '/api/auth.php?action=me']) {
  r = await anon.req(p);
  check(`anon GET ${p} -> 401`, r.status === 401, r.status);
}
r = await anon.req('/api/evaluations.php', { method: 'POST', body: { clearAll: true } });
check('anon clearAll rejected', r.status === 401, r.status);

// --- login ---
const admin = new Client();
r = await admin.login('admin', 'wrong');
check('wrong password -> 401', r.status === 401);
r = await admin.login('admin', ADMIN_PASSWORD);
check('super admin login', r.status === 200 && r.json.user.role === 'super_admin', r.text);
r = await admin.req('/api/auth.php?action=me');
check('me returns user + csrf', r.status === 200 && r.json.csrfToken === admin.csrf);

// --- CSRF ---
r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'create', name: 'X' }, csrf: false });
check('POST without CSRF -> 403', r.status === 403, r.status);

// --- seasons ---
r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'create', name: 'Fall 26-27' } });
check('create season', r.status === 200, r.text);
const seasonId = r.json.id;
r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'create', name: 'Fall 26-27' } });
check('duplicate season name -> 409', r.status === 409);

// --- upload with real CSV ---
const applicants = await parseApplicantsCsv(csvText);
console.log(`      parsed ${applicants.length} applicants from fixture`);
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'Updated.csv', applicants, dryRun: true } });
check('dry run returns preview', r.status === 200 && r.json.dryRun && r.json.added + r.json.rejectedRows.length === applicants.length, r.text.slice(0, 300));
console.log(`      dry run: added=${r.json?.added} rejected=${JSON.stringify(r.json?.rejectedRows)}`);
r = await admin.req('/api/seasons.php');
check('dry run wrote nothing', r.json.seasons[0].applicantCount === 0);
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'Updated.csv', applicants } });
check('real upload', r.status === 200 && r.json.success, r.text.slice(0, 300));
const uploadedCount = r.json.total;

// --- no active season yet ---
const board = new Client();
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'create', username: 'board1', displayName: 'Board 1', password: 'boardpass1' } });
check('create board user', r.status === 200, r.text);
r = await board.login('board1', 'boardpass1');
check('board login', r.status === 200 && r.json.user.role === 'board');
r = await board.req('/api/applicants.php');
check('board cannot fetch full applicant list -> 403', r.status === 403);

r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'activate', id: seasonId } });
check('activate season', r.status === 200);
r = await admin.req('/api/applicants.php');
check(`admin sees ${uploadedCount} applicants`, r.json.applicants.length === uploadedCount, r.json.applicants.length);
check('applicant data intact (name, image, no _raw)', r.json.applicants[0].fullName === applicants[0].fullName && r.json.applicants[0].imageUrl === applicants[0].imageUrl && !('_raw' in r.json.applicants[0]));
check('order preserved', r.json.applicants.map((a) => a.id).join() === applicants.filter((a) => a.id).map((a) => a.id).filter((id, i, arr) => arr.indexOf(id) === i).join());

// --- board permissions ---
for (const [name, call] of [
  ['board full applicants -> 403', () => board.req('/api/applicants.php')],
  ['board full evaluations -> 403', () => board.req('/api/evaluations.php')],
  ['board upload -> 403', () => board.req('/api/applicants.php', { method: 'POST', body: { seasonId, applicants } })],
  ['board export -> 403', () => board.req(`/api/export.php?season=${seasonId}`)],
  ['board seasons -> 403', () => board.req('/api/seasons.php')],
  ['board users -> 403', () => board.req('/api/users.php')]
]) {
  r = await call();
  check(name, r.status === 403, r.status);
}

// --- board search and evaluations ---
const a0 = applicants[0].id, a1 = applicants[1].id, last = applicants[applicants.length - 1].id;

// Before shortlisting, search returns empty and evaluate is rejected:
r = await board.req('/api/applicants.php?q=Rahim');
check('board search non-shortlisted -> empty', r.status === 200 && r.json.applicants.length === 0);
r = await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, status: 'selected' } });
check('board cannot evaluate non-shortlisted applicant -> 403', r.status === 403);

// Shortlist a0, a1, last:
await admin.req('/api/pr.php', { method: 'POST', body: { action: 'shortlist', studentIds: [a0, a1, last], shortlisted: true } });

// Now board search works and contact details are masked:
r = await board.req('/api/applicants.php?q=Rahim');
check('board search returns shortlisted applicant', r.status === 200 && r.json.applicants.some((a) => a.id === a0));
const searchA0 = r.json.applicants.find((a) => a.id === a0);
check('board search masks email and phone', searchA0 && !('email' in searchA0) && !('phone' in searchA0) && !('contactNumber' in searchA0));

// Board evaluates a0:
r = await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, status: 'selected' } });
check('board sets status', r.status === 200 && r.json.evaluation.status === 'selected' && r.json.evaluation.updatedBy === 'Board 1', r.text);
r = await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, note: 'Good communicator — বাংলা ✓' } });
check('note saved, status kept', r.json.evaluation.status === 'selected' && r.json.evaluation.note === 'Good communicator — বাংলা ✓');
r = await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, status: 'hacked' } });
check('invalid status -> 422', r.status === 422);
r = await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, note: 'x'.repeat(5001) } });
check('note too long -> 422', r.status === 422);
r = await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: '99-99999-9', status: 'selected' } });
check('unknown applicant -> 404', r.status === 404);
r = await board.req('/api/evaluations.php', { method: 'POST', body: { clearAll: true } });
check('clearAll no longer works', r.status === 422);

// Evaluation locking across boards:
const board2 = new Client();
await admin.req('/api/users.php', { method: 'POST', body: { action: 'create', username: 'board2', displayName: 'Board 2', password: 'boardpass2' } });
await board2.login('board2', 'boardpass2');
r = await board2.req(`/api/evaluations.php?studentId=${a0}`);
check('board2 sees evaluation locked with no notes', r.json.locked === true && r.json.evaluation === null);
r = await board2.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, status: 'rejected' } });
check('board2 cannot evaluate claimed applicant -> 403', r.status === 403);

// Super admin sees who evaluated:
r = await admin.req('/api/evaluations.php');
check('admin sees board evaluations with board name', r.json.evaluations[a0]?.status === 'selected' && r.json.evaluations[a0]?.evaluatedByName === 'Board 1');

// Super admin can release claim:
r = await admin.req('/api/evaluations.php', { method: 'POST', body: { action: 'release', studentId: a0 } });
check('super admin can release claim', r.status === 200);
r = await board2.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, status: 'selected', note: 'Re-evaluated by Board 2' } });
check('board2 can claim after release', r.status === 200 && r.json.evaluation.status === 'selected');

// Restore original evaluation on a0 so downstream tests (export and restore) see Board 1 and the original note:
await admin.req('/api/evaluations.php', { method: 'POST', body: { action: 'release', studentId: a0 } });
await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, status: 'selected', note: 'Good communicator — বাংলা ✓' } });

// Board 1 evaluates last:
await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: last, status: 'rejected', note: 'will be removed' } });
r = await admin.req('/api/evaluations.php');
check('admin sees board evaluations', r.json.evaluations[a0]?.status === 'selected');

// Reset temporary shortlist so re-upload, season isolation, and add-mode tests see the full unfiltered list:
await admin.req('/api/pr.php', { method: 'POST', body: { action: 'shortlist', studentIds: [a0, a1, last], shortlisted: false } });

// --- re-upload: modify one, remove last ---
const modified = applicants.slice(0, -1).map((a) => (a.id === a1 ? { ...a, department: 'CHANGED' } : a));
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'v2.csv', applicants: modified, mode: 'replace', dryRun: true } });
check('re-upload preview: 1 removed, 0 added', r.json.removed === 1 && r.json.added === 0, JSON.stringify(r.json).slice(0, 200));
await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'v2.csv', applicants: modified, mode: 'replace' } });
r = await admin.req('/api/applicants.php');
check('removed applicant hidden', r.json.applicants.length === uploadedCount - 1 && !r.json.applicants.some((a) => a.id === last));
check('modified data updated', r.json.applicants.find((a) => a.id === a1).department === 'CHANGED');
r = await admin.req('/api/evaluations.php');
check('evaluations kept after re-upload', r.json.evaluations[a0].status === 'selected');
r = await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: last, status: 'selected' } });
check('cannot evaluate removed applicant', r.status === 404);
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'v3.csv', applicants } });
check('re-adding restores applicant', r.json.restored === 1);
r = await admin.req('/api/evaluations.php');
check('restored applicant keeps old evaluation', r.json.evaluations[last]?.note === 'will be removed');

// --- rejected rows ---
const bad = [...applicants.slice(0, 3), { ...applicants[0] }, { ...applicants[1], id: '' }];
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'bad.csv', applicants: bad, dryRun: true } });
check('duplicate + missing ID rejected', r.json.rejectedRows.length === 2 && r.json.rejectedRows.some((x) => x.reason.startsWith('Duplicate')) && r.json.rejectedRows.some((x) => x.reason.startsWith('Missing')), JSON.stringify(r.json.rejectedRows));

// --- export ---
r = await admin.req(`/api/export.php?season=${seasonId}`);
check('export is CSV attachment', r.status === 200 && /text\/csv/.test(r.headers.get('content-type')) && /attachment; filename="evaluations-Fall-26-27-/.test(r.headers.get('content-disposition')), r.headers.get('content-disposition'));
check('export contains BOM-less text after fetch decoding', r.text.charCodeAt(0) !== 0xfeff); // fetch strips it
const rawExport = new Uint8Array(await (await fetch(`${BASE}/api/export.php?season=${seasonId}`, { headers: { Cookie: admin.cookie } })).arrayBuffer());
check('export starts with UTF-8 BOM', rawExport[0] === 0xef && rawExport[1] === 0xbb && rawExport[2] === 0xbf);
check('formula in applicant answer is neutralised', r.text.includes(`"'=HYPERLINK`) && !/(^|,)"?=HYPERLINK/m.test(r.text));
check('Bengali text survives export', r.text.includes('সাকিব'));
const firstLine = r.text.slice(1).split(/\r?\n/)[0];
check('export has original headers + evaluation columns', firstLine.includes('Submission ID') && firstLine.endsWith('Status,Note,"Evaluated By","Evaluated At","Removed From Latest Upload"'), firstLine.slice(-120));
check('export contains note and evaluator', r.text.includes('Good communicator — বাংলা ✓') && r.text.includes('Board 1'));

// --- second season isolation ---
r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'create', name: 'Spring 27' } });
const season2 = r.json.id;
await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'activate', id: season2 } });
r = await board.req('/api/applicants.php');
check('board still blocked from full applicant list in new season', r.status === 403);
r = await board.req('/api/applicants.php?q=Rahim');
check('new active season search is empty for board', r.json.season.name === 'Spring 27' && r.json.applicants.length === 0);
r = await board.req(`/api/applicants.php?q=Rahim&season=${seasonId}`);
check('board cannot read old season via ?season=', r.json.season.id === season2 && r.json.applicants.length === 0);
r = await board.req('/api/evaluations.php?mine=1');
check('old evaluations not visible in new season', Object.keys(r.json.evaluations).length === 0);
r = await admin.req(`/api/applicants.php?season=${seasonId}`);
check('super admin can still read old season', r.json.applicants.length === uploadedCount);
await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'activate', id: seasonId } });
r = await admin.req('/api/seasons.php');
check('exactly one active season', r.json.seasons.filter((s) => s.isActive).length === 1);
check('season counts', r.json.seasons.find((s) => s.id === seasonId).evaluatedCount === 2, JSON.stringify(r.json.seasons));

// --- account management ---
const b1 = (await admin.req('/api/users.php')).json.users.find((u) => u.username === 'board1');
await admin.req('/api/users.php', { method: 'POST', body: { action: 'set_active', id: b1.id, active: false } });
r = await board.req('/api/applicants.php');
check('disabled user loses access immediately', r.status === 401);
await admin.req('/api/users.php', { method: 'POST', body: { action: 'set_active', id: b1.id, active: true } });
await admin.req('/api/users.php', { method: 'POST', body: { action: 'reset_password', id: b1.id, password: 'newpass123' } });
r = await new Client().login('board1', 'boardpass1');
check('old password rejected after reset', r.status === 401);
r = await board.login('board1', 'newpass123');
check('new password works', r.status === 200);
const self = (await admin.req('/api/auth.php?action=me')).json.user;
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'set_active', id: self.id, active: false } });
check('cannot disable yourself', r.status === 422);

// --- account editing ---
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'update', id: b1.id, displayName: 'Board One' } });
check('rename account', r.status === 200, r.text);
r = await admin.req('/api/users.php');
check('new display name listed', r.json.users.find((u) => u.id === b1.id).displayName === 'Board One');
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'update', id: b1.id, displayName: '  ' } });
check('empty display name rejected', r.status === 422);
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'update', id: b1.id, role: 'owner' } });
check('invalid role rejected', r.status === 422);
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'update', id: b1.id, role: 'super_admin' } });
check('promote board to super admin', r.status === 200);
await admin.req('/api/users.php', { method: 'POST', body: { action: 'update', id: b1.id, role: 'board' } });
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'update', id: self.id, role: 'board' } });
check('cannot demote yourself', r.status === 422);
r = await board.req('/api/users.php', { method: 'POST', body: { action: 'update', id: b1.id, displayName: 'Hacked' } });
check('board cannot edit accounts', r.status === 403);

// --- account deletion and integrity guard ---
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'delete', id: b1.id } });
check('cannot delete account with evaluations -> 409', r.status === 409);
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'delete', id: self.id } });
check('cannot delete yourself -> 422', r.status === 422);

r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'create', username: 'temp_board', displayName: 'Temp', password: 'temppass123' } });
const tempUser = (await admin.req('/api/users.php')).json.users.find((u) => u.username === 'temp_board');
check('unused user canDelete is true', tempUser.canDelete === true);
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'delete', id: tempUser.id } });
check('delete unused user -> 200', r.status === 200);
r = await admin.req('/api/users.php');
check('deleted user no longer listed', !r.json.users.some((u) => u.username === 'temp_board'));

// --- season deletion ---
r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'create', name: 'Delete Me' } });
const doomed = r.json.id;
await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId: doomed, fileName: 'x.csv', applicants: applicants.slice(0, 2) } });
r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'delete', id: doomed, confirmName: 'delete me' } });
check('delete needs exact name', r.status === 422);
r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'delete', id: seasonId, confirmName: 'Fall 26-27' } });
check('cannot delete active season', r.status === 409);
r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'delete', id: doomed, confirmName: 'Delete Me' } });
check('delete inactive season', r.status === 200, r.text);
r = await admin.req(`/api/applicants.php?season=${doomed}`);
check('deleted season is gone', r.status === 404);
r = await admin.req('/api/seasons.php');
check('active season untouched', r.json.seasons.some((s) => s.id === seasonId && s.isActive && s.applicantCount === uploadedCount));
r = await board.req('/api/seasons.php', { method: 'POST', body: { action: 'delete', id: season2, confirmName: 'Spring 27' } });
check('board cannot delete seasons', r.status === 403);

// --- activity log ---
r = await admin.req('/api/audit.php');
check('audit lists newest first', r.status === 200 && r.json.entries[0].id > r.json.entries[r.json.entries.length - 1].id);
check('audit records season delete and rename', r.json.entries.some((e) => e.action === 'season_delete' && e.oldValue === 'Delete Me') && r.json.entries.some((e) => e.action === 'user_update' && e.newValue.includes('Board One')));
check('audit offers action filter list', r.json.actions.includes('status'));
r = await admin.req('/api/audit.php?action=status');
check('audit filter by action', r.json.entries.length > 0 && r.json.entries.every((e) => e.action === 'status'));
r = await admin.req(`/api/audit.php?student=${a0}`);
check('audit filter by student', r.json.entries.length > 0 && r.json.entries.every((e) => e.studentId === a0));
const newest = (await admin.req('/api/audit.php')).json.entries[0].id;
r = await admin.req(`/api/audit.php?before=${newest}`);
check('audit paging with before', r.json.entries.every((e) => e.id < newest));
r = await board.req('/api/audit.php');
check('board cannot read audit', r.status === 403);
r = await anon.req('/api/audit.php');
check('anon cannot read audit', r.status === 401);

// --- session idle timeout (second server with a 2-second limit) ---
if (SHORT_SESSION_BASE) {
  const shortLived = new Client(SHORT_SESSION_BASE);
  await shortLived.login('admin', ADMIN_PASSWORD);
  await sleep(1200);
  r = await shortLived.req('/api/auth.php?action=me');
  const firstOk = r.status === 200;
  await sleep(1200);
  r = await shortLived.req('/api/auth.php?action=me');
  check('activity keeps the session alive', firstOk && r.status === 200, r.status);
  await sleep(3200);
  r = await shortLived.req('/api/applicants.php');
  check('idle session expires with a clear message', r.status === 401 && r.json?.reason === 'expired', r.text);
  r = await shortLived.req('/api/applicants.php');
  check('expired session stays signed out', r.status === 401);
} else {
  console.log('SKIP  session expiry (SHORT_SESSION_BASE not set)');
}

// --- upload modes and "new" applicants ---
const newcomer = { ...applicants[2], id: '24-59999-9', rawId: '24-59999-9', fullName: 'Late Comer', firstName: 'Late', email: 'late.comer@example.com', _raw: { ...applicants[2]._raw, ID: '24-59999-9', 'First Name (AIUB Format)': 'Late', 'Last Name (AIUB Format)': 'Comer', 'Email Address': 'late.comer@example.com', Slot: '11 Oct, 9:00 AM' } };
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'late.csv', applicants: [newcomer], dryRun: true } });
check('add mode is the default and removes nobody', r.json.mode === 'add' && r.json.added === 1 && r.json.removed === 0, JSON.stringify(r.json));
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'late.csv', applicants: [newcomer] } });
r = await admin.req('/api/applicants.php');
check('everyone kept after adding one', r.json.applicants.length === uploadedCount + 1);
check('only the late applicant is marked new', r.json.applicants.filter((a) => a.isNew).map((a) => a.id).join() === '24-59999-9');
check('late applicant goes to the end', r.json.applicants[r.json.applicants.length - 1].id === '24-59999-9');

// --- email: templates ---
const PHP_BIN = process.env.PHP_BIN;
const WORK_DIR = process.env.WORK_DIR;
const runWorker = () => execFileSync(PHP_BIN, [`${WORK_DIR}/private/send-mail.php`], { encoding: 'utf8' });
const mailLogDir = `${WORK_DIR}/data/mail-log`;
const loggedMails = () => (existsSync(mailLogDir) ? readdirSync(mailLogDir).filter((f) => f.endsWith('.eml')) : []);
const readMail = (id) => readFileSync(`${mailLogDir}/${id}.eml`, 'utf8');

// Selected applicants: a0 already; add a1, the late comer, and the one with a broken email.
const brokenMail = applicants.find((a) => a.email === 'not-an-email').id;
await admin.req('/api/pr.php', { method: 'POST', body: { action: 'shortlist', studentIds: [a1, '24-59999-9', brokenMail], shortlisted: true } });
for (const id of [a1, '24-59999-9', brokenMail]) {
  await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: id, status: 'selected' } });
}
const selectedCount = 4;

const slotBody = 'Hi {{First Name}},\n\nYour viva is on {{Slot}} in {{ venue }}.\nPlease bring your student ID ({{Student ID}}).\n\nAIUB Computer Club';
r = await admin.req('/api/email-templates.php', { method: 'POST', body: { action: 'create', name: 'Viva slot', subject: 'Your viva slot, {{First Name}}', body: slotBody } });
check('create template', r.status === 200, r.text);
const templateId = r.json.id;
r = await admin.req('/api/email-templates.php', { method: 'POST', body: { action: 'create', name: '', subject: 'x', body: 'y' } });
check('template needs a name', r.status === 422);
r = await admin.req('/api/email-templates.php', { method: 'POST', body: { action: 'create', name: 'Broken', subject: 'Hi', body: 'Your room: {{Room Number}}' } });
const brokenTemplateId = r.json.id;
r = await admin.req('/api/email-templates.php');
check('templates listed', r.json.templates.length === 2);
r = await board.req('/api/email-templates.php');
check('board cannot see templates', r.status === 403);
r = await board.req('/api/email-campaigns.php');
check('board cannot see emails', r.status === 403);

// --- email: placeholders and preview ---
r = await admin.req('/api/email-campaigns.php?view=placeholders');
const labels = r.json.placeholders.map((p) => p.label);
check('placeholders include CSV columns and built-ins', labels.includes('Slot') && labels.includes('Venue') && labels.includes('First Name') && labels.includes('Season'));
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'preview', subject: 'Hi {{First Name}}', body: slotBody + ' {{Room Number}}', studentId: a0 } });
check('preview renders one applicant', r.json.studentId === a0 && r.json.body.includes(applicants[0]._raw.Slot) && r.json.body.includes('Room D0201'), r.text.slice(0, 300));
check('preview flags unknown placeholders', r.json.unknown.includes('Room Number'), JSON.stringify(r.json.unknown));

// --- email: prepare creates drafts only ---
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', name: 'Room', templateId: brokenTemplateId, statuses: ['selected'] } });
check('unknown placeholder blocks preparing', r.status === 422 && r.json.unknownPlaceholders.includes('Room Number'), r.text);
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', name: 'Viva slot', templateId, statuses: ['selected'] } });
check('prepare drafts selected applicants with valid emails', r.status === 200 && r.json.drafts.length === selectedCount - 1, r.text.slice(0, 300));
check('invalid email is skipped with a reason', r.json.skipped.length === 1 && r.json.skipped[0].studentId === brokenMail && r.json.skipped[0].reason === 'Invalid email address', JSON.stringify(r.json.skipped));
check('preview of first draft is rendered', r.json.preview && !r.json.preview.body.includes('{{'));
const campaignId = r.json.campaignId;
const draftCount = r.json.drafts.length;
runWorker();
check('worker sends nothing before Send is clicked', loggedMails().length === 0);
r = await admin.req(`/api/email-campaigns.php?view=detail&id=${campaignId}`);
check('drafts stay drafts', r.json.messages.every((m) => m.status === 'draft') && r.json.campaign.status === 'draft');
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', name: 'Viva slot', templateId, statuses: ['selected'] } });
check('duplicate email name refused', r.status === 409);

// --- email: send ---
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'send', campaignId, count: draftCount + 1 } });
check('send refuses a count that does not match the review', r.status === 409);
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'send', campaignId, count: draftCount } });
check('send queues the reviewed drafts', r.status === 200 && r.json.queued === draftCount, r.text);
runWorker();
r = await admin.req(`/api/email-campaigns.php?view=detail&id=${campaignId}`);
check('worker sends every queued email', r.json.messages.length === draftCount && r.json.messages.every((m) => m.status === 'sent' && m.sentAt), JSON.stringify(r.json.messages.map((m) => m.status)));
check('campaign goes idle when done', r.json.campaign.status === 'idle');
const firstMsg = r.json.messages.find((m) => m.studentId === a0);
const eml = readMail(firstMsg.id);
check('email has VERP envelope sender', eml.includes(`X-Envelope-From: noreply+m${firstMsg.id}@recruitment.aiubcc.org`));
check('email is from the Forminator address', /From: "AIUB Computer Club" <noreply@recruitment\.aiubcc\.org>/.test(eml));
check('email has text and html parts', eml.includes('Content-Type: text/plain; charset=UTF-8') && eml.includes('Content-Type: text/html; charset=UTF-8'));
check('slot and venue are filled in', eml.includes(applicants[0]._raw.Slot) && eml.includes('Room D0201') && !eml.includes('{{'));
check('tracking header present', eml.includes(`X-RecPortal-Message: ${firstMsg.id}`));

// --- email: nobody gets it twice; late additions are offered ---
r = await admin.req('/api/email-campaigns.php');
let listed = r.json.campaigns.find((c) => c.id === campaignId);
check('no one pending after sending (except skipped)', listed.pending === 1 && listed.counts.sent === draftCount, JSON.stringify(listed));
const late2 = { ...newcomer, id: '24-58888-8', rawId: '24-58888-8', fullName: 'Second Late', firstName: 'Second', email: 'second.late@example.com', _raw: { ...newcomer._raw, ID: '24-58888-8', 'First Name (AIUB Format)': 'Second', 'Email Address': 'second.late@example.com' } };
await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'late2.csv', applicants: [late2] } });
await admin.req('/api/pr.php', { method: 'POST', body: { action: 'shortlist', studentIds: ['24-58888-8'], shortlisted: true } });
await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: '24-58888-8', status: 'selected' } });
// Reset temporary shortlist before the PR workspace section tests shortlisting from scratch:
await admin.req('/api/pr.php', { method: 'POST', body: { action: 'shortlist', studentIds: [a1, '24-59999-9', brokenMail, '24-58888-8'], shortlisted: false } });
r = await admin.req('/api/email-campaigns.php');
listed = r.json.campaigns.find((c) => c.id === campaignId);
check('late applicant shows as pending and new', listed.pending === 2 && listed.pendingNew === 1, JSON.stringify(listed));
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', campaignId } });
check('preparing again drafts only the late applicant', r.json.drafts.length === 1 && r.json.drafts[0].studentId === '24-58888-8' && r.json.drafts[0].isNew, JSON.stringify(r.json.drafts));
const before = loggedMails().length;
await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'send', campaignId, count: 1 } });
runWorker();
check('only one more email sent', loggedMails().length === before + 1);
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', campaignId } });
check('nothing left to prepare', r.json.drafts.length === 0);
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'send', campaignId, count: 0 } });
check('send with nothing prepared is refused', r.status === 422);

// --- email: pause, cancel, discard, delete ---
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', name: 'Reminder', templateId, statuses: [] } });
const reminderId = r.json.campaignId;
const reminderDrafts = r.json.drafts.length;
check('empty status filter means everyone with a valid email', reminderDrafts === uploadedCount + 2 - 1, `${reminderDrafts}`);
await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'send', campaignId: reminderId, count: reminderDrafts } });
await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'pause', campaignId: reminderId } });
const beforePause = loggedMails().length;
runWorker();
check('paused campaign sends nothing', loggedMails().length === beforePause);
await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'cancel', campaignId: reminderId } });
r = await admin.req(`/api/email-campaigns.php?view=detail&id=${reminderId}`);
check('cancel stops all queued emails', r.json.messages.every((m) => m.status === 'cancelled') && r.json.campaign.status === 'idle');
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', campaignId: reminderId } });
check('cancelled applicants can be prepared again', r.json.drafts.length === reminderDrafts);
await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'discard_drafts', campaignId: reminderId } });
r = await admin.req(`/api/email-campaigns.php?view=detail&id=${reminderId}`);
check('discard removes drafts', r.json.campaign.counts.draft === 0);
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'delete', campaignId: reminderId } });
check('unsent campaign can be deleted', r.status === 200);
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'delete', campaignId } });
check('sent campaign is kept for the record', r.status === 409);

// --- email: test sends, tracking views, export ---
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'test', subject: 'Slot for {{First Name}}', body: slotBody, to: 'me@example.com', studentId: a1 } });
check('test email sent', r.status === 200, r.text);
check('test email marked as test', readMail(r.json.id).includes('Subject: [TEST] Slot for'));
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'test', subject: 'x', body: 'y', to: 'nope' } });
check('test needs a valid address', r.status === 422);
r = await admin.req('/api/email-campaigns.php');
check('recent tests listed', r.json.recentTests.length === 1 && r.json.recentTests[0].email === 'me@example.com');
r = await admin.req('/api/email-campaigns.php?view=applicants');
const a0Row = r.json.applicants.find((a) => a.studentId === a0);
check('applicant view shows what each person received', a0Row.emails[campaignId]?.status === 'sent' && r.json.campaigns.some((c) => c.name === 'Viva slot'));
check('applicant view marks new applicants', r.json.applicants.find((a) => a.studentId === '24-58888-8').isNew === true);
r = await admin.req(`/api/export.php?type=emails&campaign=${campaignId}`);
check('tracking CSV export', r.status === 200 && r.text.includes('"Student ID",Name,Email,Status') && r.text.split('\n').filter((l) => l.includes(',sent,')).length === draftCount + 1, r.text.slice(0, 300));
r = await board.req(`/api/export.php?type=emails&campaign=${campaignId}`);
check('board cannot export email tracking', r.status === 403);

// --- PR role: accounts and permissions ---
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'create', username: 'pr1', displayName: 'PR One', password: 'prpass123', role: 'pr' } });
check('create PR account', r.status === 200, r.text);
const pr = new Client();
r = await pr.login('pr1', 'prpass123');
check('PR login, cannot send by default', r.status === 200 && r.json.user.role === 'pr' && r.json.user.canSendEmail === false, r.text);
r = await pr.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, status: 'rejected' } });
check('PR cannot change evaluations', r.status === 403);
r = await pr.req('/api/evaluations.php');
check('PR cannot read evaluations', r.status === 403);
for (const [name, call] of [
  ['PR cannot upload', () => pr.req('/api/applicants.php', { method: 'POST', body: { seasonId, applicants } })],
  ['PR cannot manage seasons', () => pr.req('/api/seasons.php')],
  ['PR cannot manage accounts', () => pr.req('/api/users.php')],
  ['PR cannot export evaluations', () => pr.req(`/api/export.php?season=${seasonId}`)],
  ['PR cannot read activity log', () => pr.req('/api/audit.php')]
]) {
  r = await call();
  check(name, r.status === 403, r.status);
}
r = await board.req('/api/pr.php');
check('board cannot open PR workspace', r.status === 403);

// --- PR workspace: applicants, shortlist, calls ---
r = await pr.req('/api/pr.php');
const prList = r.json.applicants;
check('PR sees all applicants with contact details', r.status === 200 && prList.length === uploadedCount + 2 && prList.every((a) => 'phone' in a && 'shortlisted' in a), r.text.slice(0, 200));
check('PR list sorted by student ID', prList.map((a) => a.studentId).join() === [...prList.map((a) => a.studentId)].sort().join());
check('PR list shows email status', prList.find((a) => a.studentId === a0).emails[campaignId] === 'sent');
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'shortlist', studentIds: [a0, a1], shortlisted: true } });
check('PR shortlists in bulk', r.status === 200 && r.json.count === 2);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'shortlist', studentIds: ['99-99999-9'], shortlisted: true } });
check('shortlist rejects unknown IDs', r.status === 404);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'shortlist', studentIds: [a0], shortlisted: true }, csrf: false });
check('PR actions need CSRF', r.status === 403);
// One current call status per applicant; a comment that saves on its own.
const callOf = async (id) => (await pr.req('/api/pr.php')).json.applicants.find((a) => a.studentId === id);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: a0, status: 'no_answer' } });
check('set a call status', r.status === 200 && r.json.call.status === 'no_answer' && r.json.call.by === 'PR One', r.text);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: a0, status: 'no_answer' } });
check('same status again changes nothing', r.status === 200 && r.json.changed === 0);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: a0, status: 'other' } });
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: a0, status: 'switched_off' } });
let callA0 = await callOf(a0);
check('only the last tapped status is current', callA0.callStatus === 'switched_off' && callA0.callChanges === 3, JSON.stringify(callA0));
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: a0, note: 'Asked to call after 5 pm' } });
callA0 = await callOf(a0);
check('comment saves on its own, status kept', callA0.callNote === 'Asked to call after 5 pm' && callA0.callStatus === 'switched_off' && callA0.callChanges === 3);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: a0, status: null } });
callA0 = await callOf(a0);
check('status can be cleared, comment kept', callA0.callStatus === null && callA0.callNote === 'Asked to call after 5 pm' && callA0.lastCall === null);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: a0, status: 'confirmed', note: 'Will come at 10:20' } });
callA0 = await callOf(a0);
check('status and comment together', callA0.callStatus === 'confirmed' && callA0.callNote === 'Will come at 10:20');
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: a0, status: 'maybe' } });
check('unknown call status rejected', r.status === 422);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: a0 } });
check('nothing to save is rejected', r.status === 422);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentIds: [a1, '24-59999-9'], note: 'x' } });
check('comments are one applicant at a time', r.status === 422);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentIds: [a1, '24-59999-9'], status: 'switched_off' } });
check('set call status in bulk', r.status === 200 && r.json.count === 2 && r.json.changed === 2);
r = await board.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: a0, status: 'declined' } });
check('board cannot change call status', r.status === 403);
r = await pr.req(`/api/pr.php?view=calls&studentId=${a0}`);
check('history keeps every status change, newest first', r.json.calls.length === 4 && r.json.calls[0].outcome === 'confirmed' && r.json.calls[0].note === 'Will come at 10:20', JSON.stringify(r.json.calls));
r = await admin.req('/api/audit.php?action=call_status');
check('status changes appear in activity log', r.json.entries.length === 6 && r.json.entries.some((e) => e.userName === 'PR One'), r.json.entries.length);
r = await admin.req('/api/audit.php?action=call_note');
check('comment edits appear in activity log', r.json.entries.length === 2);

// Pages loaded before the update still send the older log_call; it must keep working.
const legacyId = prList.map((a) => a.studentId).find((id) => ![a0, a1, '24-59999-9', '24-58888-8'].includes(id));
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'log_call', studentId: legacyId, outcome: 'call_back', note: 'old page' } });
const legacy = await callOf(legacyId);
check('old log_call still saves status and note', r.status === 200 && legacy.callStatus === 'call_back' && legacy.callNote === 'old page' && legacy.lastCall.outcome === 'call_back' && legacy.callCount === 1, JSON.stringify(legacy));
await pr.req('/api/pr.php', { method: 'POST', body: { action: 'set_call', studentId: legacyId, status: null, note: '' } });

// --- PR and email: prepare and test freely, Send only when allowed ---
r = await pr.req('/api/email-templates.php');
check('PR can use templates', r.status === 200 && r.json.templates.length >= 1);
r = await pr.req('/api/email-campaigns.php');
check('PR sees emails, without send permission', r.status === 200 && r.json.canSend === false);
r = await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', name: 'PR reminder', templateId, statuses: ['selected'] } });
check('PR can prepare drafts', r.status === 200 && r.json.drafts.length > 0, r.text.slice(0, 200));
const prCampaign = r.json.campaignId;
const prDrafts = r.json.drafts.length;
r = await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'test', subject: 'Hi {{First Name}}', body: slotBody, to: 'pr@example.com' } });
check('PR can send a test to themselves', r.status === 200, r.text);
r = await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'send', campaignId: prCampaign, count: prDrafts } });
check('PR cannot Send without permission', r.status === 403);
const prUser = (await admin.req('/api/users.php')).json.users.find((u) => u.username === 'pr1');
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'update', id: prUser.id, canSendEmail: true } });
check('super admin allows PR to send', r.status === 200);
r = await pr.req('/api/email-campaigns.php');
check('permission takes effect without signing in again', r.json.canSend === true);
r = await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'send', campaignId: prCampaign, count: prDrafts } });
check('PR with permission can Send', r.status === 200 && r.json.queued === prDrafts, r.text);
await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'cancel', campaignId: prCampaign } });
r = await admin.req('/api/users.php', { method: 'POST', body: { action: 'update', id: prUser.id, canSendEmail: false } });
r = await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'pause', campaignId: prCampaign } });
check('permission removed again', r.status === 403);
r = await pr.req(`/api/export.php?type=emails&campaign=${campaignId}`);
check('PR can download email tracking', r.status === 200);

// --- slots: create, edit, distribute, move ---
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'generate_slots', count: 3, firstStart: '2026-10-10 10:00', minutesPerSlot: 60, gapMinutes: 0, venue: 'D0201' } });
check('generate 3 slots', r.status === 200 && r.json.created === 3, r.text);
r = await pr.req('/api/pr.php');
let slots = r.json.slots;
check('slots are back to back', slots.length === 3 && slots[0].label === 'Slot 1' && slots[1].startsAt === '2026-10-10 11:00:00' && slots[2].endsAt === '2026-10-10 13:00:00', JSON.stringify(slots));
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'save_slot', id: slots[2].id, label: 'Slot 3 (late)', startsAt: '2026-10-10 12:00', endsAt: '2026-10-10 11:00', venue: 'D0202' } });
check('slot must end after it starts', r.status === 422);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'save_slot', id: slots[2].id, label: 'Slot 3', startsAt: '2026-10-10 12:00', endsAt: '2026-10-10 13:00', venue: 'D0202' } });
check('edit a slot', r.status === 200);

const everyone = (await pr.req('/api/pr.php')).json.applicants.map((a) => a.studentId);
const seven = everyone.slice(0, 7);
const sevenShuffled = [...seven].reverse();
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'distribute', studentIds: sevenShuffled, slotIds: slots.map((s) => s.id), mode: 'equal', dryRun: true } });
check('equal split 7 into 3 is 3/2/2', r.json.plan.map((p) => p.studentIds.length).join() === '3,2,2', JSON.stringify(r.json.plan));
check('split follows student ID order', r.json.plan.flatMap((p) => p.studentIds).join() === [...seven].sort().join());
r = await pr.req('/api/pr.php');
check('dry run assigns nobody', r.json.applicants.every((a) => a.slotId === null));
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'distribute', studentIds: seven, slotIds: slots.map((s) => s.id), mode: 'equal' } });
r = await pr.req('/api/pr.php');
const slotOfA = (id) => r.json.applicants.find((a) => a.studentId === id).slotId;
check('distribute applied', slotOfA([...seven].sort()[0]) === slots[0].id && slotOfA([...seven].sort()[6]) === slots[2].id);
check('slot counts', r.json.slots.map((s) => s.assigned).join() === '3,2,2');
await pr.req('/api/pr.php', { method: 'POST', body: { action: 'save_slot', id: slots[0].id, label: 'Slot 1', startsAt: '2026-10-10 10:00', endsAt: '2026-10-10 11:00', venue: 'D0201', capacity: 2 } });
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'distribute', studentIds: seven.slice(0, 5), slotIds: [slots[0].id, slots[1].id], mode: 'fill_capacity', dryRun: true } });
check('fill capacity: 2 then the rest', r.json.plan.map((p) => p.studentIds.length).join() === '2,3', JSON.stringify(r.json.plan));
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'assign', studentIds: [a0], slotId: slots[1].id } });
check('move one applicant to another slot', r.status === 200);
r = await pr.req('/api/pr.php', { method: 'POST', body: { action: 'assign', studentIds: [everyone[6]], slotId: null } });
r = await pr.req('/api/pr.php');
check('assign and unassign', r.json.applicants.find((a) => a.studentId === a0).slotId === slots[1].id && r.json.applicants.find((a) => a.studentId === everyone[6]).slotId === null);
r = await board.req('/api/pr.php', { method: 'POST', body: { action: 'assign', studentIds: [a0], slotId: null } });
check('board cannot change slots', r.status === 403);

// --- board view: search shortlisted, with slot and phone confirmation ---
r = await board.req('/api/applicants.php?q=Rahim');
check('board search finds shortlisted applicant', r.json.shortlistActive === true && r.json.applicants.some((a) => a.id === a0));
const boardA0 = r.json.applicants.find((a) => a.id === a0);
check('board sees slot and phone confirmation, masks contact info', boardA0.slot?.label === 'Slot 2' && boardA0.slot.venue === 'D0201' && boardA0.phoneConfirmed === true && !('email' in boardA0) && !('phone' in boardA0));

// --- slot placeholders in emails ---
r = await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'preview', subject: 'x', body: '{{Slot}} | {{Slot Time}} | {{Slot Date}} | {{Venue}}', studentId: a0 } });
check('placeholders come from the portal slot', r.json.body === 'Slot 2 | 10 Oct 2026, 11:00 AM – 12:00 PM | Saturday, 10 October 2026 | D0201', r.json.body);
const noSlot = everyone[6];
r = await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'preview', subject: 'x', body: '{{Slot}} at {{Venue}}', studentId: noSlot } });
check('without a portal slot, the CSV columns are used', r.json.body.includes('10 Oct') && r.json.body.includes('Room D02') && r.json.empty.length === 0, r.text);
r = await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'preview', subject: 'x', body: '{{Slot Time}}', studentId: noSlot } });
check('slot time without a slot is flagged empty', r.json.empty.includes('Slot Time'));

// --- email recipient filters ---
r = await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', name: 'Slot 2 only', templateId, shortlisted: true, slotIds: [slots[1].id] } });
check('filter by shortlist and slot', r.status === 200 && r.json.drafts.map((d) => d.studentId).join() === a0, JSON.stringify(r.json.drafts));
await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'discard_drafts', campaignId: r.json.campaignId } });
r = await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', name: 'Not called', templateId, callOutcomes: ['none'] } });
check('filter by never called', r.status === 200 && r.json.drafts.every((d) => ![a0, a1, '24-59999-9'].includes(d.studentId)) && r.json.drafts.length > 0, JSON.stringify(r.json.drafts.map((d) => d.studentId)));
await pr.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'discard_drafts', campaignId: r.json.campaignId } });

// --- importing a sheet PR already prepared ---
r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'create', name: 'PR sheet import' } });
const importSeason = r.json.id;
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId: importSeason, fileName: 'pr-sorted.csv', applicants, shortlistAll: true, slotsFromColumns: true, dryRun: true } });
check('import preview: shortlist + slots from columns', r.json.shortlisted === uploadedCount && r.json.slotsCreated === 7 && r.json.slotAssigned === uploadedCount, JSON.stringify(r.json));
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId: importSeason, fileName: 'pr-sorted.csv', applicants, shortlistAll: true, slotsFromColumns: true } });
r = await admin.req(`/api/applicants.php?season=${importSeason}`);
const imported = r.json.applicants.find((a) => a.id === applicants[0].id);
check('imported applicants are shortlisted with their slot', r.json.shortlistActive && r.json.applicants.length === uploadedCount && imported.slot?.label === applicants[0]._raw.Slot && imported.slot.venue === 'Room D0201', JSON.stringify(imported.slot));
check('slot time read from the sheet', imported.slot.startsAt?.endsWith('10:00:00'), JSON.stringify(imported.slot));
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId: importSeason, fileName: 'pr-sorted.csv', applicants, slotsFromColumns: true, dryRun: true } });
check('re-import reuses existing slots', r.json.slotsCreated === 0);

// --- removed applicants: warning, list, lookup, cancellation, restore ---
const keep = applicants.filter((a) => a.id !== a0);
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'without-a0.csv', applicants: keep, mode: 'replace', dryRun: true } });
const warned = r.json.removedEmailed.find((x) => x.studentId === a0);
check('removing an emailed applicant is warned about', r.json.removed === 3 && warned && warned.emails.includes('Viva slot'), JSON.stringify(r.json.removedEmailed));
await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'without-a0.csv', applicants: keep, mode: 'replace' } });
r = await admin.req(`/api/applicants.php?view=removed&season=${seasonId}`);
check('removed list shows who and what they were sent', r.json.removed.length === 3 && r.json.removed.find((x) => x.studentId === a0).emails.includes('Viva slot') && r.json.removed[0].removedAt);
r = await admin.req(`/api/applicants.php?lookup=${a0}`);
check('admin lookup tells a removed applicant apart', r.json.removedMatch?.studentId === a0 && !r.json.applicants.some((a) => a.id === a0));
r = await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'prepare', name: 'Viva cancelled', templateId, removedReceived: campaignId } });
check('cancellation email drafts only removed people who got the email', r.status === 200 && r.json.drafts.map((d) => d.studentId).sort().join() === [a0, '24-58888-8', '24-59999-9'].sort().join(), JSON.stringify(r.json.drafts));
runWorker();
r = await admin.req(`/api/email-campaigns.php?view=detail&id=${r.json.campaignId}`);
check('removal never sends anything by itself', r.json.messages.every((m) => m.status === 'draft'));
await admin.req('/api/email-campaigns.php', { method: 'POST', body: { action: 'discard_drafts', campaignId: r.json.campaign.id } });
r = await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, status: 'rejected' } });
check('removed applicant cannot be evaluated', r.status === 404);
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, action: 'restore', studentIds: [a0, '24-59999-9', '24-58888-8'] } });
check('restore removed applicants', r.json.restored === 3);
r = await admin.req('/api/evaluations.php');
check('restored applicant keeps evaluation and note', r.json.evaluations[a0].status === 'selected' && r.json.evaluations[a0].note.includes('Good communicator'));
r = await pr.req('/api/applicants.php?view=removed&season=' + seasonId);
check('PR cannot see removed list', r.status === 403);

// --- PR cannot access evaluations ---
r = await pr.req('/api/evaluations.php');
check('PR blocked from GET evaluations -> 403', r.status === 403);
r = await pr.req('/api/evaluations.php', { method: 'POST', body: { studentId: a0, status: 'rejected' } });
check('PR blocked from POST evaluations -> 403', r.status === 403);

// --- rate limiting is per username ---
const attacker = new Client();
for (let i = 0; i < 5; i++) await attacker.login('board1', 'wrong');
r = await attacker.login('board1', 'newpass123');
check('6th attempt for same username -> 429', r.status === 429, r.status);
r = await new Client().login('admin', ADMIN_PASSWORD);
check('other usernames on same IP unaffected', r.status === 200, r.status);

// --- logout ---
r = await board.req('/api/auth.php?action=logout', { method: 'POST', body: {} });
check('logout', r.status === 200);
r = await board.req('/api/applicants.php');
check('session gone after logout', r.status === 401);

if (failures > 0) {
  console.log('\n================== FAILED TESTS LIST ==================');
  failedList.forEach((f, i) => console.log(`  [${i + 1}] ${f}`));
  console.log('=======================================================\n');
}
console.log(`\n${failures === 0 ? 'ALL PASSED' : failures + ' FAILED'}`);
process.exit(failures ? 1 : 0);
