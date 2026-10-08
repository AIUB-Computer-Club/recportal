export const MESSAGE_STATUS = {
  draft: { label: 'Draft', className: 'bg-slate-700/60 text-slate-300' },
  queued: { label: 'Queued', className: 'bg-blue-500/15 text-blue-300' },
  sending: { label: 'Sending', className: 'bg-blue-500/25 text-blue-200' },
  sent: { label: 'Sent', className: 'bg-emerald-500/15 text-emerald-300' },
  bounced: { label: 'Bounced', className: 'bg-rose-500/15 text-rose-300' },
  failed: { label: 'Failed', className: 'bg-rose-500/15 text-rose-300' },
  cancelled: { label: 'Cancelled', className: 'bg-slate-700/60 text-slate-400' }
};

export const CAMPAIGN_STATUS = {
  draft: { label: 'Not sent yet', className: 'bg-slate-700/60 text-slate-300' },
  sending: { label: 'Sending', className: 'bg-blue-500/20 text-blue-200' },
  paused: { label: 'Paused', className: 'bg-amber-500/20 text-amber-300' },
  idle: { label: 'Done', className: 'bg-emerald-500/15 text-emerald-300' }
};

export const APPLICANT_STATUSES = [
  { value: 'selected', label: 'Selected' },
  { value: 'interviewed', label: 'Interviewed' },
  { value: 'hold', label: 'On Hold' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'unreviewed', label: 'Unreviewed' }
];

// Rough sending time at the server's pace (emails per minute).
export function estimateMinutes(count, perMinute) {
  return Math.max(1, Math.ceil(count / Math.max(1, perMinute)));
}
