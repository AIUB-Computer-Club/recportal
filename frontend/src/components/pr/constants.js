// Phone-call outcomes PR can log (same keys as call_logs.outcome).
export const CALL_OUTCOMES = [
  { value: 'confirmed', label: 'Confirmed', className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  { value: 'no_answer', label: 'No answer', className: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  { value: 'call_back', label: 'Call back', className: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  { value: 'switched_off', label: 'Switched off', className: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  { value: 'wrong_number', label: 'Wrong number', className: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  { value: 'declined', label: 'Not coming', className: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  { value: 'other', label: 'Other', className: 'bg-slate-700/60 text-slate-300 border-slate-600' }
];

export const outcomeInfo = (value) => CALL_OUTCOMES.find((o) => o.value === value);

export const EVALUATION_LABELS = {
  unreviewed: 'Unreviewed',
  interviewed: 'Interviewed',
  selected: 'Selected',
  hold: 'On Hold',
  rejected: 'Rejected'
};

// "10 Oct, 10:00–11:00" style label for a slot's time range.
export function slotTimeLabel(slot) {
  if (!slot?.startsAt) return '';
  const start = new Date(slot.startsAt.replace(' ', 'T'));
  if (isNaN(start)) return '';
  const day = start.toLocaleDateString([], { day: 'numeric', month: 'short' });
  const time = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const end = slot.endsAt ? new Date(slot.endsAt.replace(' ', 'T')) : null;
  return `${day}, ${time(start)}${end && !isNaN(end) ? `–${time(end)}` : ''}`;
}

export function slotName(slot) {
  if (!slot) return '';
  const time = slotTimeLabel(slot);
  return [slot.label, time, slot.venue].filter(Boolean).join(' · ');
}
