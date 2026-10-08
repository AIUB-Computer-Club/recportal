import React, { useEffect, useState } from 'react';
import { Check, Copy, Phone } from 'lucide-react';
import { api } from '../../api';
import { formatDate } from '../admin/ui';
import ErrorText from '../admin/ErrorText';
import { CALL_OUTCOMES, outcomeInfo } from './constants';

// Call panel for one applicant: dial, copy the number, log an outcome, see earlier calls.
export default function CallLog({ applicant, onLogged }) {
  const [calls, setCalls] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api
      .prCalls(applicant.studentId)
      .then((d) => setCalls(d.calls))
      .catch((err) => setError(err.message));
  }, [applicant.studentId, applicant.callCount]);

  const log = async (outcome) => {
    setBusy(true);
    setError('');
    try {
      await api.prAction({ action: 'log_call', studentId: applicant.studentId, outcome, note: note.trim() });
      setNote('');
      onLogged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(applicant.phone);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard not available; the number is visible and selectable anyway.
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-base text-white select-all">{applicant.phone || 'No phone number'}</span>
          {applicant.phone && (
            <>
              <a href={`tel:${applicant.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold">
                <Phone className="w-3.5 h-3.5" /> Call
              </a>
              <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 text-xs">
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />} {copied ? 'Copied' : 'Copy'}
              </button>
            </>
          )}
        </div>
        <label htmlFor={`call-note-${applicant.studentId}`} className="block text-xs text-slate-400">
          Note (optional), then tap what happened:
        </label>
        <input
          id={`call-note-${applicant.studentId}`}
          value={note}
          maxLength={1000}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. will come at 11:30 instead"
          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
        <div className="flex flex-wrap gap-1.5">
          {CALL_OUTCOMES.map((o) => (
            <button key={o.value} type="button" disabled={busy} onClick={() => log(o.value)} className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium disabled:opacity-50 ${o.className}`}>
              {o.label}
            </button>
          ))}
        </div>
        <ErrorText>{error}</ErrorText>
      </div>

      <div>
        <p className="text-xs text-slate-400 mb-1.5">Call history</p>
        {calls === null ? (
          <p className="text-xs text-slate-500">Loading…</p>
        ) : calls.length === 0 ? (
          <p className="text-xs text-slate-500">Not called yet.</p>
        ) : (
          <ul className="space-y-1.5 max-h-48 overflow-y-auto">
            {calls.map((c) => (
              <li key={c.id} className="text-xs">
                <span className={`inline-block px-1.5 py-0.5 rounded border ${outcomeInfo(c.outcome)?.className || ''}`}>{outcomeInfo(c.outcome)?.label || c.outcome}</span>
                <span className="text-slate-400"> · {formatDate(c.at)} · {c.by || 'unknown'}</span>
                {c.note && <div className="text-slate-300 mt-0.5">{c.note}</div>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
