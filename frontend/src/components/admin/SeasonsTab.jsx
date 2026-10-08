import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarPlus, CheckCircle2, Download, FileSpreadsheet, Loader2, Power, RotateCcw, Trash2, Upload, UserMinus, X } from 'lucide-react';
import { api } from '../../api';
import { parseApplicantsCsv } from '../../utils/csvParser';
import { card, input, smallButton, primaryButton, formatDate } from './ui';
import ErrorText from './ErrorText';

export default function SeasonsTab() {
  const [seasons, setSeasons] = useState([]);
  const [error, setError] = useState('');
  const [uploadSeason, setUploadSeason] = useState(null);
  const [removedSeason, setRemovedSeason] = useState(null);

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
    <div className="space-y-6">
      <SeasonsSection
        seasons={seasons}
        error={error}
        onChanged={loadSeasons}
        onUpload={setUploadSeason}
        onShowRemoved={setRemovedSeason}
      />
      {removedSeason && <RemovedList season={removedSeason} onClose={() => setRemovedSeason(null)} onChanged={loadSeasons} />}
      {uploadSeason && (
        <UploadSection season={uploadSeason} onClose={() => setUploadSeason(null)} onUploaded={loadSeasons} />
      )}
    </div>
  );
}

function SeasonsSection({ seasons, error, onChanged, onUpload, onShowRemoved }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [deleting, setDeleting] = useState(null); // season being deleted
  const [confirmName, setConfirmName] = useState('');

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
                      <button onClick={() => onShowRemoved(s)} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`} title="Applicants hidden by a 'Replace the list' upload">
                        <UserMinus className="w-3.5 h-3.5" /> Removed
                      </button>
                      {s.isActive ? (
                        <button
                          disabled={busy}
                          onClick={() => run({ action: 'deactivate' }, `Deactivate ${s.name}? Board members will see no applicants.`)}
                          className={`${smallButton} border-rose-500/30 text-rose-300 hover:bg-rose-500/10`}
                        >
                          <Power className="w-3.5 h-3.5" /> Deactivate
                        </button>
                      ) : (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => run({ action: 'activate', id: s.id }, `Make ${s.name} the active season for all boards?`)}
                            className={`${smallButton} border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Activate
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => {
                              setDeleting(s);
                              setConfirmName('');
                            }}
                            className={`${smallButton} border-rose-500/30 text-rose-300 hover:bg-rose-500/10`}
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {deleting && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run({ action: 'delete', id: deleting.id, confirmName })) setDeleting(null);
          }}
          className="rounded-xl border border-rose-500/40 bg-rose-500/5 p-4 space-y-3"
        >
          <p className="text-sm text-rose-200">
            Permanently delete <strong>{deleting.name}</strong>? This removes its {deleting.applicantCount} applicants, all their
            evaluations and notes. It cannot be undone — export first if you need the data.
          </p>
          <label htmlFor="confirm-season-name" className="block text-xs text-slate-300">
            Type <span className="font-mono text-white">{deleting.name}</span> to confirm
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="confirm-season-name"
              autoFocus
              autoComplete="off"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              className={input}
            />
            <button
              type="submit"
              disabled={busy || confirmName !== deleting.name}
              className="inline-flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-semibold rounded-xl text-sm"
            >
              <Trash2 className="w-4 h-4" /> Delete season
            </button>
            <button type="button" onClick={() => setDeleting(null)} className="px-4 py-2 text-sm text-slate-300 hover:text-white bg-slate-800 rounded-xl">
              Cancel
            </button>
          </div>
        </form>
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
  // mode: add | replace. shortlistAll / slotsFromColumns: for a sheet PR has already sorted and slotted.
  const [options, setOptions] = useState({ mode: 'add', shortlistAll: false, slotsFromColumns: false });
  const mode = options.mode;
  const fileInputRef = useRef(null);

  const runPreview = async (fileName, applicants, opts) => {
    const preview = await api.uploadApplicants({ seasonId: season.id, fileName, applicants, ...opts, dryRun: true });
    setPending({ fileName, applicants, preview });
  };

  const changeOption = async (key, value) => {
    const next = { ...options, [key]: value };
    setOptions(next);
    if (!pending) return;
    setBusy(true);
    setError('');
    try {
      await runPreview(pending.fileName, pending.applicants, next);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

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
      await runPreview(file.name, applicants, options);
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
      const res = await api.uploadApplicants({ seasonId: season.id, fileName: pending.fileName, applicants: pending.applicants, ...options });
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

      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">What does this file contain?</legend>
        {[
          { value: 'add', title: 'Add or update', text: 'New applicants are added, existing ones updated. Nobody is removed — use this for a file with only the new rows.' },
          { value: 'replace', title: 'Replace the list', text: 'The file is the complete list. Applicants missing from it are hidden (their evaluations are kept).' }
        ].map((option) => (
          <label
            key={option.value}
            className={`flex gap-3 rounded-xl border p-3 cursor-pointer text-sm ${mode === option.value ? 'border-blue-500 bg-blue-500/10' : 'border-slate-700 hover:border-slate-500'}`}
          >
            <input type="radio" name="upload-mode" value={option.value} checked={mode === option.value} disabled={busy} onChange={() => changeOption('mode', option.value)} className="mt-1" />
            <span>
              <span className="block font-semibold text-white">{option.title}</span>
              <span className="block text-xs text-slate-400">{option.text}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-300">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={options.shortlistAll} disabled={busy} onChange={(e) => changeOption('shortlistAll', e.target.checked)} />
          Everyone in this file is shortlisted
        </label>
        <label className="flex items-center gap-2" title="Use when PR already assigned slots in the sheet. Columns named Slot / Viva Slot / Time Slot and Venue / Room are recognised.">
          <input type="checkbox" checked={options.slotsFromColumns} disabled={busy} onChange={(e) => changeOption('slotsFromColumns', e.target.checked)} />
          Create slots from the file's Slot and Venue columns
        </label>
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
            {summary.shortlisted > 0 && <span className="px-2 py-1 rounded bg-blue-500/15 text-blue-300">{summary.shortlisted} shortlisted</span>}
            {summary.slotAssigned > 0 && (
              <span className="px-2 py-1 rounded bg-blue-500/15 text-blue-300">
                {summary.slotsCreated} slot{summary.slotsCreated === 1 ? '' : 's'} created, {summary.slotAssigned} assigned
              </span>
            )}
          </div>
          {summary.removed > 0 && (
            <p className="text-xs text-slate-400">Removed applicants are hidden from boards; their evaluations are kept and come back if they reappear in a later upload.</p>
          )}
          {summary.removedEmailed?.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100 space-y-1">
              <p className="font-semibold">
                {summary.removedEmailed.length} of the people being removed already received emails:
              </p>
              <ul className="space-y-0.5">
                {summary.removedEmailed.map((r) => (
                  <li key={r.studentId}>
                    <span className="font-mono">{r.studentId}</span> {r.name} — {r.emails}
                  </li>
                ))}
              </ul>
              <p className="text-amber-200/80">Nothing is sent automatically. If needed, send them a cancellation from Emails → New email → "removed applicants who received…".</p>
            </div>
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

// Applicants hidden by a "Replace the list" upload, with what they had been emailed and a Restore button.
function RemovedList({ season, onClose, onChanged }) {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setRows((await api.removedApplicants(season.id)).removed);
    } catch (err) {
      setError(err.message);
    }
  }, [season.id]);

  useEffect(() => {
    load();
  }, [load]);

  const restore = async (studentIds) => {
    setBusy(true);
    setError('');
    try {
      await api.restoreApplicants(season.id, studentIds);
      await load();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={card}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white flex items-center gap-2">
          <UserMinus className="w-5 h-5 text-amber-400" /> Removed applicants — {season.name}
        </h2>
        <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg" title="Close">
          <X className="w-5 h-5" />
        </button>
      </div>
      <p className="text-xs text-slate-400">Hidden from boards and new emails. Their evaluations, notes and email history are kept; Restore brings them back exactly as they were.</p>
      <ErrorText>{error}</ErrorText>
      {rows === null ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-500">Nobody has been removed from this season.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-2 pr-3">Applicant</th>
                <th className="py-2 pr-3">Removed</th>
                <th className="py-2 pr-3">Already emailed</th>
                <th className="py-2 text-right">
                  <button disabled={busy} onClick={() => restore(rows.map((r) => r.studentId))} className={`${smallButton} border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10`}>
                    Restore all
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.map((r) => (
                <tr key={r.studentId}>
                  <td className="py-2 pr-3">
                    <span className="font-mono text-xs text-blue-300">{r.studentId}</span> {r.name}
                  </td>
                  <td className="py-2 pr-3 text-xs text-slate-400 whitespace-nowrap">{formatDate(r.removedAt)}</td>
                  <td className={`py-2 pr-3 text-xs ${r.emails ? 'text-amber-300' : 'text-slate-500'}`}>{r.emails || 'nothing'}</td>
                  <td className="py-2 text-right">
                    <button disabled={busy} onClick={() => restore([r.studentId])} className={`${smallButton} border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10`}>
                      <RotateCcw className="w-3.5 h-3.5" /> Restore
                    </button>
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
