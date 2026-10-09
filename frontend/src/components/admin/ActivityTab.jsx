import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { api } from '../../api';
import { card, input, smallButton, formatDate } from './ui';
import ErrorText from './ErrorText';

const ACTION_LABELS = {
  login: 'Signed in',
  status: 'Status changed',
  note: 'Note edited',
  applicants_upload: 'CSV uploaded',
  export: 'Exported CSV',
  season_create: 'Season created',
  season_activate: 'Season activated',
  season_deactivate_all: 'Seasons deactivated',
  season_delete: 'Season deleted',
  user_create: 'Account created',
  user_update: 'Account edited',
  user_reset_password: 'Password reset',
  user_activate: 'Account enabled',
  user_deactivate: 'Account disabled',
  cli_create_admin: 'Admin created (SSH)',
  cli_reset_admin: 'Admin reset (SSH)',
  email_template_create: 'Email template created',
  email_template_update: 'Email template edited',
  email_template_delete: 'Email template deleted',
  email_create: 'Email prepared',
  email_edit: 'Email text edited',
  email_send: 'Emails sent',
  email_test: 'Test email sent',
  email_pause: 'Email paused',
  email_resume: 'Email resumed',
  email_cancel: 'Email cancelled',
  email_retry_failed: 'Failed emails retried',
  email_discard_drafts: 'Email drafts discarded',
  email_delete: 'Email deleted',
  email_export: 'Email tracking exported',
  shortlist_add: 'Shortlisted',
  shortlist_remove: 'Removed from shortlist',
  call: 'Phone call logged',
  call_status: 'Call status changed',
  call_note: 'Call comment edited',
  slot_create: 'Slot created',
  slot_update: 'Slot edited',
  slot_delete: 'Slot deleted',
  slot_assign: 'Moved to slot',
  slot_distribute: 'Divided into slots',
  applicants_restore: 'Applicants restored'
};

const actionLabel = (action) => ACTION_LABELS[action] || action.replace(/_/g, ' ');

function describeChange(entry) {
  if (entry.action === 'applicants_upload' && entry.newValue) {
    try {
      const u = JSON.parse(entry.newValue);
      return `${u.file || 'CSV'}: +${u.added} new, ${u.updated} updated, ${u.removed} removed${u.rejected ? `, ${u.rejected} rejected` : ''}`;
    } catch {
      // Fall through to the raw value.
    }
  }
  if (entry.action === 'note') return entry.newValue ? `“${entry.newValue}”` : 'Note cleared';
  if (entry.oldValue && entry.newValue) return `${entry.oldValue} → ${entry.newValue}`;
  return entry.newValue || entry.oldValue || '';
}

const EMPTY_FILTERS = { action: '', user: '', season: '', student: '' };

export default function ActivityTab() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [studentInput, setStudentInput] = useState('');
  const [entries, setEntries] = useState([]);
  const [actions, setActions] = useState([]);
  const [users, setUsers] = useState([]);
  const [seasons, setSeasons] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (before) => {
      setLoading(true);
      setError('');
      try {
        const data = await api.audit({ ...filters, before });
        setEntries((current) => (before ? [...current, ...data.entries] : data.entries));
        setHasMore(data.hasMore);
        setActions(data.actions);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [filters]
  );

  useEffect(() => {
    load();
  }, [load]);

  // Wait for a pause in typing before filtering by student ID.
  useEffect(() => {
    const timer = setTimeout(() => setFilters((f) => ({ ...f, student: studentInput.trim() })), 400);
    return () => clearTimeout(timer);
  }, [studentInput]);

  useEffect(() => {
    api.users().then((d) => setUsers(d.users)).catch(() => {});
    api.seasons().then((d) => setSeasons(d.seasons)).catch(() => {});
  }, []);

  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const filtersActive = Object.values(filters).some((v) => v !== '');

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Activity</h2>
          <p className="text-xs text-slate-400">Every sign-in, evaluation change, upload and admin action, newest first.</p>
        </div>
        <button onClick={() => load()} disabled={loading} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <label className="sr-only" htmlFor="activity-action">Action</label>
        <select id="activity-action" value={filters.action} onChange={setFilter('action')} className={input}>
          <option value="">All actions</option>
          {actions.map((a) => (
            <option key={a} value={a}>{actionLabel(a)}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="activity-user">Person</label>
        <select id="activity-user" value={filters.user} onChange={setFilter('user')} className={input}>
          <option value="">Everyone</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>{u.displayName}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="activity-season">Season</label>
        <select id="activity-season" value={filters.season} onChange={setFilter('season')} className={input}>
          <option value="">All seasons</option>
          {seasons.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="activity-student">Student ID</label>
        <input id="activity-student" placeholder="Student ID, e.g. 24-59312-3" value={studentInput} onChange={(e) => setStudentInput(e.target.value)} className={`${input} font-mono`} />
      </div>
      {filtersActive && (
        <button
          onClick={() => {
            setFilters(EMPTY_FILTERS);
            setStudentInput('');
          }}
          className="text-xs text-blue-400 hover:text-blue-300">
          Clear filters
        </button>
      )}

      <ErrorText>{error}</ErrorText>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-2 pr-3 whitespace-nowrap">When</th>
              <th className="py-2 pr-3">Who</th>
              <th className="py-2 pr-3">What</th>
              <th className="py-2 pr-3">Applicant</th>
              <th className="py-2">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 align-top">
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="py-2.5 pr-3 text-xs text-slate-400 whitespace-nowrap tabular-nums">{formatDate(e.at)}</td>
                <td className="py-2.5 pr-3 whitespace-nowrap">{e.userName || <span className="text-slate-500">System</span>}</td>
                <td className="py-2.5 pr-3 whitespace-nowrap">
                  {actionLabel(e.action)}
                  {e.seasonName && <div className="text-[11px] text-slate-500">{e.seasonName}</div>}
                </td>
                <td className="py-2.5 pr-3 font-mono text-xs text-blue-300 whitespace-nowrap">{e.studentId || ''}</td>
                <td className="py-2.5 text-xs text-slate-300 break-words max-w-md">{describeChange(e)}</td>
              </tr>
            ))}
            {!loading && entries.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                  No activity {filtersActive ? 'matches these filters' : 'yet'}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {(hasMore || loading) && (
        <div className="flex justify-center">
          <button
            onClick={() => load(entries[entries.length - 1]?.id)}
            disabled={loading}
            className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null} Load older
          </button>
        </div>
      )}
    </section>
  );
}
