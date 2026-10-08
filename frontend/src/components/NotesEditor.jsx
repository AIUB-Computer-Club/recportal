import React, { useEffect, useRef, useState } from 'react';
import { FileCheck2, Loader2, Check, AlertCircle } from 'lucide-react';

const SAVE_DELAY_MS = 800;
const NOTE_MAX_LENGTH = 5000;

// Render with key={studentId} so each applicant gets a fresh editor.
// The draft is local: server updates (polling) only replace it while the
// user is not editing, so typed characters are never overwritten.
export default function NotesEditor({ studentId, note, onSave }) {
  const [draft, setDraft] = useState(note || '');
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const draftRef = useRef(note || '');
  const dirtyRef = useRef(false);
  const focusedRef = useRef(false);
  const timerRef = useRef(null);
  const onSaveRef = useRef(onSave);

  useEffect(() => {
    onSaveRef.current = onSave;
  });

  useEffect(() => {
    if (!focusedRef.current && !dirtyRef.current) {
      setDraft(note || '');
      draftRef.current = note || '';
    }
  }, [note]);

  const save = async () => {
    clearTimeout(timerRef.current);
    if (!dirtyRef.current) return;
    const value = draftRef.current;
    setSaveState('saving');
    try {
      await onSaveRef.current(value);
      if (draftRef.current === value) dirtyRef.current = false;
      setSaveState('saved');
    } catch {
      setSaveState('error');
    }
  };

  // Flush unsaved text when switching applicant / leaving the page.
  useEffect(() => {
    return () => {
      clearTimeout(timerRef.current);
      if (dirtyRef.current) onSaveRef.current(draftRef.current).catch(() => {});
    };
  }, []);

  const handleChange = (e) => {
    const value = e.target.value.slice(0, NOTE_MAX_LENGTH);
    setDraft(value);
    draftRef.current = value;
    dirtyRef.current = true;
    setSaveState('idle');
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(save, SAVE_DELAY_MS);
  };

  return (
    <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-6 backdrop-blur-sm space-y-3 print:hidden">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`note-${studentId}`} className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
          <FileCheck2 className="w-4 h-4 text-emerald-400" />
          Recruiter / Interviewer Notes for {studentId}
        </label>
        <span className="text-[11px] flex items-center gap-1" aria-live="polite">
          {saveState === 'saving' && <><Loader2 className="w-3 h-3 animate-spin text-slate-400" /><span className="text-slate-400">Saving…</span></>}
          {saveState === 'saved' && <><Check className="w-3 h-3 text-emerald-400" /><span className="text-emerald-400">Saved</span></>}
          {saveState === 'error' && (
            <button type="button" onClick={save} className="flex items-center gap-1 text-rose-400 hover:text-rose-300">
              <AlertCircle className="w-3 h-3" /> Not saved — retry
            </button>
          )}
        </span>
      </div>
      <textarea
        id={`note-${studentId}`}
        value={draft}
        onChange={handleChange}
        onFocus={() => { focusedRef.current = true; }}
        onBlur={() => { focusedRef.current = false; save(); }}
        placeholder="Add interview assessment, questions asked, ratings, or remarks here (saved automatically for all boards)..."
        rows={3}
        maxLength={NOTE_MAX_LENGTH}
        className="w-full bg-slate-900/90 border border-slate-700 rounded-xl p-3 text-sm text-slate-200 placeholder:text-slate-500 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
      />
    </div>
  );
}
