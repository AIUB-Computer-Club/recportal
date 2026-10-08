import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Pencil, Send, Trash2, X } from 'lucide-react';
import { api } from '../../../api';
import { card, input, smallButton, primaryButton } from '../ui';
import ErrorText from '../ErrorText';
import { NewBadge } from './Badges';
import { estimateMinutes } from './constants';

// Review prepared drafts. This is the only screen with a Send button, and sending needs a second click.
export default function Review({ campaignId, prepared, perMinute, canSend, onClose, onSent, onPrepared }) {
  const [campaign, setCampaign] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [testTo, setTestTo] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [editing, setEditing] = useState(null); // { subject, body }

  const { drafts, skipped, preview } = prepared;

  useEffect(() => {
    api.emailDetail(campaignId).then((d) => setCampaign(d.campaign)).catch((err) => setError(err.message));
  }, [campaignId, prepared]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      return await fn();
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      const res = await api.emailAction({ action: 'send', campaignId, count: drafts.length });
      onSent(res.queued);
    });

  const discard = () =>
    run(async () => {
      await api.emailAction({ action: 'discard_drafts', campaignId });
      onClose();
    });

  const sendTest = () =>
    run(async () => {
      setTestMessage('');
      await api.emailAction({ action: 'test', subject: campaign.subject, body: campaign.body, to: testTo.trim(), studentId: drafts[0]?.studentId });
      setTestMessage(`Test sent to ${testTo.trim()}. Check the inbox (and spam) and "Show original" for SPF, DKIM and DMARC: PASS.`);
    });

  const saveText = () =>
    run(async () => {
      await api.emailAction({ action: 'update_text', campaignId, subject: editing.subject, body: editing.body });
      setEditing(null);
      onPrepared(await api.emailAction({ action: 'prepare', campaignId }));
    });

  const newCount = drafts.filter((d) => d.isNew).length;

  return (
    <section className={card}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Review before sending{campaign ? ` — ${campaign.name}` : ''}</h2>
          <p className="text-xs text-slate-400">Nothing has been sent. These emails go out only after you click Send and confirm.</p>
        </div>
        <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg" title="Close (drafts are kept)">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex flex-wrap gap-2 text-xs font-mono">
        <span className="px-2 py-1 rounded bg-blue-500/15 text-blue-300">{drafts.length} ready to send</span>
        {newCount > 0 && <span className="px-2 py-1 rounded bg-amber-500/15 text-amber-300">{newCount} new in latest upload</span>}
        {skipped.length > 0 && <span className="px-2 py-1 rounded bg-rose-500/15 text-rose-300">{skipped.length} skipped</span>}
      </div>

      {skipped.length > 0 && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-xs space-y-1">
          <p className="font-semibold text-rose-200 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" /> Not included — fix these in the CSV and upload again, then prepare again:
          </p>
          <ul className="space-y-0.5 text-rose-200/90 max-h-32 overflow-y-auto">
            {skipped.map((s) => (
              <li key={s.studentId}>
                <span className="font-mono">{s.studentId}</span> {s.name} — {s.reason}
                {s.email && <span className="text-rose-300/70"> ({s.email})</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {preview && !editing && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-400">
              Preview for <span className="text-slate-200">{preview.name}</span> &lt;{preview.email}&gt;
            </p>
            {campaign && (
              <button onClick={() => setEditing({ subject: campaign.subject, body: campaign.body })} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
                <Pencil className="w-3.5 h-3.5" /> Edit text
              </button>
            )}
          </div>
          <p className="text-sm font-semibold text-white">{preview.subject}</p>
          <pre className="text-sm text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">{preview.body}</pre>
        </div>
      )}

      {editing && (
        <div className="rounded-xl border border-blue-500/30 bg-slate-950/60 p-4 space-y-2">
          <p className="text-xs text-slate-400">Changes apply to these drafts and future sends. Emails already sent keep their original text.</p>
          <label htmlFor="review-subject" className="block text-xs text-slate-300">Subject</label>
          <input id="review-subject" value={editing.subject} onChange={(e) => setEditing({ ...editing, subject: e.target.value })} className={`${input} w-full`} />
          <label htmlFor="review-body" className="block text-xs text-slate-300">Body</label>
          <textarea id="review-body" rows={10} value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} className={`${input} w-full font-mono text-xs`} />
          <div className="flex gap-2">
            <button onClick={saveText} disabled={busy} className={primaryButton}>Save and rebuild drafts</button>
            <button onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-slate-300 hover:text-white bg-slate-800 rounded-xl">Cancel</button>
          </div>
        </div>
      )}

      {drafts.length > 0 && (
        <div className="overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-slate-800">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-slate-500 bg-slate-950 sticky top-0">
              <tr>
                <th className="py-2 px-3">Applicant</th>
                <th className="py-2 px-3">Email</th>
                <th className="py-2 px-3">Subject</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {drafts.map((d) => (
                <tr key={d.studentId}>
                  <td className="py-2 px-3 whitespace-nowrap">
                    <span className="font-mono text-xs text-blue-300">{d.studentId}</span> {d.name}
                    {d.isNew && <NewBadge />}
                  </td>
                  <td className="py-2 px-3 text-xs text-slate-300">{d.email}</td>
                  <td className="py-2 px-3 text-xs text-slate-400">{d.subject}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {drafts.length > 0 && campaign && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[220px]">
            <label htmlFor="test-to" className="block text-xs text-slate-300 mb-1">Send a test first (uses the first applicant's data)</label>
            <input id="test-to" type="email" placeholder="your.address@gmail.com" value={testTo} onChange={(e) => setTestTo(e.target.value)} className={`${input} w-full`} />
          </div>
          <button onClick={sendTest} disabled={busy || !testTo.trim()} className={`${smallButton} border-slate-600 text-slate-200 hover:bg-slate-800 py-2`}>
            <Send className="w-3.5 h-3.5" /> Send test
          </button>
        </div>
      )}
      {testMessage && <p className="text-xs text-emerald-400">{testMessage}</p>}

      <ErrorText>{error}</ErrorText>

      {drafts.length === 0 ? (
        <p className="text-sm text-slate-400">Everyone this email applies to has already received it.</p>
      ) : !canSend ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
          These {drafts.length} drafts are ready. Your account can prepare emails and send tests; ask a super admin to send them (or to allow your account to send).
        </p>
      ) : confirming ? (
        <div className="rounded-xl border border-blue-500/40 bg-blue-500/10 p-4 space-y-3">
          <p className="text-sm text-white">
            Send <strong>{drafts.length}</strong> email{drafts.length === 1 ? '' : 's'} now? They go out a few per minute, about{' '}
            {estimateMinutes(drafts.length, perMinute)} minute{estimateMinutes(drafts.length, perMinute) === 1 ? '' : 's'} in total. You can pause at any time.
          </p>
          <div className="flex gap-2">
            <button onClick={send} disabled={busy} className={primaryButton}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Yes, send {drafts.length}
            </button>
            <button onClick={() => setConfirming(false)} className="px-4 py-2 text-sm text-slate-300 hover:text-white bg-slate-800 rounded-xl">
              Not yet
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setConfirming(true)} disabled={busy || !!editing} className={primaryButton}>
            <Send className="w-4 h-4" /> Send {drafts.length} email{drafts.length === 1 ? '' : 's'}
          </button>
          <button onClick={discard} disabled={busy} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800 py-2`}>
            <Trash2 className="w-3.5 h-3.5" /> Discard drafts
          </button>
        </div>
      )}
    </section>
  );
}
