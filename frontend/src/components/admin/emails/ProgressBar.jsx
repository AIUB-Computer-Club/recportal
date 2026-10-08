import React from 'react';

const SEGMENTS = [
  { key: 'sent', label: 'sent', bar: 'bg-emerald-500', text: 'text-emerald-300' },
  { key: 'bounced', label: 'bounced', bar: 'bg-rose-500', text: 'text-rose-300' },
  { key: 'failed', label: 'failed', bar: 'bg-rose-700', text: 'text-rose-300' },
  { key: 'pending', label: 'to go', bar: 'bg-blue-500/60', text: 'text-blue-300' }
];

// Delivery progress of one email campaign (drafts and cancelled emails are not counted).
export default function ProgressBar({ counts }) {
  const values = {
    sent: counts.sent,
    bounced: counts.bounced,
    failed: counts.failed,
    pending: counts.queued + counts.sending
  };
  const total = Object.values(values).reduce((a, b) => a + b, 0);
  if (total === 0) return <p className="text-xs text-slate-500">Nothing sent yet.</p>;

  return (
    <div className="space-y-1.5">
      <div className="flex h-2 rounded-full overflow-hidden bg-slate-800" role="img" aria-label={`${values.sent} of ${total} sent`}>
        {SEGMENTS.map((s) =>
          values[s.key] > 0 ? <div key={s.key} className={s.bar} style={{ width: `${(values[s.key] / total) * 100}%` }} /> : null
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
        {SEGMENTS.map((s) =>
          values[s.key] > 0 ? (
            <span key={s.key} className={s.text}>
              {values[s.key]} {s.label}
            </span>
          ) : null
        )}
        <span className="text-slate-500">of {total}</span>
      </div>
    </div>
  );
}
