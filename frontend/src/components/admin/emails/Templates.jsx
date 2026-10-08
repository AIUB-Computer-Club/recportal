import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, FilePlus2, Save, Trash2 } from 'lucide-react';
import { api } from '../../../api';
import { card, input, smallButton, primaryButton } from '../ui';
import ErrorText from '../ErrorText';

const STARTER = {
  name: 'Viva slot',
  subject: 'Your viva slot, {{First Name}}',
  body:
    'Hi {{First Name}},\n\nCongratulations! You have been shortlisted for the AIUB Computer Club viva.\n\n' +
    'Date and time: {{Slot}}\nVenue: {{Venue}}\n\nPlease bring your student ID card ({{Student ID}}) and arrive 10 minutes early.\n\n' +
    'This mailbox does not receive replies. For questions, write to the club at our official Gmail address.\n\nAIUB Computer Club'
};

export default function Templates() {
  const [templates, setTemplates] = useState([]);
  const [placeholders, setPlaceholders] = useState([]);
  const [applicants, setApplicants] = useState([]);
  const [form, setForm] = useState(null); // { id?, name, subject, body }
  const [previewFor, setPreviewFor] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const lastFocused = useRef('body');
  const bodyRef = useRef(null);
  const subjectRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setTemplates((await api.emailTemplates()).templates);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
    api.emailPlaceholders().then((d) => setPlaceholders(d.placeholders || [])).catch(() => {});
    api.emailApplicants().then((d) => setApplicants(d.applicants || [])).catch(() => {});
  }, [load]);

  // Live preview, after a short pause in typing.
  useEffect(() => {
    if (!form || !form.subject.trim() || !form.body.trim() || applicants.length === 0) {
      setPreview(null);
      return;
    }
    const timer = setTimeout(() => {
      api
        .emailAction({ action: 'preview', subject: form.subject, body: form.body, studentId: previewFor })
        .then(setPreview)
        .catch((err) => setPreview({ error: err.message }));
    }, 400);
    return () => clearTimeout(timer);
  }, [form, previewFor, applicants.length]);

  const insertPlaceholder = (label) => {
    const field = lastFocused.current;
    const el = field === 'subject' ? subjectRef.current : bodyRef.current;
    const token = `{{${label}}}`;
    const value = form[field];
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + token + value.slice(end);
    setForm({ ...form, [field]: next });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const save = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (form.id) {
        await api.emailTemplateAction({ action: 'update', ...form });
      } else {
        const res = await api.emailTemplateAction({ action: 'create', ...form });
        setForm({ ...form, id: res.id });
      }
      setMessage('Template saved.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.emailTemplateAction({ action: 'delete', id: form.id });
      setForm(null);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <section className={`${card} self-start`}>
        <h2 className="text-sm font-semibold text-white">Templates</h2>
        <ul className="space-y-1">
          {templates.map((t) => (
            <li key={t.id}>
              <button
                onClick={() => {
                  setForm({ id: t.id, name: t.name, subject: t.subject, body: t.body });
                  setMessage('');
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg text-sm ${form?.id === t.id ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'}`}
              >
                {t.name}
              </button>
            </li>
          ))}
        </ul>
        <button
          onClick={() => {
            setForm(templates.length ? { name: '', subject: '', body: '' } : { ...STARTER });
            setMessage('');
          }}
          className={`${smallButton} border-blue-500/30 text-blue-300 hover:bg-blue-500/10 w-full justify-center`}
        >
          <FilePlus2 className="w-3.5 h-3.5" /> New template
        </button>
      </section>

      {form ? (
        <section className={card}>
          <div className="grid gap-3">
            <div>
              <label htmlFor="tpl-name" className="block text-xs text-slate-300 mb-1">Template name</label>
              <input id="tpl-name" value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${input} w-full`} placeholder="e.g. Viva slot" />
            </div>
            <div>
              <label htmlFor="tpl-subject" className="block text-xs text-slate-300 mb-1">Subject</label>
              <input
                id="tpl-subject"
                ref={subjectRef}
                value={form.subject}
                maxLength={200}
                onFocus={() => (lastFocused.current = 'subject')}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                className={`${input} w-full`}
              />
            </div>
            <div>
              <label htmlFor="tpl-body" className="block text-xs text-slate-300 mb-1">Message (plain text — links are made clickable automatically)</label>
              <textarea
                id="tpl-body"
                ref={bodyRef}
                rows={12}
                value={form.body}
                onFocus={() => (lastFocused.current = 'body')}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                className={`${input} w-full font-mono text-xs leading-relaxed`}
              />
            </div>
          </div>

          {placeholders.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs text-slate-400">Click to insert a column from the active season's CSV:</p>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {placeholders.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => insertPlaceholder(p.label)}
                    title={p.sample ? `e.g. ${p.sample}` : ''}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono border ${p.builtIn ? 'border-blue-500/30 text-blue-300' : 'border-slate-700 text-slate-300'} hover:bg-slate-800 max-w-[16rem] truncate`}
                  >
                    {`{{${p.label}}}`}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button onClick={save} disabled={busy} className={primaryButton}>
              <Save className="w-4 h-4" /> Save template
            </button>
            {form.id && (
              <button onClick={remove} disabled={busy} className={`${smallButton} border-rose-500/30 text-rose-300 hover:bg-rose-500/10 py-2`}>
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            )}
          </div>
          <ErrorText>{error}</ErrorText>
          {message && <p className="text-xs text-emerald-400">{message}</p>}

          {applicants.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="tpl-preview-for" className="text-xs text-slate-400">Preview for</label>
                <select id="tpl-preview-for" value={previewFor} onChange={(e) => setPreviewFor(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs">
                  <option value="">{applicants[0].name} (first applicant)</option>
                  {applicants.slice(1).map((a) => (
                    <option key={a.studentId} value={a.studentId}>{a.name} — {a.studentId}</option>
                  ))}
                </select>
              </div>
              {preview?.error && <ErrorText>{preview.error}</ErrorText>}
              {preview && !preview.error && (
                <>
                  {preview.unknown.length > 0 && (
                    <p className="text-xs text-rose-300 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" /> Not a column in this season's CSV: {preview.unknown.map((u) => `{{${u}}}`).join(', ')}
                    </p>
                  )}
                  {preview.empty.length > 0 && (
                    <p className="text-xs text-amber-300 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" /> Empty for this applicant: {preview.empty.join(', ')} — they would be skipped.
                    </p>
                  )}
                  <p className="text-sm font-semibold text-white">{preview.subject}</p>
                  <pre className="text-sm text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">{preview.body}</pre>
                </>
              )}
            </div>
          )}
        </section>
      ) : (
        <section className={`${card} text-sm text-slate-400`}>
          Choose a template or create a new one. Use <span className="font-mono text-slate-300">{'{{Column Name}}'}</span> to fill in each applicant's details — for example a Slot or Venue column in the uploaded CSV.
        </section>
      )}
    </div>
  );
}
