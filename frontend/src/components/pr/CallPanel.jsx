import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, ChevronDown, ChevronUp, Copy, Loader2, Phone, X } from 'lucide-react';
import { api } from '../../api';
import { formatDate } from '../admin/ui';
import ErrorText from '../admin/ErrorText';
import { CALL_OUTCOMES, outcomeInfo } from './constants';

const NOTE_SAVE_DELAY_MS = 800;
const NOTE_MAX_LENGTH = 1000;

// One applicant's call status (a single choice that can be changed or cleared) and a comment
// that saves by itself. Render with key={studentId} so each applicant gets a fresh panel.
export default function CallPanel({ applicant, onChanged }) {
  // --- status: one current value, changed instantly on screen, saved in tap order ---
  const [status, setStatus] = useState(applicant.callStatus);
  const [statusError, setStatusError] = useState('');
  const savedStatus = useRef(applicant.callStatus);
  const queue = useRef(Promise.resolve());
  const pendingTaps = useRef(0);

  useEffect(() => {
    // Another PR member may have changed it; follow the server unless a tap is still saving.
    if (pendingTaps.current === 0) {
      setStatus(applicant.callStatus);
      savedStatus.current = applicant.callStatus;
    }
  }, [applicant.callStatus]);

  const tap = (value) => {
    const next = status === value ? null : value; // tapping the selected one clears it
    setStatus(next);
    setStatusError('');
    pendingTaps.current++;
    queue.current = queue.current.then(async () => {
      try {
        const res = await api.prAction({ action: 'set_call', studentId: applicant.studentId, status: next });
        savedStatus.current = res.call.status;
        onChanged(applicant.studentId, res.call);
      } catch (err) {
        setStatusError(`Not saved: ${err.message}`);
        setStatus(savedStatus.current);
      } finally {
        pendingTaps.current--;
      }
    });
  };

  // --- comment: local draft, saved after a pause, on blur, and when the panel closes ---
  const [draft, setDraft] = useState(applicant.callNote || '');
  const [noteState, setNoteState] = useState('idle'); // idle | saving | saved | error
  const draftRef = useRef(applicant.callNote || '');
  const dirtyRef = useRef(false);
  const focusedRef = useRef(false);
  const timerRef = useRef(null);
  const onChangedRef = useRef(onChanged);

  useEffect(() => {
    onChangedRef.current = onChanged;
  });

  useEffect(() => {
    if (!focusedRef.current && !dirtyRef.current) {
      setDraft(applicant.callNote || '');
      draftRef.current = applicant.callNote || '';
    }
  }, [applicant.callNote]);

  const saveNote = async () => {
    clearTimeout(timerRef.current);
    if (!dirtyRef.current) return;
    const value = draftRef.current;
    setNoteState('saving');
    try {
      const res = await api.prAction({ action: 'set_call', studentId: applicant.studentId, note: value });
      if (draftRef.current === value) dirtyRef.current = false;
      onChangedRef.current(applicant.studentId, res.call);
      setNoteState('saved');
    } catch {
      setNoteState('error');
    }
  };

  // Opening another applicant (or closing this one) must not lose what was typed.
  useEffect(() => {
    const studentId = applicant.studentId;
    return () => {
      clearTimeout(timerRef.current);
      if (dirtyRef.current) {
        api
          .prAction({ action: 'set_call', studentId, note: draftRef.current })
          .then((res) => onChangedRef.current(studentId, res.call))
          .catch(() => {});
      }
    };
  }, [applicant.studentId]);

  const typeNote = (e) => {
    const value = e.target.value.slice(0, NOTE_MAX_LENGTH);
    setDraft(value);
    draftRef.current = value;
    dirtyRef.current = true;
    setNoteState('idle');
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(saveNote, NOTE_SAVE_DELAY_MS);
  };

  // --- history (for the record) and phone helpers ---
  const [history, setHistory] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!showHistory) return;
    api
      .prCalls(applicant.studentId)
      .then((d) => setHistory(d.calls))
      .catch(() => setHistory([]));
  }, [showHistory, applicant.studentId, applicant.callChanges]);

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

        <div>
          <p className="text-xs text-slate-400 mb-1.5" id={`call-status-label-${applicant.studentId}`}>
            Call status — tap to choose, tap again to clear
          </p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby={`call-status-label-${applicant.studentId}`}>
            {CALL_OUTCOMES.map((o) => {
              const selected = status === o.value;
              return (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => tap(o.value)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                    selected ? `${o.className} ring-2 ring-offset-1 ring-offset-slate-900 ring-current font-semibold` : 'border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-500'
                  }`}
                >
                  {selected && <Check className="w-3 h-3" />} {o.label}
                </button>
              );
            })}
            {status && (
              <button type="button" onClick={() => tap(status)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white" title="Remove the call status">
                <X className="w-3 h-3" /> Clear
              </button>
            )}
          </div>
          {applicant.callAt && (
            <p className="text-[11px] text-slate-500 mt-1.5">
              Last changed by {applicant.callBy || 'unknown'} · {formatDate(applicant.callAt)}
            </p>
          )}
          <ErrorText>{statusError}</ErrorText>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor={`call-note-${applicant.studentId}`} className="text-xs text-slate-400">Comment (saved automatically)</label>
            <span className="text-[11px] flex items-center gap-1" aria-live="polite">
              {noteState === 'saving' && <><Loader2 className="w-3 h-3 animate-spin text-slate-400" /><span className="text-slate-400">Saving…</span></>}
              {noteState === 'saved' && <><Check className="w-3 h-3 text-emerald-400" /><span className="text-emerald-400">Saved</span></>}
              {noteState === 'error' && (
                <button type="button" onClick={saveNote} className="flex items-center gap-1 text-rose-400 hover:text-rose-300">
                  <AlertCircle className="w-3 h-3" /> Not saved — retry
                </button>
              )}
            </span>
          </div>
          <textarea
            id={`call-note-${applicant.studentId}`}
            rows={2}
            value={draft}
            maxLength={NOTE_MAX_LENGTH}
            onChange={typeNote}
            onFocus={() => {
              focusedRef.current = true;
            }}
            onBlur={() => {
              focusedRef.current = false;
              saveNote();
            }}
            placeholder="e.g. will come at 11:30 instead"
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
        </div>
      </div>

      <div>
        <button type="button" onClick={() => setShowHistory(!showHistory)} className="flex items-center gap-1 text-xs text-slate-400 hover:text-white">
          {showHistory ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />} History of status changes ({applicant.callChanges || 0})
        </button>
        {showHistory &&
          (history === null ? (
            <p className="text-xs text-slate-500 mt-1.5">Loading…</p>
          ) : history.length === 0 ? (
            <p className="text-xs text-slate-500 mt-1.5">No changes yet.</p>
          ) : (
            <ul className="space-y-1.5 max-h-48 overflow-y-auto mt-1.5">
              {history.map((c) => (
                <li key={c.id} className="text-xs text-slate-400">
                  {outcomeInfo(c.outcome)?.label || c.outcome} · {formatDate(c.at)} · {c.by || 'unknown'}
                </li>
              ))}
            </ul>
          ))}
      </div>
    </div>
  );
}
