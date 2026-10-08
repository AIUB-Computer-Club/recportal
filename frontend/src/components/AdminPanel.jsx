import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Power,
  Upload,
  UserPlus,
  X,
  AlertCircle
} from 'lucide-react';
import { api } from '../api';
import { parseApplicantsCsv } from '../utils/csvParser';

const card = 'bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4';
const input = 'bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-500';
const smallButton =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:pointer-events-none';
const primaryButton =
  'inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl text-sm';

function ErrorText({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-start gap-2 text-xs text-rose-400">
      <AlertCircle className="w-4 h-4 flex-shrink-0" /> {children}
    </p>
  );
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(String(value).replace(' ', 'T'));
  return isNaN(date) ? value : date.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function AdminPanel({ currentUser }) {
  const [seasons, setSeasons] = useState([]);
  const [error, setError] = useState('');
  const [uploadSeason, setUploadSeason] = useState(null);

  const loadSeasons = useCallback(async () => {
    try {
      const data = await api.seasons();
      setSeasons(data.seasons);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    loadSeasons();
  }, [loadSeasons]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Admin panel</h1>
        <p className="text-sm text-slate-400">
          Board members only see the <strong className="text-slate-200">active</strong> season. Upload a new CSV any time to update a season — evaluations are kept.
        </p>
      </div>

      <SeasonsSection seasons={seasons} error={error} onChanged={loadSeasons} onUpload={setUploadSeason} />

      {uploadSeason && (
        <UploadSection
          season={uploadSeason}
          onClose={() => setUploadSeason(null)}
          onUploaded={() => {
            loadSeasons();
          }}
        />
      )}

      <UsersSection currentUser={currentUser} />
    </div>
  );
}

function SeasonsSection({ seasons, error, onChanged, onUpload }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const run = async (body, confirmMessage) => {
    if (confirmMessage && !window.confirm(confirmMessage)) return;
    setBusy(true);
    setActionError('');
    try {
      await api.seasonAction(body);
      await onChanged();
      return true;
    } catch (err) {
      setActionError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (await run({ action: 'create', name: name.trim() })) setName('');
  };

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">Seasons</h2>
        <form onSubmit={handleCreate} className="flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fall 26-27" maxLength={64} className={input} />
          <button type="submit" disabled={busy || !name.trim()} className={primaryButton}>
            <CalendarPlus className="w-4 h-4" /> Create
          </button>
        </form>
      </div>

      <ErrorText>{error || actionError}</ErrorText>

      {seasons.length === 0 ? (
        <p className="text-sm text-slate-400">No seasons yet. Create one to get started.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-2 pr-3">Season</th>
                <th className="py-2 pr-3">Applicants</th>
                <th className="py-2 pr-3">Evaluated</th>
                <th className="py-2 pr-3">Last upload</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {seasons.map((s) => (
                <tr key={s.id}>
                  <td className="py-3 pr-3">
                    <span className="font-medium text-white">{s.name}</span>
                    {s.isActive && (
                      <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        Active
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-3 font-mono">{s.applicantCount}</td>
                  <td className="py-3 pr-3 font-mono">{s.evaluatedCount}</td>
                  <td className="py-3 pr-3 text-xs text-slate-400">
                    {formatDate(s.lastUploadedAt)}
                    {s.sourceFileName && <div className="truncate max-w-[180px]" title={s.sourceFileName}>{s.sourceFileName}</div>}
                  </td>
                  <td className="py-3">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <button onClick={() => onUpload(s)} className={`${smallButton} border-blue-500/30 text-blue-300 hover:bg-blue-500/10`}>
                        <Upload className="w-3.5 h-3.5" /> {s.applicantCount ? 'Update CSV' : 'Upload CSV'}
                      </button>
                      <a href={api.exportUrl(s.id)} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
                        <Download className="w-3.5 h-3.5" /> Export
                      </a>
                      {s.isActive ? (
                        <button
                          disabled={busy}
                          onClick={() => run({ action: 'deactivate' }, `Deactivate ${s.name}? Board members will see no applicants.`)}
                          className={`${smallButton} border-rose-500/30 text-rose-300 hover:bg-rose-500/10`}
                        >
                          <Power className="w-3.5 h-3.5" /> Deactivate
                        </button>
                      ) : (
                        <button
                          disabled={busy}
                          onClick={() => run({ action: 'activate', id: s.id }, `Make ${s.name} the active season for all boards?`)}
                          className={`${smallButton} border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Activate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function UploadSection({ season, onClose, onUploaded }) {
  const [isDragging, setIsDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null); // { fileName, applicants, preview }
  const [result, setResult] = useState(null);
  const fileInputRef = useRef(null);

  const processFile = async (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setError('Please upload a valid .csv file.');
      return;
    }
    setBusy(true);
    setError('');
    setResult(null);
    setPending(null);
    try {
      const applicants = await parseApplicantsCsv(file);
      if (applicants.length === 0) throw new Error('No applicant rows found. Check the column headers.');
      const preview = await api.uploadApplicants({ seasonId: season.id, fileName: file.name, applicants, dryRun: true });
      setPending({ fileName: file.name, applicants, preview });
    } catch (err) {
      setError(err.message || 'Failed to read CSV');
    } finally {
      setBusy(false);
    }
  };

  const confirmUpload = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.uploadApplicants({ seasonId: season.id, fileName: pending.fileName, applicants: pending.applicants });
      setResult(res);
      setPending(null);
      onUploaded();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const summary = pending?.preview || result;

  return (
    <section className={card}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-blue-400" /> Upload applicants — {season.name}
        </h2>
        <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg" title="Close">
          <X className="w-5 h-5" />
        </button>
      </div>

      {!pending && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            processFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl p-8 flex flex-col items-center text-center cursor-pointer transition-all ${
            isDragging ? 'border-blue-500 bg-blue-500/10' : 'border-slate-700 hover:border-slate-500 bg-slate-800/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              processFile(e.target.files?.[0]);
              e.target.value = '';
            }}
            className="hidden"
          />
          {busy ? <Loader2 className="w-6 h-6 animate-spin text-blue-400" /> : <Upload className="w-6 h-6 text-blue-400" />}
          <p className="text-sm font-semibold text-white mt-2">{busy ? 'Checking file…' : 'Click to choose or drag & drop the CSV'}</p>
          <p className="text-xs text-slate-400 mt-1">You will see a preview of the changes before anything is saved.</p>
        </div>
      )}

      <ErrorText>{error}</ErrorText>

      {summary && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3 text-sm">
          <p className="font-semibold text-white">
            {pending ? `Preview of ${pending.fileName}` : 'Upload complete'}
          </p>
          <div className="flex flex-wrap gap-2 text-xs font-mono">
            <span className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-300">+{summary.added} new</span>
            <span className="px-2 py-1 rounded bg-blue-500/15 text-blue-300">{summary.updated} updated</span>
            {summary.restored > 0 && <span className="px-2 py-1 rounded bg-teal-500/15 text-teal-300">{summary.restored} restored</span>}
            <span className="px-2 py-1 rounded bg-amber-500/15 text-amber-300">{summary.removed} removed</span>
            <span className="px-2 py-1 rounded bg-rose-500/15 text-rose-300">{summary.rejectedRows.length} rejected</span>
          </div>
          {summary.removed > 0 && (
            <p className="text-xs text-slate-400">Removed applicants are hidden from boards; their evaluations are kept and come back if they reappear in a later upload.</p>
          )}
          {summary.rejectedRows.length > 0 && (
            <ul className="text-xs text-rose-300 space-y-0.5 max-h-40 overflow-y-auto">
              {summary.rejectedRows.map((r, i) => (
                <li key={i}>
                  Row {r.row}
                  {r.id && <span className="font-mono"> ({r.id})</span>}: {r.reason}
                </li>
              ))}
            </ul>
          )}
          {pending && (
            <div className="flex gap-2 pt-1">
              <button onClick={confirmUpload} disabled={busy || summary.total === 0} className={primaryButton}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Confirm upload ({summary.total} applicants)
              </button>
              <button onClick={() => setPending(null)} disabled={busy} className="px-4 py-2 text-sm text-slate-300 hover:text-white bg-slate-800 rounded-xl">
                Cancel
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function UsersSection({ currentUser }) {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ username: '', displayName: '', password: '', role: 'board' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      setUsers((await api.users()).users);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (body, successMessage) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.userAction(body);
      setMessage(successMessage);
      await load();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (await run({ action: 'create', ...form }, `Account "${form.username}" created.`)) {
      setForm({ username: '', displayName: '', password: '', role: 'board' });
    }
  };

  const handleReset = (u) => {
    const password = window.prompt(`New password for ${u.username} (min 8 characters):`);
    if (password) run({ action: 'reset_password', id: u.id, password }, `Password for "${u.username}" changed.`);
  };

  return (
    <section className={card}>
      <h2 className="text-lg font-semibold text-white">Accounts</h2>
      <p className="text-xs text-slate-400">Create one account per viva board so you can see who evaluated whom.</p>

      <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
        <input required placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className={input} autoComplete="off" />
        <input placeholder="Display name (e.g. Board 1)" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className={input} />
        <input required type="password" minLength={8} placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={input} autoComplete="new-password" />
        <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={input}>
          <option value="board">Board member</option>
          <option value="super_admin">Super admin</option>
        </select>
        <button type="submit" disabled={busy} className={`${primaryButton} justify-center`}>
          <UserPlus className="w-4 h-4" /> Add
        </button>
      </form>

      <ErrorText>{error}</ErrorText>
      {message && <p className="text-xs text-emerald-400">{message}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-2 pr-3">Username</th>
              <th className="py-2 pr-3">Display name</th>
              <th className="py-2 pr-3">Role</th>
              <th className="py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {users.map((u) => (
              <tr key={u.id} className={u.active ? '' : 'opacity-50'}>
                <td className="py-2.5 pr-3 font-mono">{u.username}</td>
                <td className="py-2.5 pr-3">{u.displayName}</td>
                <td className="py-2.5 pr-3 text-xs">{u.role === 'super_admin' ? 'Super admin' : 'Board'}{!u.active && ' · disabled'}</td>
                <td className="py-2.5">
                  <div className="flex justify-end gap-1.5">
                    <button disabled={busy} onClick={() => handleReset(u)} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
                      <KeyRound className="w-3.5 h-3.5" /> Reset password
                    </button>
                    {u.id !== currentUser.id && (
                      <button
                        disabled={busy}
                        onClick={() => run({ action: 'set_active', id: u.id, active: !u.active }, `"${u.username}" ${u.active ? 'disabled' : 'enabled'}.`)}
                        className={`${smallButton} ${u.active ? 'border-rose-500/30 text-rose-300 hover:bg-rose-500/10' : 'border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10'}`}
                      >
                        <Power className="w-3.5 h-3.5" /> {u.active ? 'Disable' : 'Enable'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
