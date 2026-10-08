import React, { useCallback, useEffect, useState } from 'react';
import { Download, Pause, Play, RotateCcw, Square, X } from 'lucide-react';
import { api } from '../../../api';
import { card, smallButton, formatDate } from '../ui';
import ErrorText from '../ErrorText';
import { NewBadge, Pill } from './Badges';
import { CAMPAIGN_STATUS } from './constants';
import ProgressBar from './ProgressBar';

const FILTERS = ['all', 'sent', 'queued', 'bounced', 'failed', 'cancelled', 'draft'];

export default function CampaignDetail({ campaignId, canSend, onClose, onPrepare, onChanged }) {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api.emailDetail(campaignId));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [campaignId]);

  useEffect(() => {
    load();
  }, [load]);

  const sending = data?.campaign.status === 'sending';
  useEffect(() => {
    if (!sending) return;
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [sending, load]);

  const act = async (action) => {
    setBusy(true);
    setError('');
    try {
      await api.emailAction({ action, campaignId });
      await load();
      onChanged();
      if (action === 'retry_failed') onPrepare(campaignId);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <section className={card}>
        <ErrorText>{error}</ErrorText>
        {!error && <p className="text-sm text-slate-400">Loading…</p>}
      </section>
    );
  }

  const { campaign, messages } = data;
  const c = campaign.counts;
  const shown = filter === 'all' ? messages : messages.filter((m) => m.status === filter);

  return (
    <section className={card}>
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-white flex flex-wrap items-center gap-2">
            {campaign.name} <Pill status={campaign.status} map={CAMPAIGN_STATUS} />
          </h2>
          <p className="text-xs text-slate-400">
            Subject: <span className="text-slate-300">{campaign.subject}</span>
          </p>
          {campaign.pauseReason && <p className="text-xs text-amber-300">{campaign.pauseReason}</p>}
        </div>
        <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg" title="Close">
          <X className="w-5 h-5" />
        </button>
      </div>

      <ProgressBar counts={c} />

      <div className="flex flex-wrap gap-1.5">
        {canSend && campaign.status === 'sending' && (
          <button disabled={busy} onClick={() => act('pause')} className={`${smallButton} border-amber-500/30 text-amber-300 hover:bg-amber-500/10`}>
            <Pause className="w-3.5 h-3.5" /> Pause
          </button>
        )}
        {canSend && campaign.status === 'paused' && (
          <button disabled={busy} onClick={() => act('resume')} className={`${smallButton} border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10`}>
            <Play className="w-3.5 h-3.5" /> Resume
          </button>
        )}
        {canSend && c.queued > 0 && (
          <button disabled={busy} onClick={() => act('cancel')} className={`${smallButton} border-rose-500/30 text-rose-300 hover:bg-rose-500/10`}>
            <Square className="w-3.5 h-3.5" /> Cancel remaining {c.queued}
          </button>
        )}
        {c.failed > 0 && (
          <button disabled={busy} onClick={() => act('retry_failed')} className={`${smallButton} border-blue-500/30 text-blue-300 hover:bg-blue-500/10`}>
            <RotateCcw className="w-3.5 h-3.5" /> Retry {c.failed} failed
          </button>
        )}
        {c.draft > 0 && (
          <button disabled={busy} onClick={() => onPrepare(campaignId)} className={`${smallButton} border-blue-500/30 text-blue-300 hover:bg-blue-500/10`}>
            Review {c.draft} draft{c.draft === 1 ? '' : 's'}
          </button>
        )}
        <a href={api.emailExportUrl(campaignId)} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
          <Download className="w-3.5 h-3.5" /> Export tracking CSV
        </a>
      </div>

      <ErrorText>{error}</ErrorText>

      <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => {
          const n = f === 'all' ? messages.length : c[f] || 0;
          if (f !== 'all' && n === 0) return null;
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`px-2.5 py-1 rounded-lg text-xs capitalize ${filter === f ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              {f} ({n})
            </button>
          );
        })}
      </div>

      <div className="overflow-x-auto max-h-[28rem] overflow-y-auto rounded-xl border border-slate-800">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-slate-500 bg-slate-950 sticky top-0">
            <tr>
              <th className="py-2 px-3">Applicant</th>
              <th className="py-2 px-3">Status</th>
              <th className="py-2 px-3 whitespace-nowrap">When</th>
              <th className="py-2 px-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 align-top">
            {shown.map((m) => (
              <tr key={m.id}>
                <td className="py-2 px-3">
                  <span className="font-mono text-xs text-blue-300">{m.studentId}</span> {m.name}
                  <div className="text-[11px] text-slate-500">{m.email}</div>
                </td>
                <td className="py-2 px-3"><Pill status={m.status} /></td>
                <td className="py-2 px-3 text-xs text-slate-400 whitespace-nowrap tabular-nums">
                  {formatDate(m.bouncedAt || m.sentAt || m.queuedAt || m.createdAt)}
                </td>
                <td className="py-2 px-3 text-xs text-slate-300 break-words max-w-sm">
                  {m.bounceReason || m.error || (m.attempts > 1 ? `${m.attempts} attempts` : '')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {campaign.pendingList?.length > 0 && (
        <p className="text-xs text-slate-400">
          Not emailed yet:{' '}
          {campaign.pendingList.map((p, i) => (
            <span key={p.studentId}>
              {i > 0 && ', '}
              {p.name}
              {p.isNew && <NewBadge />}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}
