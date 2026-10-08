// End-to-end API tests. Run via tests/run-api-tests.sh (sets up DB, admin user and PHP server).
// Uses only the synthetic fixture CSV — never real applicant data.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseApplicantsCsv } from '../frontend/src/utils/csvParser.js';

const here = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.API_BASE || 'http://127.0.0.1:8000';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'SuperSecret123';
const SHORT_SESSION_BASE = process.env.SHORT_SESSION_BASE || '';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const csvText = readFileSync(join(here, 'fixtures', 'applicants.csv'), 'utf8');

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`);
  if (!cond) failures++;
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
check('board sees nothing before activation', r.status === 200 && r.json.season === null);

r = await admin.req('/api/seasons.php', { method: 'POST', body: { action: 'activate', id: seasonId } });
check('activate season', r.status === 200);
r = await board.req('/api/applicants.php');
check(`board sees ${uploadedCount} applicants`, r.json.applicants.length === uploadedCount, r.json.applicants.length);
check('applicant data intact (name, image, no _raw)', r.json.applicants[0].fullName === applicants[0].fullName && r.json.applicants[0].imageUrl === applicants[0].imageUrl && !('_raw' in r.json.applicants[0]));
check('order preserved', r.json.applicants.map((a) => a.id).join() === applicants.filter((a) => a.id).map((a) => a.id).filter((id, i, arr) => arr.indexOf(id) === i).join());

// --- board permissions ---
for (const [name, call] of [
  ['board upload -> 403', () => board.req('/api/applicants.php', { method: 'POST', body: { seasonId, applicants } })],
  ['board export -> 403', () => board.req(`/api/export.php?season=${seasonId}`)],
  ['board seasons -> 403', () => board.req('/api/seasons.php')],
  ['board users -> 403', () => board.req('/api/users.php')]
]) {
  r = await call();
  check(name, r.status === 403, r.status);
}

// --- evaluations ---
const a0 = applicants[0].id, a1 = applicants[1].id, last = applicants[applicants.length - 1].id;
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
await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: last, status: 'rejected', note: 'will be removed' } });
r = await admin.req('/api/evaluations.php');
check('admin sees board evaluations', r.json.evaluations[a0]?.status === 'selected');

// --- re-upload: modify one, remove last ---
const modified = applicants.slice(0, -1).map((a) => (a.id === a1 ? { ...a, department: 'CHANGED' } : a));
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'v2.csv', applicants: modified, dryRun: true } });
check('re-upload preview: 1 removed, 0 added', r.json.removed === 1 && r.json.added === 0, JSON.stringify(r.json).slice(0, 200));
await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'v2.csv', applicants: modified } });
r = await board.req('/api/applicants.php');
check('removed applicant hidden', r.json.applicants.length === uploadedCount - 1 && !r.json.applicants.some((a) => a.id === last));
check('modified data updated', r.json.applicants.find((a) => a.id === a1).department === 'CHANGED');
r = await board.req('/api/evaluations.php');
check('evaluations kept after re-upload', r.json.evaluations[a0].status === 'selected');
r = await board.req('/api/evaluations.php', { method: 'POST', body: { studentId: last, status: 'selected' } });
check('cannot evaluate removed applicant', r.status === 404);
r = await admin.req('/api/applicants.php', { method: 'POST', body: { seasonId, fileName: 'v3.csv', applicants } });
check('re-adding restores applicant', r.json.restored === 1);
r = await board.req('/api/evaluations.php');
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
check('new active season is empty for board', r.json.season.name === 'Spring 27' && r.json.applicants.length === 0);
r = await board.req(`/api/applicants.php?season=${seasonId}`);
check('board cannot read old season via ?season=', r.json.season.id === season2 && r.json.applicants.length === 0);
r = await board.req('/api/evaluations.php');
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

console.log(`\n${failures === 0 ? 'ALL PASSED' : failures + ' FAILED'}`);
process.exit(failures ? 1 : 0);
